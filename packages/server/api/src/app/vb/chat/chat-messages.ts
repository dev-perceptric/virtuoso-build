import { sanitizeObjectForPostgresql } from '@activepieces/core-utils'
import dayjs from 'dayjs'
import { repoFactory } from '../../core/db/repo-factory'
import { ChatMessage } from './chat-types'
import { VbChatConversationEntity } from './chat.entity'

const conversationRepo = repoFactory(VbChatConversationEntity)

export const vbChatMessages = {
    of({ role, text, toolCalls, approvals, sources, foundNothing, via }: Pick<ChatMessage, 'role' | 'text'> & Partial<ChatMessage>): ChatMessage {
        return { role, text, toolCalls: toolCalls ?? [], approvals: approvals ?? [], sources: sources ?? [], foundNothing: foundNothing ?? false, via: via ?? 'app', created: dayjs().toISOString() }
    },
    async append({ id, projectId, userId, message, title }: AppendParams): Promise<void> {
        await conversationRepo().query(
            'UPDATE "vb_chat_conversation" SET "messages" = "messages" || $1::jsonb, "title" = CASE WHEN "title" = \'\' THEN $2 ELSE "title" END, "updated" = now() WHERE "id" = $3 AND "projectId" = $4 AND "userId" = $5',
            [JSON.stringify([sanitizeObjectForPostgresql(message)]), title ?? '', id, projectId, userId],
        )
    },
}

type AppendParams = {
    id: string
    projectId: string
    userId: string
    message: ChatMessage
    title?: string
}
