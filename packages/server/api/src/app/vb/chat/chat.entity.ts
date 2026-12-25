import { Project } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'
import { EncryptedObject } from '../../helper/encryption'
import { VbChatConversation } from './chat-types'

export const VbChatConversationEntity = new EntitySchema<VbChatConversationSchema>({
    name: 'vb_chat_conversation',
    columns: {
        ...BaseColumnSchemaPart,
        projectId: { ...ApIdSchema, nullable: false },
        userId: { ...ApIdSchema, nullable: false },
        title: { type: String, nullable: false, default: '' },
        messages: { type: 'jsonb', nullable: false, default: [] },
    },
    indices: [
        { name: 'idx_vb_chat_conversation_project_id_user_id_updated', columns: ['projectId', 'userId', 'updated'] },
    ],
    relations: {
        project: {
            type: 'many-to-one',
            target: 'project',
            onDelete: 'CASCADE',
            joinColumn: { name: 'projectId', foreignKeyConstraintName: 'fk_vb_chat_conversation_project_id' },
        },
    },
})

export const VbChatMcpServerEntity = new EntitySchema<VbChatMcpServerSchema>({
    name: 'vb_chat_mcp_server',
    columns: {
        ...BaseColumnSchemaPart,
        projectId: { ...ApIdSchema, nullable: false },
        name: { type: String, nullable: false },
        url: { type: String, nullable: false },
        token: { type: 'jsonb', nullable: true },
    },
    indices: [
        { name: 'idx_vb_chat_mcp_server_project_id', columns: ['projectId'] },
    ],
    relations: {
        project: {
            type: 'many-to-one',
            target: 'project',
            onDelete: 'CASCADE',
            joinColumn: { name: 'projectId', foreignKeyConstraintName: 'fk_vb_chat_mcp_server_project_id' },
        },
    },
})

type VbChatConversationSchema = VbChatConversation & {
    project: Project
}

export type VbChatMcpServerRow = Omit<VbChatMcpServerSchema, 'project'>

type VbChatMcpServerSchema = {
    id: string
    created: string
    updated: string
    projectId: string
    name: string
    url: string
    token: EncryptedObject | null
    project: Project
}
