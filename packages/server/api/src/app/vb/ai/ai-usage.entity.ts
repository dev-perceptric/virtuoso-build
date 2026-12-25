import { Platform } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'
import { VbAiLimit, VbAiUsage } from './ai-usage-types'

export const VbAiUsageEntity = new EntitySchema<VbAiUsageSchema>({
    name: 'vb_ai_usage',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: { ...ApIdSchema, nullable: false },
        projectId: { ...ApIdSchema, nullable: false },
        source: { type: String, nullable: false },
        agentId: { ...ApIdSchema, nullable: true },
        agentName: { type: String, nullable: true },
        provider: { type: String, nullable: false },
        model: { type: String, nullable: false },
        sharedKey: { type: Boolean, nullable: false },
        status: { type: String, nullable: false },
        inputTokens: { type: Number, nullable: false, default: 0 },
        outputTokens: { type: Number, nullable: false, default: 0 },
        costUsd: { type: 'double precision', nullable: true },
    },
    indices: [
        { name: 'idx_vb_ai_usage_platform_id_created', columns: ['platformId', 'created'] },
    ],
    relations: {
        platform: {
            type: 'many-to-one',
            target: 'platform',
            onDelete: 'CASCADE',
            joinColumn: { name: 'platformId', foreignKeyConstraintName: 'fk_vb_ai_usage_platform_id' },
        },
    },
})

export const VbAiLimitEntity = new EntitySchema<VbAiLimitSchema>({
    name: 'vb_ai_limit',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: { ...ApIdSchema, nullable: false },
        limitUsd: { type: 'double precision', nullable: true },
        ceilingUsd: { type: 'double precision', nullable: true },
        warnedMonth: { type: String, nullable: true },
        stoppedMonth: { type: String, nullable: true },
    },
    indices: [
        { name: 'idx_vb_ai_limit_platform_id', columns: ['platformId'], unique: true },
    ],
    relations: {
        platform: {
            type: 'many-to-one',
            target: 'platform',
            onDelete: 'CASCADE',
            joinColumn: { name: 'platformId', foreignKeyConstraintName: 'fk_vb_ai_limit_platform_id' },
        },
    },
})

type VbAiUsageSchema = VbAiUsage & { platform: Platform }
type VbAiLimitSchema = VbAiLimit & { platform: Platform }
