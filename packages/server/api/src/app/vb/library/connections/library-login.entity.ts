import { Project } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../../database/database-common'
import { VbSource } from '../library-types'
import { VbLibraryLogin } from './connection-types'

export const VbLibraryLoginEntity = new EntitySchema<VbLibraryLoginSchema>({
    name: 'vb_library_login',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: { ...ApIdSchema, nullable: false },
        projectId: { ...ApIdSchema, nullable: false },
        sourceId: { ...ApIdSchema, nullable: true },
        userId: { ...ApIdSchema, nullable: false },
        kind: { type: String, nullable: false },
        clientId: { type: String, nullable: false },
        accountName: { type: String, nullable: false },
        tokens: { type: 'jsonb', nullable: true },
        places: { type: 'jsonb', nullable: false, default: [] },
        lookedAt: { type: 'timestamp with time zone', nullable: true },
    },
    indices: [
        { name: 'idx_vb_library_login_source_id', columns: ['sourceId'], unique: true },
        { name: 'idx_vb_library_login_project_id', columns: ['projectId'] },
        { name: 'idx_vb_library_login_kind_client_id', columns: ['kind', 'clientId'] },
    ],
    relations: {
        project: {
            type: 'many-to-one',
            target: 'project',
            onDelete: 'CASCADE',
            joinColumn: { name: 'projectId', foreignKeyConstraintName: 'fk_vb_library_login_project_id' },
        },
        source: {
            type: 'many-to-one',
            target: 'vb_source',
            onDelete: 'CASCADE',
            joinColumn: { name: 'sourceId', foreignKeyConstraintName: 'fk_vb_library_login_source_id' },
        },
    },
})

type VbLibraryLoginSchema = VbLibraryLogin & { project: Project, source: VbSource | null }
