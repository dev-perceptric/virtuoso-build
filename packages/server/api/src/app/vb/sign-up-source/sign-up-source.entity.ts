import { User } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'

export const VbSignUpSourceEntity = new EntitySchema<VbSignUpSourceSchema>({
    name: 'vb_sign_up_source',
    columns: {
        ...BaseColumnSchemaPart,
        userId: { ...ApIdSchema, nullable: false },
        source: { type: String, nullable: false },
        page: { type: String, nullable: true },
    },
    indices: [
        { name: 'idx_vb_sign_up_source_user_id', columns: ['userId'], unique: true },
        { name: 'idx_vb_sign_up_source_source_page', columns: ['source', 'page'] },
    ],
    relations: {
        user: {
            type: 'many-to-one',
            target: 'user',
            onDelete: 'CASCADE',
            joinColumn: { name: 'userId', foreignKeyConstraintName: 'fk_vb_sign_up_source_user_id' },
        },
    },
})

export type VbSignUpSource = {
    id: string
    created: string
    updated: string
    userId: string
    source: string
    page: string | null
}

type VbSignUpSourceSchema = VbSignUpSource & {
    user: User
}
