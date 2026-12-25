import { ActivepiecesError, apId, ErrorCode, isNil, Permission } from '@activepieces/core-utils'
import { UserStatus } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { In, IsNull } from 'typeorm'
import { z } from 'zod'
import { repoFactory } from '../../core/db/repo-factory'
import { rejectedPromiseHandler } from '../../helper/promise-handler'
import { emailService } from '../ce/email'
import { returnedRows } from '../db/returned-rows'
import { vbChatLive } from './chat-live'
import { vbChatMessages } from './chat-messages'
import { ChatCandidate, ChatConversationSummary, ChatPerson, VbChatConversation, VbChatMember } from './chat-types'
import { VbChatConversationEntity, VbChatMemberEntity } from './chat.entity'
import { vbSharedChats } from './shared-chats'

const conversationRepo = repoFactory(VbChatConversationEntity)
const memberRepo = repoFactory(VbChatMemberEntity)

export const vbChatAccess = (log: FastifyBaseLogger) => ({
    async openOrThrow({ id, projectId, userId }: ChatVisitor): Promise<VbChatConversation> {
        const conversation = await conversationRepo().findOneBy({ id, projectId })
        if (isNil(conversation) || !(conversation.userId === userId || await isMember({ id, projectId, userId }))) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'chat_conversation', entityId: id } })
        }
        return conversation
    },
    async ownOrThrow(visitor: ChatVisitor): Promise<VbChatConversation> {
        const conversation = await this.openOrThrow(visitor)
        if (conversation.userId !== visitor.userId) {
            throw new ActivepiecesError({ code: ErrorCode.AUTHORIZATION, params: { message: 'Only the person who started this chat can do that' } })
        }
        return conversation
    },
    async list({ projectId, userId }: Omit<ChatVisitor, 'id'>): Promise<ChatConversationSummary[]> {
        const { isOn } = await vbSharedChats.status({ projectId })
        const memberships = isOn ? await memberRepo().findBy({ userId }) : []
        const conversations = await conversationRepo().find({
            where: [{ projectId, userId }, ...(memberships.length === 0 ? [] : [{ projectId, id: In(memberships.map((member) => member.conversationId)) }])],
            order: { updated: 'DESC' },
            take: LIST_LIMIT,
        })
        const others = !isOn || conversations.length === 0 ? [] : await memberRepo().find({ select: ['id', 'conversationId'], where: { conversationId: In(conversations.map((conversation) => conversation.id)) } })
        const shared = new Set(others.map((member) => member.conversationId))
        const unseen = new Set(memberships.filter((member) => isNil(member.seenAt)).map((member) => member.conversationId))
        const owners = await profiles(conversations.filter((conversation) => conversation.userId !== userId).map((conversation) => conversation.userId))
        return conversations.map((conversation) => ({
            ...conversation,
            isShared: shared.has(conversation.id),
            isNew: unseen.has(conversation.id),
            ownerName: owners.get(conversation.userId)?.name ?? null,
        }))
    },
    async people({ conversation }: { conversation: VbChatConversation }): Promise<ChatPerson[]> {
        const [members, authorIds] = await Promise.all([
            membersOf(conversation),
            vbChatMessages.authorIds({ conversationId: conversation.id }),
        ])
        const memberOf = new Map(members.map((member) => [member.userId, member]))
        const ids = [...new Set([conversation.userId, ...memberOf.keys(), ...authorIds])]
        const known = await profiles(ids)
        return ids.flatMap((userId): ChatPerson[] => {
            const profile = known.get(userId)
            const member = memberOf.get(userId)
            const kind = userId === conversation.userId ? 'owner' : isNil(member) ? 'past' : 'member'
            return isNil(profile) ? [] : [{ ...profile, kind, addedAt: isNil(member) ? null : dayjs(member.created).toISOString(), addedByUserId: member?.addedByUserId ?? null }]
        })
    },
    async readerIds({ conversation }: { conversation: Pick<VbChatConversation, 'id' | 'userId' | 'projectId'> }): Promise<string[]> {
        const members = await membersOf(conversation)
        return [conversation.userId, ...members.map((member) => member.userId)]
    },
    async candidates({ projectId, userId }: Omit<ChatVisitor, 'id'>): Promise<ChatCandidate[]> {
        const { canInvite } = await vbSharedChats.status({ projectId })
        if (!canInvite) {
            return []
        }
        const rows: unknown = await conversationRepo().query(CANDIDATES_SQL, [projectId, Permission.WRITE_FLOW, UserStatus.ACTIVE])
        const known = await profiles(returnedRows.ids(rows).filter((id) => id !== userId))
        return [...known.values()].sort((left, right) => left.name.localeCompare(right.name))
    },
    async add({ id, projectId, userId, userIds }: ChatVisitor & { userIds: string[] }): Promise<void> {
        const conversation = await this.ownOrThrow({ id, projectId, userId })
        const { canInvite } = await vbSharedChats.status({ projectId })
        if (!canInvite) {
            throw new ActivepiecesError({ code: ErrorCode.FEATURE_DISABLED, params: { message: 'Shared chats are off' } })
        }
        const candidates = new Map((await this.candidates({ projectId, userId })).map((candidate) => [candidate.userId, candidate]))
        if (userIds.some((candidateId) => !candidates.has(candidateId))) {
            throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'person_not_in_team' } })
        }
        const already = new Set(await this.readerIds({ conversation }))
        const added = [...new Set(userIds)].filter((candidateId) => !already.has(candidateId))
        if (already.size + added.length > MAX_PEOPLE) {
            throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'too_many_people' } })
        }
        if (added.length === 0) {
            return
        }
        await memberRepo().createQueryBuilder().insert().values(added.map((candidateId) => ({ id: apId(), conversationId: id, userId: candidateId, addedByUserId: userId }))).orIgnore().execute()
        const inviter = (await profiles([userId])).get(userId)
        for (const candidateId of added) {
            rejectedPromiseHandler(emailService(log).sendChatInvite({ email: candidates.get(candidateId)?.email ?? '', personName: inviter?.name ?? '', projectId, conversationId: id }), log)
        }
        await this.tellReaders({ conversation })
    },
    async remove({ id, projectId, userId, personId }: ChatVisitor & { personId: string }): Promise<void> {
        const conversation = personId === userId ? await this.openOrThrow({ id, projectId, userId }) : await this.ownOrThrow({ id, projectId, userId })
        await memberRepo().delete({ conversationId: id, userId: personId })
        if (personId !== conversation.userId) {
            vbChatLive(log).stop(await vbChatMessages.stop({ conversationId: id, userId: personId }))
        }
        await this.tellReaders({ conversation, alsoTell: [personId] })
    },
    async markSeen({ id, userId }: Pick<ChatVisitor, 'id' | 'userId'>): Promise<void> {
        await memberRepo().update({ conversationId: id, userId, seenAt: IsNull() }, { seenAt: dayjs().toISOString() })
    },
    async tellReaders({ conversation, alsoTell }: { conversation: Pick<VbChatConversation, 'id' | 'userId' | 'projectId'>, alsoTell?: string[] }): Promise<void> {
        const userIds = await this.readerIds({ conversation })
        vbChatLive(log).tell({ conversationId: conversation.id, userIds: [...userIds, ...(alsoTell ?? [])] })
    },
})

async function membersOf({ id, projectId }: Pick<VbChatConversation, 'id' | 'projectId'>): Promise<VbChatMember[]> {
    const { isOn } = await vbSharedChats.status({ projectId })
    return isOn ? memberRepo().find({ where: { conversationId: id }, order: { created: 'ASC' } }) : []
}

async function isMember({ id, projectId, userId }: ChatVisitor): Promise<boolean> {
    const { isOn } = await vbSharedChats.status({ projectId })
    return isOn && memberRepo().existsBy({ conversationId: id, userId })
}

async function profiles(userIds: string[]): Promise<Map<string, ChatCandidate>> {
    if (userIds.length === 0) {
        return new Map()
    }
    const rows = z.array(ProfileRow).parse(await conversationRepo().query(PROFILES_SQL, [[...new Set(userIds)]]))
    return new Map(rows.map(({ userId, firstName, lastName, email, imageUrl }) => {
        const name = [firstName, lastName].filter((part) => !isNil(part)).join(' ').replace(/\s+/g, ' ').trim()
        return [userId, { userId, email, imageUrl, name: name.length > 0 ? name.slice(0, MAX_NAME) : email }]
    }))
}

const LIST_LIMIT = 100
const MAX_PEOPLE = 30
const MAX_NAME = 80
const ProfileRow = z.object({ userId: z.string(), firstName: z.string().nullable(), lastName: z.string().nullable(), email: z.string(), imageUrl: z.string().nullable() })
const PROFILES_SQL = `
    SELECT "person"."id" AS "userId", "identity"."firstName", "identity"."lastName", "identity"."email", "identity"."imageUrl"
    FROM "user" "person" JOIN "user_identity" "identity" ON "identity"."id" = "person"."identityId"
    WHERE "person"."id" = ANY($1)
`
const CANDIDATES_SQL = `
    SELECT "person"."id" FROM "project" "project"
    JOIN "user" "person" ON "person"."platformId" = "project"."platformId" AND "person"."status" = $3
    LEFT JOIN "project_member" "member" ON "member"."projectId" = "project"."id" AND "member"."userId" = "person"."id"
    LEFT JOIN "project_role" "role" ON "role"."id" = "member"."projectRoleId"
    WHERE "project"."id" = $1 AND ("project"."ownerId" = "person"."id" OR "person"."platformRole" IN ('ADMIN', 'OPERATOR') OR $2 = ANY("role"."permissions"))
    LIMIT 500
`

export type ChatVisitor = {
    id: string
    projectId: string
    userId: string
}
