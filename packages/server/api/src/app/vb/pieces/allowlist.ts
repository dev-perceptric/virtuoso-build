import { existsSync, readFileSync } from 'fs'
import path from 'path'
import { isNil } from '@activepieces/core-utils'
import { FlowActionType, flowStructureUtil, FlowTriggerType, FlowVersion } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { system } from '../../helper/system/system'
import { AppSystemProp } from '../../helper/system/system-props'
import { AutomationEntitlements, vbEntitlements, vbLimitError } from '../billing/entitlements-client'

let loadedRows: Map<string, AllowlistRow> | null = null

export const vbPieceAllowlist = {
    load(): Map<string, AllowlistRow> {
        if (!isNil(loadedRows)) {
            return loadedRows
        }
        const file = findAllowlistFile()
        if (isNil(file)) {
            throw new Error(`Piece allowlist not found. Put it at ${ALLOWLIST_RELATIVE_PATH} or set AP_VB_PIECES_ALLOWLIST.`)
        }
        const rows = AllowlistFile.parse(JSON.parse(readFileSync(file, 'utf8')))
        loadedRows = new Map(rows.map((row) => [row.name, row]))
        return loadedRows
    },
    rows(): AllowlistRow[] {
        return [...vbPieceAllowlist.load().values()]
    },
    appConnected(): boolean {
        return vbAppConnected()
    },
    tierOf(pieceName: string): PieceTier | null {
        return vbPieceAllowlist.load().get(pieceName)?.tier ?? null
    },
    isUsable({ pieceName, planTier }: { pieceName: string, planTier: PieceTier | null }): boolean {
        if (!vbAppConnected()) {
            return STANDALONE_VB_PIECES.includes(pieceName) || !pieceName.startsWith(VB_ONLY_PIECE_PREFIX)
        }
        const tier = vbPieceAllowlist.tierOf(pieceName)
        if (isNil(tier)) {
            return false
        }
        return isNil(planTier) || planTier === 'paid' || tier === 'free'
    },
    async policyFor({ projectId, log }: { projectId?: string, log: FastifyBaseLogger }): Promise<PieceVisibilityPolicy> {
        const entitlements = isNil(projectId) ? null : await vbEntitlements(log).forProject(projectId)
        const planTier = entitlements?.pieceTier ?? null
        const isPieceVisible = (name: string): boolean => vbPieceAllowlist.isUsable({ pieceName: name, planTier })
        return {
            isPieceVisible,
            filterPieces: (pieces) => pieces.filter((piece) => isPieceVisible(piece.name)),
            filterComponents: (items) => items,
            filterPieceComponents: (piece) => piece,
        }
    },
    async assertFlowRunnable({ projectId, flowVersion, log }: { projectId: string, flowVersion: FlowVersion, log: FastifyBaseLogger }): Promise<void> {
        const entitlements = await vbEntitlements(log).forProject(projectId)
        vbPieceAllowlist.assertPiecesUsable({ flowVersion, entitlements })
    },
    assertPiecesUsable({ flowVersion, entitlements }: { flowVersion: FlowVersion, entitlements: AutomationEntitlements | null }): void {
        const planTier = entitlements?.pieceTier ?? null
        const locked = piecesIn(flowVersion).find((pieceName) => !vbPieceAllowlist.isUsable({ pieceName, planTier }))
        if (isNil(locked)) {
            return
        }
        const listed = !isNil(vbPieceAllowlist.tierOf(locked))
        throw vbLimitError({
            limitCode: 'automation_piece_locked',
            requiredPlan: listed ? undefined : null,
            entitlements,
            message: listed ? `${locked} needs a paid plan` : `${locked} is not available`,
        })
    },
}

function vbAppConnected(): boolean {
    const url = system.get(AppSystemProp.VB_WEB_URL)
    return !isNil(url) && url.length > 0
}

function piecesIn(flowVersion: FlowVersion): string[] {
    const names = flowStructureUtil.getAllSteps(flowVersion.trigger).flatMap((step) => {
        if (step.type === FlowActionType.PIECE || step.type === FlowTriggerType.PIECE) {
            return [step.settings.pieceName]
        }
        return []
    })
    return [...new Set(names)]
}

function findAllowlistFile(): string | null {
    const configured = system.get(AppSystemProp.VB_PIECES_ALLOWLIST)
    if (!isNil(configured) && configured.length > 0) {
        return existsSync(configured) ? configured : null
    }
    const candidates = [process.cwd(), __dirname].flatMap((start) => ancestorsOf(start))
    return candidates.map((dir) => path.join(dir, ALLOWLIST_RELATIVE_PATH)).find((file) => existsSync(file)) ?? null
}

function ancestorsOf(start: string): string[] {
    const parent = path.dirname(start)
    if (parent === start) {
        return [start]
    }
    return [start, ...ancestorsOf(parent)]
}

const VB_ONLY_PIECE_PREFIX = '@activepieces/piece-vb-'
const STANDALONE_VB_PIECES = ['@activepieces/piece-vb-ai']

const ALLOWLIST_RELATIVE_PATH = path.join('vb', 'pieces-allowlist.json')

const PieceTier = z.enum(['free', 'paid'])
export type PieceTier = z.infer<typeof PieceTier>

export const AllowlistRow = z.object({
    name: z.string(),
    version: z.string(),
    tier: PieceTier,
})
export type AllowlistRow = z.infer<typeof AllowlistRow>

const AllowlistFile = z.array(AllowlistRow)

export type PieceVisibilityPolicy = {
    isPieceVisible(name: string): boolean
    filterPieces<T extends { name: string }>(pieces: T[]): T[]
    filterComponents<T>(items: T[]): T[]
    filterPieceComponents<T>(piece: T): T
}
