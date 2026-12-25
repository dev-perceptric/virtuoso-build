import { ActivepiecesError, apId, ErrorCode, isNil } from '@activepieces/core-utils'
import { z } from 'zod'
import { repoFactory } from '../../core/db/repo-factory'
import { ChatRatingEntry, ChatRatingsSummary, ChatRatingValue } from './chat-types'
import { VbChatMessageEntity, VbChatRatingEntity } from './chat.entity'
import { vbSharedChats } from './shared-chats'

const messageRepo = repoFactory(VbChatMessageEntity)
const ratingRepo = repoFactory(VbChatRatingEntity)

export const vbChatRatings = {
    async rate({ conversationId, messageId, userId, rating, reason }: RateParams): Promise<void> {
        const message = await messageRepo().findOneBy({ id: messageId, conversationId, role: 'assistant' })
        if (isNil(message)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'chat_message', entityId: messageId } })
        }
        if (isNil(rating)) {
            await ratingRepo().delete({ messageId, userId })
            return
        }
        await ratingRepo().upsert({ id: apId(), messageId, userId, rating, reason: isNil(reason) || reason.length === 0 ? null : reason }, ['messageId', 'userId'])
    },
    async summary({ platformId }: { platformId: string }): Promise<ChatRatingsSummary> {
        const isOn = vbSharedChats.enabledFor(platformId)
        if (!isOn) {
            return { isOn, up: 0, down: 0, latest: [] }
        }
        const [counts, latest] = await Promise.all([ratingRepo().query(COUNTS_SQL, [platformId]), ratingRepo().query(LATEST_SQL, [platformId])])
        const [count] = z.array(CountRow).parse(counts)
        return { isOn, up: count.up, down: count.down, latest: z.array(LatestRow).parse(latest) }
    },
}

const CountRow = z.object({ up: z.coerce.number(), down: z.coerce.number() })
const LatestRow = ChatRatingEntry.extend({ updated: z.coerce.date().transform((date) => date.toISOString()) })
const FROM_SQL = `
    FROM "vb_chat_rating" "rating"
    JOIN "vb_chat_message" "message" ON "message"."id" = "rating"."messageId"
    JOIN "vb_chat_conversation" "chat" ON "chat"."id" = "message"."conversationId"
    JOIN "project" "project" ON "project"."id" = "chat"."projectId"
    WHERE "project"."platformId" = $1 AND "rating"."updated" > now() - interval '30 days'
`
const COUNTS_SQL = `SELECT count(*) FILTER (WHERE "rating"."rating" = 'up') AS "up", count(*) FILTER (WHERE "rating"."rating" = 'down') AS "down" ${FROM_SQL}`
const LATEST_SQL = `
    SELECT "rating"."id", "rating"."updated", "rating"."rating", "rating"."reason", "project"."displayName" AS "teamName",
        COALESCE((SELECT trim(concat("identity"."firstName", ' ', "identity"."lastName")) FROM "user" "person" JOIN "user_identity" "identity" ON "identity"."id" = "person"."identityId" WHERE "person"."id" = "rating"."userId"), '') AS "personName"
    ${FROM_SQL} ORDER BY "rating"."updated" DESC LIMIT 50
`

type RateParams = {
    conversationId: string
    messageId: string
    userId: string
    rating: ChatRatingValue | null
    reason?: string
}
