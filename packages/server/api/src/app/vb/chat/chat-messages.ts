import { ActivepiecesError, apId, ErrorCode, isNil, sanitizeObjectForPostgresql } from '@activepieces/core-utils'
import dayjs from 'dayjs'
import { EntityManager, In, MoreThanOrEqual } from 'typeorm'
import { repoFactory } from '../../core/db/repo-factory'
import { transaction } from '../../core/db/transaction'
import { returnedRows } from '../db/returned-rows'
import { ChatMessage, ChatMessageStatus, VbChatMessage } from './chat-types'
import { VbChatConversationEntity, VbChatFileEntity, VbChatMessageEntity, VbChatRatingEntity } from './chat.entity'

const conversationRepo = repoFactory(VbChatConversationEntity)
const messageRepo = repoFactory(VbChatMessageEntity)
const fileRepo = repoFactory(VbChatFileEntity)
const ratingRepo = repoFactory(VbChatRatingEntity)

export const vbChatMessages = {
    of({ role, text, userId, ...rest }: Pick<NewChatMessage, 'role' | 'text' | 'userId'> & Partial<NewChatMessage>): NewChatMessage {
        return {
            id: apId(),
            created: dayjs().toISOString(),
            role,
            text,
            userId,
            status: rest.status ?? 'done',
            doing: null,
            toolCalls: rest.toolCalls ?? [],
            approvals: rest.approvals ?? [],
            sources: rest.sources ?? [],
            cards: rest.cards ?? [],
            foundNothing: rest.foundNothing ?? false,
            via: rest.via ?? 'app',
        }
    },
    async add({ conversationId, messages, title, fileIds, oneAnswerFor }: AddParams): Promise<void> {
        await transaction(async (manager) => {
            await manager.query(
                'UPDATE "vb_chat_conversation" SET "title" = CASE WHEN "title" = \'\' THEN $1 ELSE "title" END, "updated" = now() WHERE "id" = $2',
                [title ?? '', conversationId],
            )
            if (!isNil(oneAnswerFor) && await messageRepo(manager).existsBy({ conversationId, userId: oneAnswerFor, role: 'assistant', status: 'writing' })) {
                throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'still_answering' } })
            }
            for (const message of messages) {
                await messageRepo(manager).insert(sanitizeObjectForPostgresql({ ...message, conversationId }))
            }
            await attachFiles({ conversationId, message: messages[0], fileIds: fileIds ?? [], manager })
            await copyToOldColumn({ conversationId, messages: messages.filter((message) => message.status === 'done'), manager })
        })
    },
    async list({ conversationId, viewerId, since }: ListParams): Promise<ChatMessage[]> {
        const rows = await messageRepo().find({
            where: { conversationId, ...(isNil(since) ? {} : { updated: MoreThanOrEqual(dayjs(since).subtract(OVERLAP_SECONDS, 'second').toISOString()) }) },
            order: { position: 'ASC' },
        })
        const ids = rows.map((row) => row.id)
        const [files, ratings] = ids.length === 0 ? [[], []] : await Promise.all([
            fileRepo().find({ select: ['id', 'name', 'size', 'messageId'], where: { conversationId, messageId: In(ids) }, order: { created: 'ASC' } }),
            isNil(viewerId) ? [] : ratingRepo().findBy({ userId: viewerId, messageId: In(ids) }),
        ])
        const ratingOf = new Map(ratings.map((rating) => [rating.messageId, rating.rating]))
        return rows.map((row) => ChatMessage.parse({
            ...row,
            created: dayjs(row.created).toISOString(),
            files: files.filter((file) => file.messageId === row.id),
            myRating: ratingOf.get(row.id) ?? null,
        }))
    },
    async authorIds({ conversationId }: { conversationId: string }): Promise<string[]> {
        const rows = await messageRepo().createQueryBuilder('message').select('message.userId', 'id').distinct(true).where({ conversationId }).getRawMany()
        return returnedRows.ids(rows)
    },
    async saveDraft({ id, text, doing, toolCalls }: Pick<NewChatMessage, 'id' | 'text' | 'doing' | 'toolCalls'>): Promise<boolean> {
        const result: unknown = await messageRepo().query(
            'UPDATE "vb_chat_message" SET "text" = $1, "doing" = $2, "toolCalls" = $3, "updated" = now() WHERE "id" = $4 AND "status" = \'writing\' RETURNING "id"',
            [sanitizeObjectForPostgresql(text), doing, JSON.stringify(toolCalls), id],
        )
        return returnedRows.count(result) === 1
    },
    async finish({ conversationId, message, status }: { conversationId: string, message: NewChatMessage, status: ChatMessageStatus }): Promise<void> {
        const { id, text, toolCalls, approvals, sources, cards, foundNothing } = sanitizeObjectForPostgresql(message)
        await transaction(async (manager) => {
            const result: unknown = await manager.query(FINISH_SQL, [text, status, JSON.stringify(toolCalls), JSON.stringify(approvals), JSON.stringify(sources), foundNothing, id, JSON.stringify(cards)])
            if (returnedRows.count(result) === 1) {
                await copyToOldColumn({ conversationId, messages: [message], manager })
            }
        })
    },
    async stop({ conversationId, messageId, userId }: { conversationId: string, messageId?: string, userId?: string }): Promise<string[]> {
        const result: unknown = await messageRepo().query(STOP_SQL, [conversationId, messageId ?? null, userId ?? null])
        return returnedRows.ids(result)
    },
    async endForgotten({ conversationId }: { conversationId: string }): Promise<void> {
        await messageRepo().query(FORGOTTEN_SQL, [conversationId])
    },
}

async function attachFiles({ conversationId, message, fileIds, manager }: { conversationId: string, message: NewChatMessage, fileIds: string[], manager: EntityManager }): Promise<void> {
    if (fileIds.length === 0 || isNil(message.userId)) {
        return
    }
    const result: unknown = await manager.query(ATTACH_SQL, [message.id, fileIds, conversationId, message.userId])
    if (returnedRows.count(result) !== new Set(fileIds).size) {
        throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'file_not_found' } })
    }
}

async function copyToOldColumn({ conversationId, messages, manager }: { conversationId: string, messages: NewChatMessage[], manager: EntityManager }): Promise<void> {
    if (messages.length === 0) {
        return
    }
    const old = messages.map(({ role, text, toolCalls, approvals, sources, foundNothing, via, created }) => ({ role, text, toolCalls, approvals, sources, foundNothing, via, created }))
    await conversationRepo(manager).query('UPDATE "vb_chat_conversation" SET "messages" = "messages" || $1::jsonb, "updated" = now() WHERE "id" = $2', [JSON.stringify(sanitizeObjectForPostgresql(old)), conversationId])
}

const OVERLAP_SECONDS = 5
const ATTACH_SQL = `
    UPDATE "vb_chat_file" SET "messageId" = $1, "updated" = now()
    WHERE "id" = ANY($2) AND "conversationId" = $3 AND "userId" = $4 AND "messageId" IS NULL RETURNING "id"
`
const FINISH_SQL = `
    UPDATE "vb_chat_message" SET "text" = $1, "status" = CASE WHEN "status" = 'stopped' THEN "status" ELSE $2 END, "doing" = NULL,
        "toolCalls" = $3, "approvals" = $4, "sources" = $5, "foundNothing" = $6, "cards" = $8, "updated" = now()
    WHERE "id" = $7 RETURNING "id"
`
const STOP_SQL = `
    UPDATE "vb_chat_message" SET "status" = 'stopped', "doing" = NULL, "updated" = now()
    WHERE "conversationId" = $1 AND "role" = 'assistant' AND "status" = 'writing'
    AND ($2::varchar IS NULL OR "id" = $2) AND ($3::varchar IS NULL OR "userId" = $3)
    RETURNING "id"
`
const FORGOTTEN_SQL = `
    UPDATE "vb_chat_message" SET "status" = 'failed', "doing" = NULL, "updated" = now()
    WHERE "conversationId" = $1 AND "status" = 'writing' AND "updated" < now() - interval '30 seconds'
`

export type NewChatMessage = Omit<VbChatMessage, 'updated' | 'position' | 'conversationId'>

type AddParams = {
    conversationId: string
    messages: NewChatMessage[]
    title?: string
    fileIds?: string[]
    oneAnswerFor?: string
}

type ListParams = {
    conversationId: string
    viewerId?: string
    since?: string
}
