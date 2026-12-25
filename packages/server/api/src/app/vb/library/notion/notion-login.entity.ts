import { Project } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../../database/database-common'
import { VbSource } from '../library-types'
import { VbNotionLogin } from './notion-types'

export const VbNotionLoginEntity = new EntitySchema<VbNotionLoginSchema>({
    name: 'vb_notion_login',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: { ...ApIdSchema, nullable: false },
        projectId: { ...ApIdSchema, nullable: false },
        sourceId: { ...ApIdSchema, nullable: true },
        userId: { ...ApIdSchema, nullable: false },
        clientId: { type: String, nullable: false },
        botId: { type: String, nullable: false },
        workspaceId: { type: String, nullable: false },
        workspaceName: { type: String, nullable: false },
        tokens: { type: 'jsonb', nullable: false },
        roots: { type: 'jsonb', nullable: false, default: [] },
    },
    indices: [
        { name: 'idx_vb_notion_login_source_id', columns: ['sourceId'], unique: true },
        { name: 'idx_vb_notion_login_project_id', columns: ['projectId'] },
        { name: 'idx_vb_notion_login_workspace_id_client_id', columns: ['workspaceId', 'clientId'] },
    ],
    relations: {
        project: {
            type: 'many-to-one',
            target: 'project',
            onDelete: 'CASCADE',
            joinColumn: { name: 'projectId', foreignKeyConstraintName: 'fk_vb_notion_login_project_id' },
        },
        source: {
            type: 'many-to-one',
            target: 'vb_source',
            onDelete: 'CASCADE',
            joinColumn: { name: 'sourceId', foreignKeyConstraintName: 'fk_vb_notion_login_source_id' },
        },
    },
})

type VbNotionLoginSchema = VbNotionLogin & { project: Project, source: VbSource | null }
