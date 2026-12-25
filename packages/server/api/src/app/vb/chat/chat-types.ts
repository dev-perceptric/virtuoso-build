import { z } from 'zod'
import { LibraryCitation } from '../library/library-types'

export const ChatToolCall = z.object({
    tool: z.string(),
    ok: z.boolean(),
})
export type ChatToolCall = z.infer<typeof ChatToolCall>

export const ChatMessageStatus = z.enum(['writing', 'done', 'stopped', 'failed'])
export type ChatMessageStatus = z.infer<typeof ChatMessageStatus>

export const ChatRatingValue = z.enum(['up', 'down'])
export type ChatRatingValue = z.infer<typeof ChatRatingValue>

export const ChatFile = z.object({
    id: z.string(),
    name: z.string(),
    size: z.number(),
})
export type ChatFile = z.infer<typeof ChatFile>

export const ChatMessage = z.object({
    id: z.string(),
    created: z.string(),
    position: z.coerce.number(),
    userId: z.string().nullable(),
    role: z.enum(['user', 'assistant']),
    text: z.string(),
    status: ChatMessageStatus,
    doing: z.string().nullable(),
    toolCalls: z.array(ChatToolCall),
    approvals: z.array(z.string()),
    sources: z.array(LibraryCitation),
    foundNothing: z.boolean(),
    via: z.enum(['app', 'slack']),
    files: z.array(ChatFile),
    myRating: ChatRatingValue.nullable(),
})
export type ChatMessage = z.infer<typeof ChatMessage>

export const ChatPerson = z.object({
    userId: z.string(),
    name: z.string(),
    email: z.string(),
    imageUrl: z.string().nullable(),
    kind: z.enum(['owner', 'member', 'past']),
    addedAt: z.string().nullable(),
    addedByUserId: z.string().nullable(),
})
export type ChatPerson = z.infer<typeof ChatPerson>

export const ChatCandidate = ChatPerson.pick({ userId: true, name: true, email: true, imageUrl: true })
export type ChatCandidate = z.infer<typeof ChatCandidate>

export const VbChatConversation = z.object({
    id: z.string(),
    created: z.string(),
    updated: z.string(),
    projectId: z.string(),
    userId: z.string(),
    title: z.string(),
})
export type VbChatConversation = z.infer<typeof VbChatConversation>

export const ChatConversationView = VbChatConversation.extend({
    messages: z.array(ChatMessage),
    people: z.array(ChatPerson),
    readAt: z.string(),
})
export type ChatConversationView = z.infer<typeof ChatConversationView>

export const ChatConversationSummary = VbChatConversation.extend({
    isShared: z.boolean(),
    isNew: z.boolean(),
    ownerName: z.string().nullable(),
})
export type ChatConversationSummary = z.infer<typeof ChatConversationSummary>

export const ChatStatus = z.object({
    isOn: z.boolean(),
    canInvite: z.boolean(),
    needsTeam: z.boolean(),
})
export type ChatStatus = z.infer<typeof ChatStatus>

export const ChatRatingEntry = z.object({
    id: z.string(),
    updated: z.string(),
    rating: ChatRatingValue,
    reason: z.string().nullable(),
    personName: z.string(),
    teamName: z.string(),
})
export type ChatRatingEntry = z.infer<typeof ChatRatingEntry>

export const ChatRatingsSummary = z.object({
    isOn: z.boolean(),
    up: z.number(),
    down: z.number(),
    latest: z.array(ChatRatingEntry),
})
export type ChatRatingsSummary = z.infer<typeof ChatRatingsSummary>

export const VbChatMcpServer = z.object({
    id: z.string(),
    created: z.string(),
    updated: z.string(),
    projectId: z.string(),
    name: z.string(),
    url: z.string(),
    hasToken: z.boolean(),
})
export type VbChatMcpServer = z.infer<typeof VbChatMcpServer>

export const ChatMcpServerInput = z.object({
    name: z.string().trim().min(1).max(100),
    url: z.url({ protocol: /^https$/ }).max(2000),
    token: z.string().max(4000).optional(),
})
export type ChatMcpServerInput = z.infer<typeof ChatMcpServerInput>

export const ChatTurnResult = ChatMessage.pick({ text: true, toolCalls: true, approvals: true, sources: true, foundNothing: true })
export type ChatTurnResult = z.infer<typeof ChatTurnResult>

export type VbChatMessage = Omit<ChatMessage, 'files' | 'myRating' | 'position'> & {
    updated: string
    position: string
    conversationId: string
}

export type VbChatMember = {
    id: string
    created: string
    updated: string
    conversationId: string
    userId: string
    addedByUserId: string
    seenAt: string | null
}

export type VbChatFile = {
    id: string
    created: string
    updated: string
    conversationId: string
    messageId: string | null
    userId: string
    fileId: string
    name: string
    size: number
    text: string
}

export type VbChatRating = {
    id: string
    created: string
    updated: string
    messageId: string
    userId: string
    rating: ChatRatingValue
    reason: string | null
}
