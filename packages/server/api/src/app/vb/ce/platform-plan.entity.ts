import { Platform, PlatformPlan } from '@activepieces/shared'
import { EntitySchema, EntitySchemaColumnOptions } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'

const bool = (defaultValue: boolean): EntitySchemaColumnOptions => ({ type: Boolean, nullable: false, default: defaultValue })
const optionalNumber: EntitySchemaColumnOptions = { type: Number, nullable: true }
const optionalString: EntitySchemaColumnOptions = { type: String, nullable: true }

export const PlatformPlanEntity = new EntitySchema<PlatformPlanSchema>({
    name: 'platform_plan',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: { ...ApIdSchema, nullable: false },
        plan: optionalString,
        includedCredits: { type: Number, nullable: false, default: 0 },
        tablesEnabled: bool(true),
        eventStreamingEnabled: bool(false),
        environmentsEnabled: bool(false),
        analyticsEnabled: bool(true),
        showPoweredBy: bool(false),
        auditLogEnabled: bool(false),
        embeddingEnabled: bool(false),
        aiProvidersEnabled: bool(true),
        chatEnabled: bool(false),
        agentsEnabled: bool(false),
        workerGroupsEnabled: bool(false),
        managePiecesEnabled: bool(false),
        customPiecesEnabled: bool(true),
        manageTemplatesEnabled: bool(false),
        customAppearanceEnabled: bool(false),
        billedTeamProjectsLimit: optionalNumber,
        usersLimit: optionalNumber,
        scheduledUsersLimit: optionalNumber,
        projectRolesEnabled: bool(false),
        globalConnectionsEnabled: bool(false),
        customRolesEnabled: bool(false),
        apiKeysEnabled: bool(false),
        ssoEnabled: bool(false),
        secretManagersEnabled: bool(false),
        scimEnabled: bool(false),
        multipleEmailDomainsEnabled: bool(false),
        licenseKey: optionalString,
        licenseExpiresAt: { type: 'timestamp with time zone', nullable: true },
        projectsLimit: optionalNumber,
        activeFlowsLimit: optionalNumber,
        dedicatedWorkers: { type: 'jsonb', nullable: true },
        canary: bool(false),
        customDomainsEnabled: bool(false),
        workerGroupId: optionalString,
    },
    indices: [
        { name: 'idx_platform_plan_platform_id', columns: ['platformId'], unique: true },
    ],
    relations: {
        platform: {
            type: 'one-to-one',
            target: 'platform',
            onDelete: 'CASCADE',
            joinColumn: { name: 'platformId', foreignKeyConstraintName: 'fk_platform_plan_platform_id' },
        },
    },
})

type PlatformPlanSchema = PlatformPlan & {
    platform: Platform
}
