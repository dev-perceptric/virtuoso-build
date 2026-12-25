import { ActivepiecesError, apId, ErrorCode, isNil, sanitizeObjectForPostgresql } from '@activepieces/core-utils'
import { Permission } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { In, IsNull } from 'typeorm'
import { repoFactory } from '../../core/db/repo-factory'
import { VbAgentRunEntity } from '../agents/agent.entity'
import { projectMemberService } from '../ce/project-members'
import { returnedRows } from '../db/returned-rows'
import { ApprovalDetail, ApprovalPayload, ApprovalSource, ApprovalView, VbApproval } from './approval-types'
import { VbApprovalEntity } from './approval.entity'

const approvalRepo = repoFactory(VbApprovalEntity)
const agentRunRepo = repoFactory(VbAgentRunEntity)

export const vbApprovalService = (log: FastifyBaseLogger) => ({
    async request(input: RequestApprovalParams): Promise<VbApproval> {
        const approval = {
            id: apId(),
            projectId: input.projectId,
            userId: input.userId,
            source: input.source,
            conversationId: input.conversationId ?? null,
            turnId: input.turnId ?? null,
            agentRunId: input.agentRunId ?? null,
            agentName: input.agentName ?? null,
            toolCallId: input.toolCallId ?? null,
            slackThreadId: input.slackThreadId ?? null,
            title: input.title,
            pieceName: input.pieceName ?? null,
            connectionName: input.connectionName ?? null,
            classification: input.classification ?? null,
            details: sanitizeObjectForPostgresql(input.details),
            payload: sanitizeObjectForPostgresql(input.payload),
            status: 'pending' as const,
            expiresAt: dayjs().add(EXPIRES_AFTER_HOURS, 'hour').toISOString(),
        }
        await approvalRepo().save(approval)
        log.info({ approval: { id: approval.id, source: approval.source }, project: { id: approval.projectId } }, '[vbApprovalService#request] Waiting for a person')
        return approvalRepo().findOneByOrFail({ id: approval.id, projectId: approval.projectId })
    },
    async list({ projectId, userId }: Viewer): Promise<ApprovalView[]> {
        const scope = await visibleTo({ projectId, userId, log })
        const [waiting, decided] = await Promise.all([
            approvalRepo().find({ where: scope.map((where) => ({ ...where, status: 'pending' as const })), order: { created: 'DESC' }, take: LIST_LIMIT }),
            approvalRepo().find({ where: scope.map((where) => ({ ...where, status: In(DECIDED) })), order: { updated: 'DESC' }, take: LIST_LIMIT }),
        ])
        return toViews([...waiting, ...decided])
    },
    async countPending({ projectId, userId }: Viewer): Promise<number> {
        const scope = await visibleTo({ projectId, userId, log })
        return approvalRepo().count({ where: scope.map((where) => ({ ...where, status: 'pending' as const })) })
    },
    async getForUserOrThrow({ id, projectId, userId }: Viewer & { id: string }): Promise<VbApproval> {
        const scope = await visibleTo({ projectId, userId, log })
        const approval = await approvalRepo().findOne({ where: scope.map((where) => ({ ...where, id })) })
        if (isNil(approval)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'approval', entityId: id } })
        }
        return approval
    },
    async view(approval: VbApproval): Promise<ApprovalView> {
        const [view] = await toViews([approval])
        return view
    },
    async claim({ id, projectId, userId }: Viewer & { id: string }): Promise<boolean> {
        const result: unknown = await approvalRepo().query(
            'UPDATE "vb_approval" SET "status" = \'running\', "decidedByUserId" = $1, "decidedAt" = now(), "updated" = now() WHERE "id" = $2 AND "projectId" = $3 AND "status" = \'pending\' AND "expiresAt" > now() RETURNING "id"',
            [userId, id, projectId],
        )
        return returnedRows.count(result) === 1
    },
    async decline({ id, projectId, userId }: Viewer & { id: string }): Promise<boolean> {
        const result: unknown = await approvalRepo().query(
            'UPDATE "vb_approval" SET "status" = \'declined\', "decidedByUserId" = $1, "decidedAt" = now(), "updated" = now() WHERE "id" = $2 AND "projectId" = $3 AND "status" = \'pending\' RETURNING "id"',
            [userId, id, projectId],
        )
        return returnedRows.count(result) === 1
    },
    async saveResult({ id, projectId, ok, output }: { id: string, projectId: string, ok: boolean, output: unknown }): Promise<void> {
        await approvalRepo().query(
            'UPDATE "vb_approval" SET "status" = $1, "result" = $2, "updated" = now() WHERE "id" = $3 AND "projectId" = $4 AND "status" = \'running\'',
            [ok ? 'done' : 'failed', JSON.stringify(sanitizeObjectForPostgresql(output ?? null)), id, projectId],
        )
    },
    async takeTurnResults({ projectId, turnId }: { projectId: string, turnId: string }): Promise<VbApproval[]> {
        const result: unknown = await approvalRepo().query(TAKE_TURN_RESULTS_SQL, [turnId, projectId])
        return loadInOrder({ ids: returnedRows.ids(result), projectId })
    },
    async listByRun({ projectId, runId }: { projectId: string, runId: string }): Promise<VbApproval[]> {
        return approvalRepo().find({ where: { projectId, agentRunId: runId }, order: { created: 'ASC' } })
    },
    async showInSlack({ ids, projectId, threadId }: { ids: string[], projectId: string, threadId: string }): Promise<void> {
        await approvalRepo().update({ id: In(ids), projectId, slackThreadId: IsNull() }, { slackThreadId: threadId })
    },
    async rememberSlackMessage({ id, projectId, ts }: { id: string, projectId: string, ts: string }): Promise<void> {
        await approvalRepo().update({ id, projectId }, { slackMessageTs: ts })
    },
    async getOne({ id, projectId }: { id: string, projectId: string }): Promise<VbApproval | null> {
        return approvalRepo().findOneBy({ id, projectId })
    },
    async takeExpired(): Promise<VbApproval[]> {
        const result: unknown = await approvalRepo().query(
            'UPDATE "vb_approval" SET "status" = \'expired\', "updated" = now() WHERE "status" = \'pending\' AND "expiresAt" <= now() RETURNING "id"',
        )
        const ids = returnedRows.ids(result)
        return ids.length === 0 ? [] : approvalRepo().findBy({ id: In(ids) })
    },
    async takeInterrupted(): Promise<VbApproval[]> {
        const result: unknown = await approvalRepo().query(
            'UPDATE "vb_approval" SET "status" = \'failed\', "result" = $1, "updated" = now() WHERE "status" = \'running\' AND "decidedAt" < now() - interval \'30 minutes\' RETURNING "id"',
            [JSON.stringify({ error: 'interrupted' })],
        )
        const ids = returnedRows.ids(result)
        return ids.length === 0 ? [] : approvalRepo().findBy({ id: In(ids) })
    },
})

export const approvalPayload = {
    parse(approval: VbApproval): ApprovalPayload {
        return ApprovalPayload.parse(approval.payload)
    },
}

async function visibleTo({ projectId, userId, log }: Viewer & { log: FastifyBaseLogger }): Promise<VisibleWhere[]> {
    const own = { projectId, userId }
    const role = await projectMemberService(log).getRole({ projectId, userId })
    const mayAnswerForFlows = role?.permissions.includes(Permission.WRITE_AGENT) ?? false
    return mayAnswerForFlows ? [own, { projectId, userId: IsNull() }] : [own]
}

async function toViews(approvals: VbApproval[]): Promise<ApprovalView[]> {
    const runIds = approvals.flatMap((approval) => isNil(approval.agentRunId) ? [] : [approval.agentRunId])
    const runs = runIds.length === 0 ? [] : await agentRunRepo().find({ select: ['id', 'agentId'], where: { id: In(runIds) } })
    const agentIdByRun = new Map(runs.map((run) => [run.id, run.agentId]))
    return approvals.map((approval) => ({
        id: approval.id,
        created: approval.created,
        source: approval.source,
        conversationId: approval.conversationId,
        agentRunId: approval.agentRunId,
        agentName: approval.agentName,
        title: approval.title,
        pieceName: approval.pieceName,
        connectionName: approval.connectionName,
        classification: approval.classification,
        details: approval.details,
        status: isPastDue(approval) ? 'expired' : approval.status,
        decidedAt: approval.decidedAt,
        expiresAt: approval.expiresAt,
        agentId: agentIdByRun.get(approval.agentRunId ?? '') ?? null,
        error: approval.status === 'failed' ? errorTextOf(approval.result) : null,
    }))
}

function isPastDue(approval: VbApproval): boolean {
    return approval.status === 'pending' && dayjs(approval.expiresAt).isBefore(dayjs())
}

function errorTextOf(result: unknown): string {
    if (typeof result === 'object' && result !== null && 'error' in result) {
        return typeof result.error === 'string' ? result.error : JSON.stringify(result.error)
    }
    return 'action_failed'
}

async function loadInOrder({ ids, projectId }: { ids: string[], projectId: string }): Promise<VbApproval[]> {
    return ids.length === 0 ? [] : approvalRepo().find({ where: { id: In(ids), projectId }, order: { created: 'ASC' } })
}

const EXPIRES_AFTER_HOURS = 24
const LIST_LIMIT = 100
const TAKE_TURN_RESULTS_SQL = `
    UPDATE "vb_approval" SET "followedUp" = true, "updated" = now()
    WHERE "turnId" = $1 AND "projectId" = $2 AND "followedUp" = false AND "status" NOT IN ('pending', 'running')
    AND NOT EXISTS (SELECT 1 FROM "vb_approval" "open" WHERE "open"."turnId" = $1 AND "open"."projectId" = $2 AND "open"."status" IN ('pending', 'running'))
    RETURNING "id"
`
const DECIDED: VbApproval['status'][] = ['running', 'done', 'failed', 'declined', 'expired']

type Viewer = {
    projectId: string
    userId: string
}

type VisibleWhere = {
    projectId: string
    userId: string | ReturnType<typeof IsNull>
}

export type RequestApprovalParams = {
    projectId: string
    userId: string | null
    source: ApprovalSource
    conversationId?: string | null
    turnId?: string | null
    agentRunId?: string | null
    agentName?: string | null
    toolCallId?: string | null
    slackThreadId?: string | null
    title: string
    pieceName?: string | null
    connectionName?: string | null
    classification?: string | null
    details: ApprovalDetail[]
    payload: ApprovalPayload
}
