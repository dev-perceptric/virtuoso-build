import { z } from 'zod'
import { LibraryCitation } from '../library/library-types'

export const ChatToolCall = z.object({
    tool: z.string(),
    ok: z.boolean(),
})
export type ChatToolCall = z.infer<typeof ChatToolCall>

export const ChatMessage = z.object({
    role: z.enum(['user', 'assistant']),
    text: z.string(),
    toolCalls: z.array(ChatToolCall).default([]),
    approvals: z.array(z.string()).default([]),
    sources: z.array(LibraryCitation).default([]),
    foundNothing: z.boolean().default(false),
    via: z.enum(['app', 'slack']).default('app'),
    created: z.string(),
})
export type ChatMessage = z.infer<typeof ChatMessage>

export const VbChatConversation = z.object({
    id: z.string(),
    created: z.string(),
    updated: z.string(),
    projectId: z.string(),
    userId: z.string(),
    title: z.string(),
    messages: z.array(ChatMessage),
})
export type VbChatConversation = z.infer<typeof VbChatConversation>

export const ChatConversationSummary = VbChatConversation.omit({ messages: true })
export type ChatConversationSummary = z.infer<typeof ChatConversationSummary>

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

export const ChatTurnResult = z.object({
    text: z.string(),
    toolCalls: z.array(ChatToolCall),
    approvals: z.array(z.string()),
    sources: z.array(LibraryCitation),
    foundNothing: z.boolean(),
})
export type ChatTurnResult = z.infer<typeof ChatTurnResult>
