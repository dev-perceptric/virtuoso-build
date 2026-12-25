import { isNil, tryCatch } from '@activepieces/core-utils'
import { FastifyBaseLogger } from 'fastify'
import { websocketService } from '../../core/websockets.service'
import { vbChatMessages } from './chat-messages'
import { ChatMessage } from './chat-types'

const running = new Map<string, AbortController>()

export const vbChatLive = (log: FastifyBaseLogger) => ({
    async follow<T>({ messageId, onSaved, work }: FollowParams<T>): Promise<T> {
        const controller = new AbortController()
        const draft: ChatDraft = { text: '', doing: null, toolCalls: [] }
        const state = { hasNews: false, isSaving: false, savedAt: Date.now() }
        running.set(messageId, controller)
        const save = async (): Promise<void> => {
            const isQuiet = !state.hasNews && Date.now() - state.savedAt < STILL_HERE_EVERY_MS
            if (state.isSaving || isQuiet || controller.signal.aborted) {
                return
            }
            const hadNews = state.hasNews
            state.isSaving = true
            state.hasNews = false
            const { data: isStillWanted, error } = await tryCatch(() => vbChatMessages.saveDraft({ id: messageId, ...draft }))
            state.isSaving = false
            state.savedAt = Date.now()
            if (!isNil(error)) {
                state.hasNews = hadNews
                log.warn({ error, chatMessage: { id: messageId } }, '[vbChatLive#follow] Could not save the answer so far')
                return
            }
            if (isStillWanted !== true) {
                controller.abort()
                return
            }
            if (hadNews) {
                await tryCatch(onSaved)
            }
        }
        const timer = setInterval(() => {
            save().catch(() => undefined)
        }, SAVE_EVERY_MS)
        try {
            return await work({
                signal: controller.signal,
                show: (change) => {
                    Object.assign(draft, change)
                    state.hasNews = true
                },
            })
        }
        finally {
            clearInterval(timer)
            running.delete(messageId)
        }
    },
    stop(messageIds: string[]): void {
        messageIds.forEach((messageId) => running.get(messageId)?.abort())
    },
    tell({ conversationId, userIds }: { conversationId: string, userIds: string[] }): void {
        for (const userId of new Set(userIds)) {
            websocketService.to(userId).emit(CHANGED_EVENT, { conversationId })
        }
    },
})

const SAVE_EVERY_MS = 400
const STILL_HERE_EVERY_MS = 3000
const CHANGED_EVENT = 'VB_CHAT_CHANGED'

export type ChatDraft = Pick<ChatMessage, 'text' | 'doing' | 'toolCalls'>

export type LiveAnswer = {
    signal: AbortSignal
    show: (change: Partial<ChatDraft>) => void
}

type FollowParams<T> = {
    messageId: string
    onSaved: () => Promise<void>
    work: (live: LiveAnswer) => Promise<T>
}
