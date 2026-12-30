import { Project, User } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'
import { EncryptedObject } from '../../helper/encryption'
import { VbChatConversation, VbChatFile, VbChatMember, VbChatMessage, VbChatRating } from './chat-types'

export const VbChatConversationEntity = new EntitySchema<VbChatConversationSchema>({
    name: 'vb_chat_conversation',
    columns: {
        ...BaseColumnSchemaPart,
        projectId: { ...ApIdSchema, nullable: false },
        userId: { ...ApIdSchema, nullable: false },
        title: { type: String, nullable: false, default: '' },
        messages: { type: 'jsonb', nullable: false, default: [], select: false },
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

export const VbChatMessageEntity = new EntitySchema<VbChatMessageSchema>({
    name: 'vb_chat_message',
    columns: {
        ...BaseColumnSchemaPart,
        position: { type: 'bigint', nullable: false, generated: 'increment' },
        conversationId: { ...ApIdSchema, nullable: false },
        userId: { ...ApIdSchema, nullable: true },
        role: { type: String, nullable: false },
        text: { type: 'text', nullable: false, default: '' },
        status: { type: String, nullable: false, default: 'done' },
        doing: { type: String, nullable: true },
        toolCalls: { type: 'jsonb', nullable: false, default: [] },
        approvals: { type: 'jsonb', nullable: false, default: [] },
        sources: { type: 'jsonb', nullable: false, default: [] },
        cards: { type: 'jsonb', nullable: false, default: [] },
        foundNothing: { type: Boolean, nullable: false, default: false },
        via: { type: String, nullable: false, default: 'app' },
    },
    indices: [
        { name: 'idx_vb_chat_message_conversation_id_position', columns: ['conversationId', 'position'] },
    ],
    relations: {
        conversation: {
            type: 'many-to-one',
            target: 'vb_chat_conversation',
            onDelete: 'CASCADE',
            joinColumn: { name: 'conversationId', foreignKeyConstraintName: 'fk_vb_chat_message_conversation_id' },
        },
    },
})

export const VbChatMemberEntity = new EntitySchema<VbChatMemberSchema>({
    name: 'vb_chat_member',
    columns: {
        ...BaseColumnSchemaPart,
        conversationId: { ...ApIdSchema, nullable: false },
        userId: { ...ApIdSchema, nullable: false },
        addedByUserId: { ...ApIdSchema, nullable: false },
        seenAt: { type: 'timestamp with time zone', nullable: true },
    },
    indices: [
        { name: 'idx_vb_chat_member_conversation_id_user_id', columns: ['conversationId', 'userId'], unique: true },
        { name: 'idx_vb_chat_member_user_id', columns: ['userId'] },
    ],
    relations: {
        conversation: {
            type: 'many-to-one',
            target: 'vb_chat_conversation',
            onDelete: 'CASCADE',
            joinColumn: { name: 'conversationId', foreignKeyConstraintName: 'fk_vb_chat_member_conversation_id' },
        },
        user: {
            type: 'many-to-one',
            target: 'user',
            onDelete: 'CASCADE',
            joinColumn: { name: 'userId', foreignKeyConstraintName: 'fk_vb_chat_member_user_id' },
        },
    },
})

export const VbChatFileEntity = new EntitySchema<VbChatFileSchema>({
    name: 'vb_chat_file',
    columns: {
        ...BaseColumnSchemaPart,
        conversationId: { ...ApIdSchema, nullable: false },
        messageId: { ...ApIdSchema, nullable: true },
        userId: { ...ApIdSchema, nullable: false },
        fileId: { ...ApIdSchema, nullable: false },
        name: { type: String, nullable: false },
        size: { type: Number, nullable: false },
        text: { type: 'text', nullable: false },
    },
    indices: [
        { name: 'idx_vb_chat_file_conversation_id', columns: ['conversationId'] },
        { name: 'idx_vb_chat_file_message_id', columns: ['messageId'] },
    ],
    relations: {
        conversation: {
            type: 'many-to-one',
            target: 'vb_chat_conversation',
            onDelete: 'CASCADE',
            joinColumn: { name: 'conversationId', foreignKeyConstraintName: 'fk_vb_chat_file_conversation_id' },
        },
        message: {
            type: 'many-to-one',
            target: 'vb_chat_message',
            onDelete: 'CASCADE',
            joinColumn: { name: 'messageId', foreignKeyConstraintName: 'fk_vb_chat_file_message_id' },
        },
    },
})

export const VbChatRatingEntity = new EntitySchema<VbChatRatingSchema>({
    name: 'vb_chat_rating',
    columns: {
        ...BaseColumnSchemaPart,
        messageId: { ...ApIdSchema, nullable: false },
        userId: { ...ApIdSchema, nullable: false },
        rating: { type: String, nullable: false },
        reason: { type: String, nullable: true },
    },
    indices: [
        { name: 'idx_vb_chat_rating_message_id_user_id', columns: ['messageId', 'userId'], unique: true },
        { name: 'idx_vb_chat_rating_user_id', columns: ['userId'] },
    ],
    relations: {
        message: {
            type: 'many-to-one',
            target: 'vb_chat_message',
            onDelete: 'CASCADE',
            joinColumn: { name: 'messageId', foreignKeyConstraintName: 'fk_vb_chat_rating_message_id' },
        },
        user: {
            type: 'many-to-one',
            target: 'user',
            onDelete: 'CASCADE',
            joinColumn: { name: 'userId', foreignKeyConstraintName: 'fk_vb_chat_rating_user_id' },
        },
    },
})

type VbChatConversationSchema = VbChatConversation & {
    messages: unknown[]
    project: Project
}

type VbChatMessageSchema = VbChatMessage & { conversation: VbChatConversation }
type VbChatMemberSchema = VbChatMember & { conversation: VbChatConversation, user: User }
type VbChatFileSchema = VbChatFile & { conversation: VbChatConversation, message: VbChatMessage | null }
type VbChatRatingSchema = VbChatRating & { message: VbChatMessage, user: User }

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
