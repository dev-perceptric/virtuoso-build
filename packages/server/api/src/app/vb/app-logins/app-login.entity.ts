import { BaseModelSchema } from '@activepieces/core-utils'
import { EntitySchema } from 'typeorm'
import { z } from 'zod'
import { BaseColumnSchemaPart } from '../../database/database-common'
import { EncryptedObject } from '../../helper/encryption'

export const VbAppLoginEntity = new EntitySchema<VbAppLogin>({
    name: 'vb_app_login',
    columns: {
        ...BaseColumnSchemaPart,
        tokenHost: { type: String, nullable: false },
        clientId: { type: String, nullable: false },
        clientSecret: { type: 'jsonb', nullable: false },
        active: { type: Boolean, nullable: false },
    },
    indices: [
        { name: 'idx_vb_app_login_token_host_client_id', columns: ['tokenHost', 'clientId'], unique: true },
        { name: 'idx_vb_app_login_active_token_host', columns: ['tokenHost'], unique: true, where: '"active"' },
    ],
})

const VbAppLogin = z.object({
    ...BaseModelSchema,
    tokenHost: z.string(),
    clientId: z.string(),
    clientSecret: EncryptedObject,
    active: z.boolean(),
})
type VbAppLogin = z.infer<typeof VbAppLogin>
