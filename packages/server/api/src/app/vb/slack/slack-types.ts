import { BaseModelSchema } from '@activepieces/core-utils'
import { z } from 'zod'
import { EncryptedObject } from '../../helper/encryption'

export const VbSlackWorkspace = z.object({
    ...BaseModelSchema,
    platformId: z.string(),
    projectId: z.string(),
    connectedByUserId: z.string(),
    clientId: z.string(),
    slackTeamId: z.string(),
    slackTeamName: z.string(),
    botUserId: z.string(),
    tokens: EncryptedObject,
})
export type VbSlackWorkspace = z.infer<typeof VbSlackWorkspace>

export const VbSlackPerson = z.object({
    ...BaseModelSchema,
    userId: z.string(),
    clientId: z.string(),
    slackTeamId: z.string(),
    slackTeamName: z.string(),
    slackUserId: z.string(),
    tokens: EncryptedObject,
})
export type VbSlackPerson = z.infer<typeof VbSlackPerson>

export const VbSlackThread = z.object({
    ...BaseModelSchema,
    workspaceId: z.string(),
    conversationId: z.string(),
    userId: z.string(),
    channelId: z.string(),
    threadTs: z.string(),
    isPrivate: z.boolean(),
})
export type VbSlackThread = z.infer<typeof VbSlackThread>

export const SlackTokens = z.object({
    accessToken: z.string(),
    refreshToken: z.string().nullable(),
    expiresAt: z.string().nullable(),
})
export type SlackTokens = z.infer<typeof SlackTokens>

export const SlackSignInKind = z.enum(['me', 'workspace'])
export type SlackSignInKind = z.infer<typeof SlackSignInKind>

export const SlackStatus = z.object({
    isReady: z.boolean(),
    canReply: z.boolean(),
    canManage: z.boolean(),
    me: z.object({ teamName: z.string() }).nullable(),
    workspace: z.object({ teamName: z.string(), connectedBy: z.string().nullable() }).nullable(),
})
export type SlackStatus = z.infer<typeof SlackStatus>

export const SlackSetup = z.object({
    manifest: z.string(),
    hasSigningSecret: z.boolean(),
    lastEventAt: z.string().nullable(),
})
export type SlackSetup = z.infer<typeof SlackSetup>

export const SlackQuestion = z.object({
    type: z.literal('question'),
    workspaceId: z.string(),
    slackUserId: z.string(),
    channelId: z.string(),
    isPrivate: z.boolean(),
    isSharedOutside: z.boolean(),
    text: z.string(),
    ts: z.string(),
    threadTs: z.string().nullable(),
    placeholderTs: z.string().optional(),
})
export type SlackQuestion = z.infer<typeof SlackQuestion>

export const SlackDecision = z.object({
    type: z.literal('decision'),
    workspaceId: z.string(),
    slackUserId: z.string(),
    channelId: z.string(),
    threadTs: z.string().nullable(),
    approvalId: z.string(),
    isApproved: z.boolean(),
})
export type SlackDecision = z.infer<typeof SlackDecision>

export const SlackJob = z.discriminatedUnion('type', [
    SlackQuestion,
    SlackDecision,
    z.object({ type: z.literal('card'), approvalId: z.string(), projectId: z.string() }),
    z.object({ type: z.literal('say'), threadId: z.string(), projectId: z.string(), messageAt: z.string() }),
    z.object({ type: z.literal('run'), runId: z.string(), projectId: z.string() }),
])
export type SlackJob = z.infer<typeof SlackJob>

export const SLACK_HOST = 'slack.com'
export const SLACK_DIRECT_CHAT = 'direct'
export const SLACK_PATHS = {
    page: 'slack',
    signedIn: 'slack/return',
    events: 'v1/vb/slack/events',
    buttons: 'v1/vb/slack/buttons',
}
export const SLACK_ACTIONS = { approve: 'vb_approve', decline: 'vb_decline', open: 'vb_open' }
export const SLACK_BOT_SCOPES = ['app_mentions:read', 'chat:write', 'im:history', 'channels:history', 'groups:history', 'users:read']
export const SLACK_PERSON_SCOPES = ['search:read.public', 'search:read.private', 'search:read.im', 'search:read.mpim']
