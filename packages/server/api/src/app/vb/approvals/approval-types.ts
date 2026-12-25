import { PieceActionSchema } from '@activepieces/shared'
import { z } from 'zod'

export const ApprovalStatus = z.enum(['pending', 'running', 'done', 'failed', 'declined', 'expired'])
export type ApprovalStatus = z.infer<typeof ApprovalStatus>

export const ApprovalSource = z.enum(['chat', 'agent', 'flow'])
export type ApprovalSource = z.infer<typeof ApprovalSource>

export const ApprovalDetail = z.object({
    label: z.string(),
    value: z.string(),
})
export type ApprovalDetail = z.infer<typeof ApprovalDetail>

export const ApprovalPayload = z.discriminatedUnion('type', [
    z.object({ type: z.literal('piece'), step: PieceActionSchema }),
    z.object({ type: z.literal('chat_tool'), tool: z.string(), input: z.record(z.string(), z.unknown()) }),
    z.object({ type: z.literal('outside_tool'), serverId: z.string(), tool: z.string(), input: z.record(z.string(), z.unknown()) }),
])
export type ApprovalPayload = z.infer<typeof ApprovalPayload>

export const VbApproval = z.object({
    id: z.string(),
    created: z.string(),
    updated: z.string(),
    projectId: z.string(),
    userId: z.string().nullable(),
    source: ApprovalSource,
    conversationId: z.string().nullable(),
    turnId: z.string().nullable(),
    agentRunId: z.string().nullable(),
    agentName: z.string().nullable(),
    toolCallId: z.string().nullable(),
    title: z.string(),
    pieceName: z.string().nullable(),
    connectionName: z.string().nullable(),
    classification: z.string().nullable(),
    details: z.array(ApprovalDetail),
    payload: z.unknown(),
    status: ApprovalStatus,
    result: z.unknown().nullable(),
    decidedByUserId: z.string().nullable(),
    decidedAt: z.string().nullable(),
    expiresAt: z.string(),
    followedUp: z.boolean(),
    slackThreadId: z.string().nullable(),
    slackMessageTs: z.string().nullable(),
})
export type VbApproval = z.infer<typeof VbApproval>

export const ApprovalView = VbApproval.pick({
    id: true,
    created: true,
    source: true,
    conversationId: true,
    agentRunId: true,
    agentName: true,
    title: true,
    pieceName: true,
    connectionName: true,
    classification: true,
    details: true,
    status: true,
    decidedAt: true,
    expiresAt: true,
}).extend({
    agentId: z.string().nullable(),
    error: z.string().nullable(),
})
export type ApprovalView = z.infer<typeof ApprovalView>
