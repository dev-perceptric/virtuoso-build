import { isNil } from '@activepieces/core-utils'
import { FlowActionType, FlowStatus, flowStructureUtil, FlowTriggerType, FlowVersion } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { flowRepo } from '../../flows/flow/flow.repo'
import { AutomationEntitlements, vbEntitlements, vbLimitError } from './entitlements-client'
import { pieceTiers } from './piece-tiers'

export const vbLimits = (log: FastifyBaseLogger) => ({
    async assertCanEnable({ projectId, flowId, flowVersion }: AssertCanEnableParams): Promise<void> {
        const entitlements = await vbEntitlements(log).forProject(projectId)
        if (isNil(entitlements)) {
            return
        }
        await assertActiveFlowsLeft({ projectId, flowId, entitlements })
        assertScheduleAllowed({ flowVersion, entitlements })
        assertPiecesAllowed({ flowVersion, entitlements })
    },
})

export const scheduleGap = {
    minutesOf({ triggerName, input }: { triggerName: string, input: Record<string, unknown> }): number | null {
        const gapOf = SCHEDULE_GAPS[triggerName]
        return isNil(gapOf) ? null : gapOf(input)
    },
    cronMinGapMinutes,
}

async function assertActiveFlowsLeft({ projectId, flowId, entitlements }: { projectId: string, flowId: string, entitlements: AutomationEntitlements }): Promise<void> {
    const enabledFlows = await flowRepo().find({ select: ['id'], where: { projectId, status: FlowStatus.ENABLED } })
    const otherEnabled = enabledFlows.filter((flow) => flow.id !== flowId).length
    if (otherEnabled < entitlements.activeFlows) {
        return
    }
    throw vbLimitError({
        limitCode: 'automation_flow_limit',
        entitlements,
        limit: entitlements.activeFlows,
        usage: otherEnabled,
        message: `Your plan allows ${entitlements.activeFlows} active flows`,
    })
}

function assertScheduleAllowed({ flowVersion, entitlements }: { flowVersion: FlowVersion, entitlements: AutomationEntitlements }): void {
    const trigger = flowVersion.trigger
    if (trigger.type !== FlowTriggerType.PIECE || trigger.settings.pieceName !== SCHEDULE_PIECE) {
        return
    }
    const gap = scheduleGap.minutesOf({ triggerName: trigger.settings.triggerName ?? '', input: trigger.settings.input })
    if (isNil(gap) || gap >= entitlements.minScheduleMinutes) {
        return
    }
    throw vbLimitError({
        limitCode: 'automation_schedule_limit',
        entitlements,
        limit: entitlements.minScheduleMinutes,
        usage: gap,
        message: `Your plan runs schedules at most every ${entitlements.minScheduleMinutes} minutes`,
    })
}

function assertPiecesAllowed({ flowVersion, entitlements }: { flowVersion: FlowVersion, entitlements: AutomationEntitlements }): void {
    if (entitlements.pieceTier === 'paid') {
        return
    }
    const lockedPiece = piecesIn(flowVersion).find((pieceName) => pieceTiers.tierOf(pieceName) === 'paid')
    if (isNil(lockedPiece)) {
        return
    }
    throw vbLimitError({
        limitCode: 'automation_piece_locked',
        entitlements,
        message: `${lockedPiece} needs a paid plan`,
    })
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

function cronMinGapMinutes(expression: string): number | null {
    const fields = expression.trim().split(' ').filter((field) => field.length > 0)
    if (fields.length !== CRON_FIELD_COUNT) {
        return null
    }
    const minutes = expandCronField({ field: fields[0], max: MINUTES_PER_HOUR })
    const hours = expandCronField({ field: fields[1], max: HOURS_PER_DAY })
    if (isNil(minutes) || isNil(hours)) {
        return null
    }
    if (minutes.length > 1) {
        return smallestCircularGap({ values: minutes, size: MINUTES_PER_HOUR })
    }
    if (hours.length > 1) {
        return smallestCircularGap({ values: hours, size: HOURS_PER_DAY }) * MINUTES_PER_HOUR
    }
    return MINUTES_PER_DAY
}

function expandCronField({ field, max }: { field: string, max: number }): number[] | null {
    const values = field.split(',').map((part) => expandCronPart({ part, max }))
    if (values.some((value) => isNil(value))) {
        return null
    }
    const flat = values.flatMap((value) => value ?? [])
    return [...new Set(flat)].sort((a, b) => a - b)
}

function expandCronPart({ part, max }: { part: string, max: number }): number[] | null {
    const [range, stepText] = part.split('/')
    const step = isNil(stepText) ? 1 : toNumber(stepText)
    if (isNil(step) || step <= 0) {
        return null
    }
    const bounds = rangeBounds({ range, max, hasStep: !isNil(stepText) })
    if (isNil(bounds)) {
        return null
    }
    const count = Math.floor((bounds.end - bounds.start) / step) + 1
    return Array.from({ length: count }, (_, index) => bounds.start + index * step)
}

function rangeBounds({ range, max, hasStep }: { range: string, max: number, hasStep: boolean }): { start: number, end: number } | null {
    if (range === '*') {
        return { start: 0, end: max - 1 }
    }
    const [startText, endText] = range.split('-')
    const start = toNumber(startText)
    if (isNil(start)) {
        return null
    }
    if (isNil(endText)) {
        return { start, end: hasStep ? max - 1 : start }
    }
    const end = toNumber(endText)
    return isNil(end) ? null : { start, end }
}

function smallestCircularGap({ values, size }: { values: number[], size: number }): number {
    const gaps = values.map((value, index) => {
        const next = index === values.length - 1 ? values[0] + size : values[index + 1]
        return next - value
    })
    return Math.min(...gaps)
}

function toNumber(value: unknown): number | null {
    const parsed = typeof value === 'number' ? value : Number(value)
    return Number.isFinite(parsed) ? parsed : null
}

const SCHEDULE_PIECE = '@activepieces/piece-schedule'
const CRON_FIELD_COUNT = 5
const MINUTES_PER_HOUR = 60
const HOURS_PER_DAY = 24
const MINUTES_PER_DAY = 1440
const SCHEDULE_GAPS: Record<string, (input: Record<string, unknown>) => number | null> = {
    every_x_minutes: (input) => toNumber(input['minutes']),
    every_hour: () => MINUTES_PER_HOUR,
    every_day: () => MINUTES_PER_DAY,
    every_week: () => MINUTES_PER_DAY,
    every_month: () => MINUTES_PER_DAY,
    cron_expression: (input) => typeof input['cronExpression'] === 'string' ? cronMinGapMinutes(input['cronExpression']) : null,
}

type AssertCanEnableParams = {
    projectId: string
    flowId: string
    flowVersion: FlowVersion
}
