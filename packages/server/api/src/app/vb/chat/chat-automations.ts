import { ActivepiecesError, ErrorCode, isNil, omit, tryCatch } from '@activepieces/core-utils'
import { FlowActionType, FlowStatus, flowStructureUtil, FlowTriggerType, PopulatedFlow, Step } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { flowService } from '../../flows/flow/flow.service'
import { flowRunService } from '../../flows/flow-run/flow-run-service'
import { flowVersionValidationUtil } from '../../flows/flow-version/flow-version-validator-util'
import { mcpServerService } from '../../mcp/mcp-service'
import { apUpdateStepTool } from '../../mcp/tools/ap-update-step'
import { apUpdateTriggerTool } from '../../mcp/tools/ap-update-trigger'
import { buildFlowReview, FlowProblem } from '../../mcp/tools/build-flow-review'
import { pieceMetadataService } from '../../pieces/metadata/piece-metadata-service'
import { vbActingUser } from '../access/acting-user'
import { vbConnectionAccess } from '../access/connection-access'
import { vbPlanRules } from '../billing/plans/plan-rules'
import { ChatAutomation, ChatAutomationStep } from './chat-types'

export const vbChatAutomations = (log: FastifyBaseLogger) => ({
    async view({ flowId, projectId, platformId }: AutomationParams): Promise<ChatAutomation> {
        const flow = await flowService(log).getOnePopulatedOrThrow({ id: flowId, projectId })
        const steps = flowStructureUtil.getAllSteps(flow.version.trigger)
        const problems = await problemsOf({ flow, platformId, log })
        const setupTexts = await buildFlowReview.stepSetupTexts({ trigger: flow.version.trigger, problems, platformId, log })
        const shown = await Promise.all(steps.map((step) => stepView({ step, problems, setupText: setupTexts.get(step.name), projectId, platformId, log })))
        const missingApps = shown.flatMap(({ needs, pieceName, appName }) => needs === 'connection' && !isNil(pieceName) ? [{ pieceName, appName: appName ?? pieceName }] : [])
        return {
            id: flow.id,
            versionId: flow.version.id,
            name: flow.version.displayName,
            isOn: flow.status === FlowStatus.ENABLED,
            hasChanges: flow.publishedVersionId !== flow.version.id,
            isReady: steps.every((step) => step.valid),
            testBy: testByOf(flow.version.trigger),
            steps: shown,
            missingApps: missingApps.filter((app, index) => missingApps.findIndex(({ pieceName }) => pieceName === app.pieceName) === index),
        }
    },
    async connect({ flowId, projectId, platformId, userId, pieceName, externalId }: ConnectParams): Promise<ChatAutomation> {
        await vbPlanRules.assertCanWrite({ platformId })
        return vbActingUser.run({
            userId,
            fn: async () => {
                const connection = await vbConnectionAccess.describe({ externalId, projectId, platformId })
                if (connection.isMissing || connection.isPrivate) {
                    throw refused('needs_team_connection')
                }
                const flow = await flowService(log).getOnePopulatedOrThrow({ id: flowId, projectId })
                const problems = await problemsOf({ flow, platformId, log })
                const waiting = flowStructureUtil.getAllSteps(flow.version.trigger).filter((step) => pieceOf(step) === pieceName && needsConnection({ step, problems }))
                const server = { ...await mcpServerService(log).getByProjectId(projectId), projectId }
                for (const step of waiting) {
                    await setConnection({ step, flowId, externalId, context: { mcp: server, userId }, log })
                }
                return this.view({ flowId, projectId, platformId })
            },
        })
    },
    async test({ flowId, projectId, platformId, userId }: AutomationParams & { userId: string }): Promise<{ runId: string }> {
        await vbPlanRules.assertCanWrite({ platformId })
        const flow = await flowService(log).getOnePopulatedOrThrow({ id: flowId, projectId })
        if (flowStructureUtil.getAllSteps(flow.version.trigger).some((step) => !step.valid)) {
            throw refused('automation_not_ready')
        }
        const run = await flowRunService(log).test({ projectId, flowVersionId: flow.version.id, triggeredBy: userId })
        return { runId: run.id }
    },
})

async function problemsOf({ flow, platformId, log }: { flow: PopulatedFlow, platformId: string, log: FastifyBaseLogger }): Promise<FlowProblem[]> {
    const { trigger } = flow.version
    const invalidReasons = new Map(await Promise.all(flowStructureUtil.getAllSteps(trigger).filter((step) => !step.valid).map(async (step): Promise<[string, string[]]> => {
        const { data: reasons } = await tryCatch(() => flowVersionValidationUtil(log).invalidPieceInputs({ platformId, step }))
        return [step.name, reasons ?? []]
    })))
    return buildFlowReview.findProblems({ trigger, invalidReasons, labelProblems: [], platformId, log })
}

async function stepView({ step, problems, setupText, projectId, platformId, log }: { step: Step, problems: FlowProblem[], setupText: string | undefined, projectId: string, platformId: string, log: FastifyBaseLogger }): Promise<ChatAutomationStep> {
    const pieceName = pieceOf(step)
    const { data: piece } = isNil(pieceName) ? { data: undefined } : await tryCatch(() => pieceMetadataService(log).get({ name: pieceName, version: versionOf(step), projectId, platformId }))
    const isTrigger = step.type === FlowTriggerType.PIECE
    const triggerName = isTrigger ? step.settings.triggerName : undefined
    const hasPlainLabel = !isNil(triggerName) && step.displayName === triggerName
    const needs = needsConnection({ step, problems }) ? 'connection' : step.valid ? null : 'setup'
    return {
        name: step.name,
        label: hasPlainLabel ? piece?.triggers[triggerName]?.displayName ?? step.displayName : step.displayName,
        appName: piece?.displayName ?? null,
        pieceName,
        needs,
        problem: needs === null ? null : setupText ?? null,
    }
}

async function setConnection({ step, flowId, externalId, context, log }: SetConnectionParams): Promise<void> {
    if (step.type === FlowTriggerType.PIECE) {
        const { pieceName, triggerName, input } = step.settings
        await apUpdateTriggerTool(context, log).execute({ flowId, pieceName, triggerName, displayName: step.displayName, input: omit(input, ['auth']), auth: externalId })
        return
    }
    if (step.type === FlowActionType.PIECE) {
        await apUpdateStepTool(context, log).execute({ flowId, stepName: step.name, input: omit(step.settings.input, ['auth']), auth: externalId })
    }
}

function needsConnection({ step, problems }: { step: Step, problems: FlowProblem[] }): boolean {
    return problems.some((problem) => problem.step === step.name && problem.kind === 'missing_connection')
}

function pieceOf(step: Step): string | null {
    return step.type === FlowActionType.PIECE || step.type === FlowTriggerType.PIECE ? step.settings.pieceName : null
}

function versionOf(step: Step): string | undefined {
    return step.type === FlowActionType.PIECE || step.type === FlowTriggerType.PIECE ? step.settings.pieceVersion : undefined
}

function testByOf(trigger: Step): ChatAutomation['testBy'] {
    if (trigger.type !== FlowTriggerType.PIECE) {
        return 'editor'
    }
    const { pieceName, triggerName, sampleData } = trigger.settings
    if (pieceName === FORMS_PIECE && triggerName === FORM_TRIGGER) {
        return 'form'
    }
    return NEEDS_NO_EVENT.includes(pieceName) || !isNil(sampleData?.sampleDataFileId) ? 'run' : 'editor'
}

function refused(message: string): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message } })
}

const FORMS_PIECE = '@activepieces/piece-forms'
const FORM_TRIGGER = 'form_submission'
const NEEDS_NO_EVENT = ['@activepieces/piece-schedule', '@activepieces/piece-manual-trigger']

type AutomationParams = {
    flowId: string
    projectId: string
    platformId: string
}

type ConnectParams = AutomationParams & {
    userId: string
    pieceName: string
    externalId: string
}

type SetConnectionParams = {
    step: Step
    flowId: string
    externalId: string
    context: Parameters<typeof apUpdateStepTool>[0]
    log: FastifyBaseLogger
}
