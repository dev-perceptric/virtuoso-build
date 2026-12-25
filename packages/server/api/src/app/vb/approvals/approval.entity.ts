import { Project } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'
import { VbAgentRun } from '../agents/agent-types'
import { VbChatConversation } from '../chat/chat-types'
import { VbSlackThread } from '../slack/slack-types'
import { VbApproval } from './approval-types'

export const VbApprovalEntity = new EntitySchema<VbApprovalSchema>({
    name: 'vb_approval',
    columns: {
        ...BaseColumnSchemaPart,
        projectId: { ...ApIdSchema, nullable: false },
        userId: { ...ApIdSchema, nullable: true },
        source: { type: String, nullable: false },
        conversationId: { ...ApIdSchema, nullable: true },
        turnId: { ...ApIdSchema, nullable: true },
        agentRunId: { ...ApIdSchema, nullable: true },
        agentName: { type: String, nullable: true },
        toolCallId: { type: String, nullable: true },
        title: { type: String, nullable: false },
        pieceName: { type: String, nullable: true },
        connectionName: { type: String, nullable: true },
        classification: { type: String, nullable: true },
        details: { type: 'jsonb', nullable: false, default: [] },
        payload: { type: 'jsonb', nullable: false },
        status: { type: String, nullable: false, default: 'pending' },
        result: { type: 'jsonb', nullable: true },
        decidedByUserId: { ...ApIdSchema, nullable: true },
        decidedAt: { type: 'timestamp with time zone', nullable: true },
        expiresAt: { type: 'timestamp with time zone', nullable: false },
        followedUp: { type: Boolean, nullable: false, default: false },
        slackThreadId: { ...ApIdSchema, nullable: true },
        slackMessageTs: { type: String, nullable: true },
    },
    indices: [
        { name: 'idx_vb_approval_project_id_user_id_created', columns: ['projectId', 'userId', 'created'] },
        { name: 'idx_vb_approval_conversation_id', columns: ['conversationId'] },
        { name: 'idx_vb_approval_turn_id', columns: ['turnId'] },
        { name: 'idx_vb_approval_agent_run_id', columns: ['agentRunId'] },
        { name: 'idx_vb_approval_status_expires_at', columns: ['status', 'expiresAt'] },
        { name: 'idx_vb_approval_slack_thread_id', columns: ['slackThreadId'] },
    ],
    relations: {
        project: {
            type: 'many-to-one',
            target: 'project',
            onDelete: 'CASCADE',
            joinColumn: { name: 'projectId', foreignKeyConstraintName: 'fk_vb_approval_project_id' },
        },
        conversation: {
            type: 'many-to-one',
            target: 'vb_chat_conversation',
            nullable: true,
            onDelete: 'CASCADE',
            joinColumn: { name: 'conversationId', foreignKeyConstraintName: 'fk_vb_approval_conversation_id' },
        },
        agentRun: {
            type: 'many-to-one',
            target: 'vb_agent_run',
            nullable: true,
            onDelete: 'CASCADE',
            joinColumn: { name: 'agentRunId', foreignKeyConstraintName: 'fk_vb_approval_agent_run_id' },
        },
        slackThread: {
            type: 'many-to-one',
            target: 'vb_slack_thread',
            nullable: true,
            onDelete: 'SET NULL',
            joinColumn: { name: 'slackThreadId', foreignKeyConstraintName: 'fk_vb_approval_slack_thread_id' },
        },
    },
})

type VbApprovalSchema = VbApproval & {
    project: Project
    conversation: VbChatConversation
    agentRun: VbAgentRun
    slackThread: VbSlackThread | null
}
