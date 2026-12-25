import { formulaEvaluator } from '@activepieces/core-formula'
import { connectionTemplate, extractMustacheTokens, isNil } from '@activepieces/core-utils'
import { ActionBase, ActionClassification, isReadOnlyClassification, PiecePropertyMap } from '@activepieces/pieces-framework'
import { AgentToolRule } from '../agents/agent-types'
import { ApprovalDetail, ApprovalSource } from './approval-types'

export const approvalRules = {
    decide({ enabled, action, rule, source, usesPrivateLogin }: DecideParams): ApprovalDecision {
        if (rule === 'off') {
            return 'off'
        }
        if (!enabled) {
            return 'run'
        }
        const isRawCall = action.name === RAW_CALL_ACTION
        if (!isRawCall && isReadOnlyClassification(action.classification)) {
            return rule === 'ask' ? 'ask' : 'run'
        }
        if (source === 'flow' && isNil(rule)) {
            return 'run'
        }
        if (isRawCall || action.classification === 'DESTRUCTIVE' || usesPrivateLogin) {
            return 'ask'
        }
        return rule === 'auto' ? 'run' : 'ask'
    },
    hasTemplate(value: unknown): boolean {
        if (typeof value === 'string') {
            return formulaEvaluator.containsWrapper(value) || extractMustacheTokens(value).length > 0
        }
        if (Array.isArray(value)) {
            return value.some((item) => approvalRules.hasTemplate(item))
        }
        if (typeof value === 'object' && value !== null) {
            return Object.values(value).some((item) => approvalRules.hasTemplate(item))
        }
        return false
    },
    hidesLogin(input: Record<string, unknown>): boolean {
        const { [AUTH_INPUT]: auth, ...rest } = input
        const authIsPlain = isNil(auth) || auth === '' || connectionTemplate.isTemplate(auth)
        return !authIsPlain || mentionsLogin(rest)
    },
    details({ input, props }: { input: Record<string, unknown>, props: PiecePropertyMap }): ApprovalDetail[] {
        return Object.entries(input)
            .filter(([name, value]) => name !== AUTH_INPUT && !isEmpty(value))
            .map(([name, value]) => ({
                label: props[name]?.displayName ?? name,
                value: detailText(value),
            }))
    },
}

function detailText(value: unknown): string {
    if (typeof value === 'boolean') {
        return value ? 'Yes' : 'No'
    }
    return typeof value === 'string' ? value : JSON.stringify(value, null, 2)
}

function mentionsLogin(value: unknown): boolean {
    if (typeof value === 'string') {
        return approvalRules.hasTemplate(value) && value.includes('connections')
    }
    if (Array.isArray(value)) {
        return value.some(mentionsLogin)
    }
    return typeof value === 'object' && value !== null && Object.values(value).some(mentionsLogin)
}

function isEmpty(value: unknown): boolean {
    if (isNil(value) || value === '') {
        return true
    }
    if (Array.isArray(value)) {
        return value.length === 0
    }
    return typeof value === 'object' && value !== null && Object.keys(value).length === 0
}

const RAW_CALL_ACTION = 'custom_api_call'
const AUTH_INPUT = 'auth'

export type ApprovalDecision = 'run' | 'ask' | 'off'

type DecideParams = {
    enabled: boolean
    action: Pick<ActionBase, 'name'> & { classification?: ActionClassification }
    rule: AgentToolRule | undefined
    source: ApprovalSource
    usesPrivateLogin: boolean
}
