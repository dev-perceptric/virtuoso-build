import { BaseModelSchema, DateOrString } from '@activepieces/core-utils'
import { EntitySchema } from 'typeorm'
import { z } from 'zod'
import { BaseColumnSchemaPart } from '../../../database/database-common'
import { EncryptedObject } from '../../../helper/encryption'

export const VbGithubAppEntity = new EntitySchema<VbGithubApp>({
    name: 'vb_github_app',
    columns: {
        ...BaseColumnSchemaPart,
        appId: { type: String, nullable: false },
        clientId: { type: String, nullable: false },
        slug: { type: String, nullable: false },
        name: { type: String, nullable: false },
        secrets: { type: 'jsonb', nullable: false },
        active: { type: Boolean, nullable: false },
        lastEventAt: { type: 'timestamp with time zone', nullable: true },
    },
    indices: [
        { name: 'idx_vb_github_app_client_id', columns: ['clientId'], unique: true },
        { name: 'idx_vb_github_app_active', columns: ['active'], unique: true, where: '"active"' },
    ],
})

export const VbGithubApp = z.object({
    ...BaseModelSchema,
    appId: z.string(),
    clientId: z.string(),
    slug: z.string(),
    name: z.string(),
    secrets: EncryptedObject,
    active: z.boolean(),
    lastEventAt: z.nullable(DateOrString),
})
export type VbGithubApp = z.infer<typeof VbGithubApp>
