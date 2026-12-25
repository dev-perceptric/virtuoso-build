import { Project } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'
import { VbAgent, VbAgentRun } from './agent-types'

export const VbAgentEntity = new EntitySchema<VbAgentSchema>({
    name: 'vb_agent',
    columns: {
        ...BaseColumnSchemaPart,
        projectId: { ...ApIdSchema, nullable: false },
        name: { type: String, nullable: false },
        description: { type: String, nullable: false, default: '' },
        instructions: { type: String, nullable: false, default: '' },
        tier: { type: String, nullable: false, default: 'fast' },
        tools: { type: 'jsonb', nullable: false, default: [] },
        outputFields: { type: 'jsonb', nullable: false, default: [] },
        maxSteps: { type: Number, nullable: false, default: 15 },
        searchesLibrary: { type: Boolean, nullable: false, default: false },
        avatarSeed: { type: String, nullable: false },
    },
    indices: [
        { name: 'idx_vb_agent_project_id', columns: ['projectId'] },
    ],
    relations: {
        project: {
            type: 'many-to-one',
            target: 'project',
            onDelete: 'CASCADE',
            joinColumn: { name: 'projectId', foreignKeyConstraintName: 'fk_vb_agent_project_id' },
        },
    },
})

export const VbAgentRunEntity = new EntitySchema<VbAgentRunSchema>({
    name: 'vb_agent_run',
    columns: {
        ...BaseColumnSchemaPart,
        agentId: { ...ApIdSchema, nullable: false },
        projectId: { ...ApIdSchema, nullable: false },
        source: { type: String, nullable: false },
        flowRunId: { type: String, nullable: true },
        waitpointId: { type: String, nullable: true },
        prompt: { type: String, nullable: false },
        status: { type: String, nullable: false },
        transcript: { type: 'jsonb', nullable: false, default: [] },
        output: { type: 'jsonb', nullable: true },
        error: { type: String, nullable: true },
        toolCalls: { type: Number, nullable: false, default: 0 },
        finished: { type: 'timestamp with time zone', nullable: true },
        startedByUserId: { ...ApIdSchema, nullable: true },
        state: { type: 'jsonb', nullable: true },
    },
    indices: [
        { name: 'idx_vb_agent_run_project_id_agent_id_created', columns: ['projectId', 'agentId', 'created'] },
    ],
    relations: {
        agent: {
            type: 'many-to-one',
            target: 'vb_agent',
            onDelete: 'CASCADE',
            joinColumn: { name: 'agentId', foreignKeyConstraintName: 'fk_vb_agent_run_agent_id' },
        },
        project: {
            type: 'many-to-one',
            target: 'project',
            onDelete: 'CASCADE',
            joinColumn: { name: 'projectId', foreignKeyConstraintName: 'fk_vb_agent_run_project_id' },
        },
    },
})

type VbAgentSchema = VbAgent & {
    project: Project
}

export type VbAgentRunSchema = VbAgentRun & {
    state: unknown
    agent: VbAgent
    project: Project
}
