import { Project, User } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'
import { VbChatConversation } from '../chat/chat-types'
import { VbSlackPerson, VbSlackThread, VbSlackWorkspace } from './slack-types'

export const VbSlackWorkspaceEntity = new EntitySchema<VbSlackWorkspaceSchema>({
    name: 'vb_slack_workspace',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: { ...ApIdSchema, nullable: false },
        projectId: { ...ApIdSchema, nullable: false },
        connectedByUserId: { ...ApIdSchema, nullable: false },
        clientId: { type: String, nullable: false },
        slackTeamId: { type: String, nullable: false },
        slackTeamName: { type: String, nullable: false },
        botUserId: { type: String, nullable: false },
        tokens: { type: 'jsonb', nullable: false },
    },
    indices: [
        { name: 'idx_vb_slack_workspace_client_id_slack_team_id', columns: ['clientId', 'slackTeamId'], unique: true },
        { name: 'idx_vb_slack_workspace_project_id', columns: ['projectId'], unique: true },
    ],
    relations: {
        project: {
            type: 'many-to-one',
            target: 'project',
            onDelete: 'CASCADE',
            joinColumn: { name: 'projectId', foreignKeyConstraintName: 'fk_vb_slack_workspace_project_id' },
        },
    },
})

export const VbSlackPersonEntity = new EntitySchema<VbSlackPersonSchema>({
    name: 'vb_slack_person',
    columns: {
        ...BaseColumnSchemaPart,
        userId: { ...ApIdSchema, nullable: false },
        clientId: { type: String, nullable: false },
        slackTeamId: { type: String, nullable: false },
        slackTeamName: { type: String, nullable: false },
        slackUserId: { type: String, nullable: false },
        tokens: { type: 'jsonb', nullable: false },
    },
    indices: [
        { name: 'idx_vb_slack_person_user_id', columns: ['userId'], unique: true },
        { name: 'idx_vb_slack_person_client_id_slack_team_id_slack_user_id', columns: ['clientId', 'slackTeamId', 'slackUserId'] },
    ],
    relations: {
        user: {
            type: 'many-to-one',
            target: 'user',
            onDelete: 'CASCADE',
            joinColumn: { name: 'userId', foreignKeyConstraintName: 'fk_vb_slack_person_user_id' },
        },
    },
})

export const VbSlackThreadEntity = new EntitySchema<VbSlackThreadSchema>({
    name: 'vb_slack_thread',
    columns: {
        ...BaseColumnSchemaPart,
        workspaceId: { ...ApIdSchema, nullable: false },
        conversationId: { ...ApIdSchema, nullable: false },
        userId: { ...ApIdSchema, nullable: false },
        channelId: { type: String, nullable: false },
        threadTs: { type: String, nullable: false },
        isPrivate: { type: Boolean, nullable: false },
    },
    indices: [
        { name: 'idx_vb_slack_thread_place', columns: ['workspaceId', 'channelId', 'threadTs', 'userId'], unique: true },
        { name: 'idx_vb_slack_thread_conversation_id', columns: ['conversationId'] },
    ],
    relations: {
        workspace: {
            type: 'many-to-one',
            target: 'vb_slack_workspace',
            onDelete: 'CASCADE',
            joinColumn: { name: 'workspaceId', foreignKeyConstraintName: 'fk_vb_slack_thread_workspace_id' },
        },
        conversation: {
            type: 'many-to-one',
            target: 'vb_chat_conversation',
            onDelete: 'CASCADE',
            joinColumn: { name: 'conversationId', foreignKeyConstraintName: 'fk_vb_slack_thread_conversation_id' },
        },
    },
})

type VbSlackWorkspaceSchema = VbSlackWorkspace & { project: Project }
type VbSlackPersonSchema = VbSlackPerson & { user: User }
type VbSlackThreadSchema = VbSlackThread & { workspace: VbSlackWorkspace, conversation: VbChatConversation }
