import { isNil } from '@activepieces/core-utils'
import { system } from '../../helper/system/system'
import { AppSystemProp } from '../../helper/system/system-props'

export const vbAiLimits = {
    enabledFor(platformId: string): boolean {
        const value = system.get(AppSystemProp.VB_AI_LIMITS)
        if (isNil(value)) {
            return false
        }
        const entries = value.split(',').map((entry) => entry.trim())
        return entries.includes('true') || entries.includes(platformId)
    },
    defaultCeilingUsd(): number {
        const value = Number(system.get(AppSystemProp.VB_AI_MONTHLY_CAP_USD) || DEFAULT_CEILING_USD)
        return Number.isFinite(value) && value >= 0 ? value : DEFAULT_CEILING_USD
    },
}

export class AiLimitReachedError extends Error {
    constructor() {
        super(AI_LIMIT_REACHED)
        this.name = 'AiLimitReachedError'
    }
}

export const AI_LIMIT_REACHED = 'ai_limit_reached'
const DEFAULT_CEILING_USD = 5
