import { BaseModelSchema } from '@activepieces/core-utils'
import { z } from 'zod'
import { EncryptedObject } from '../../../helper/encryption'

export const NotionRoot = z.object({
    id: z.uuid(),
    type: z.enum(['page', 'data_source']),
    title: z.string().trim().max(300),
})
export type NotionRoot = z.infer<typeof NotionRoot>

export const VbNotionLogin = z.object({
    ...BaseModelSchema,
    platformId: z.string(),
    projectId: z.string(),
    sourceId: z.string().nullable(),
    userId: z.string(),
    clientId: z.string(),
    botId: z.string(),
    workspaceId: z.string(),
    workspaceName: z.string(),
    tokens: EncryptedObject,
    roots: z.array(NotionRoot),
})
export type VbNotionLogin = z.infer<typeof VbNotionLogin>

export const NotionTokens = z.object({
    accessToken: z.string(),
    refreshToken: z.string().nullable(),
})
export type NotionTokens = z.infer<typeof NotionTokens>

export const NotionChoices = z.object({
    workspaceName: z.string(),
    pages: z.array(NotionRoot),
    chosen: z.array(z.string()),
    isCutOff: z.boolean(),
})
export type NotionChoices = z.infer<typeof NotionChoices>

export const NotionConnection = z.object({
    workspaceName: z.string(),
    connectedBy: z.string().nullable(),
    isMine: z.boolean(),
    pages: z.array(NotionRoot),
})
export type NotionConnection = z.infer<typeof NotionConnection>

export const NotionItemChange = z.object({
    id: z.string(),
    type: z.enum(['page', 'data_source', 'database']),
    parentId: z.string().nullable(),
})
export type NotionItemChange = z.infer<typeof NotionItemChange>

export const NOTION_HOST = 'api.notion.com'
