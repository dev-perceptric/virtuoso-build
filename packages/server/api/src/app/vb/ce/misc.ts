import { ActivepiecesError, ErrorCode } from '@activepieces/core-utils'
import { FieldType, PopulatedTable, TableState } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { domainHelper } from '../../helper/domain-helper'
import { vbPieceAllowlist } from '../pieces/allowlist'

export const alertsService = (_log: FastifyBaseLogger) => ({
    async sendAlertOnRunFinish(_params: Record<string, unknown>): Promise<void> {
        return
    },
})

export const embedSubdomainService = (_log: FastifyBaseLogger) => ({
    async getByHostname(_params: { hostname: string }): Promise<{ platformId: string } | null> {
        return null
    },
})

export const federatedAuthnService = (_log: FastifyBaseLogger) => ({
    async getThirdPartyRedirectUrl(): Promise<string> {
        return domainHelper.getPublicUrl({ path: 'redirect' })
    },
})

export const gitRepoService = (_log: FastifyBaseLogger) => ({
    async onDeleted(_params: Record<string, unknown>): Promise<void> {
        return
    },
})

export const projectStateService = (_log: FastifyBaseLogger) => ({
    getTableState(table: PopulatedTable): TableState {
        return {
            id: table.id,
            name: table.name,
            externalId: table.externalId,
            status: table.status,
            trigger: table.trigger,
            fields: table.fields.map((field) => ({
                name: field.name,
                type: field.type,
                externalId: field.externalId,
                data: field.type === FieldType.STATIC_DROPDOWN ? field.data : null,
            })),
        }
    },
})

export const concurrencyPoolService = (_log: FastifyBaseLogger) => ({
    async getPoolLimit(_poolId: string): Promise<number | null> {
        return null
    },
    async getProjectPoolId(_projectId: string): Promise<string | null> {
        return null
    },
})

export const openRouterApi = {
    async createKey(_params: Record<string, unknown>): Promise<{ key: string, data: { hash: string } }> {
        throw featureDisabled('Managed AI keys are not available')
    },
    async isKeyLive(_params: { key: string }): Promise<boolean> {
        return false
    },
    async deleteKey(_params: { hash: string }): Promise<void> {
        return
    },
}

export const platformTemplateService = () => ({
    async create(_params: Record<string, unknown>): Promise<never> {
        throw featureDisabled('Platform templates are not available')
    },
    async update(_params: Record<string, unknown>): Promise<never> {
        throw featureDisabled('Platform templates are not available')
    },
})

export async function resolveVisibility({ projectId, log }: { platformId?: string, projectId?: string, log: FastifyBaseLogger }): Promise<VisibilityPolicy | null> {
    return vbPieceAllowlist.policyFor({ projectId, log })
}

export async function beginPlatformTeardown(_params: { platformId: string, log: FastifyBaseLogger }): Promise<void> {
    return
}

export const platformTeardownJobs = (_log: FastifyBaseLogger) => ({
    async hardDeletePlatformHandler(_data: unknown): Promise<void> {
        return
    },
})

function featureDisabled(message: string): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.FEATURE_DISABLED, params: { message } })
}

export type VisibilityPolicy = {
    isPieceVisible(name: string): boolean
    filterPieces<T extends { name: string }>(pieces: T[]): T[]
    filterComponents<T>(items: T[]): T[]
    filterPieceComponents<T>(piece: T): T
}
