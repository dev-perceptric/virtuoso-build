import { AiProviderCredentials, isNil } from '@activepieces/core-utils'
import { system } from '../../helper/system/system'
import { AppSystemProp } from '../../helper/system/system-props'

export const vbSharedKey = {
    read({ tier }: { tier: string }): SharedModel | null {
        const provider = valueOf(AppSystemProp.VB_AI_PROVIDER)
        const apiKey = valueOf(AppSystemProp.VB_AI_API_KEY)
        const model = valueOf(AppSystemProp.VB_AI_MODEL)
        if (isNil(provider) || isNil(apiKey) || isNil(model)) {
            return null
        }
        const credentials = AiProviderCredentials.safeParse({ provider, auth: { apiKey: provider === 'custom' ? vbSharedKey.asHeader(apiKey) : apiKey }, config: configOf() })
        if (!credentials.success) {
            return null
        }
        const fast = tier === 'fast' ? valueOf(AppSystemProp.VB_AI_FAST_MODEL) : null
        return { credentials: credentials.data, modelId: fast ?? model }
    },
    asHeader(apiKey: string): string {
        return apiKey.includes(' ') ? apiKey : `Bearer ${apiKey}`
    },
}

function configOf(): Record<string, unknown> {
    const baseUrl = valueOf(AppSystemProp.VB_AI_BASE_URL)
    return isNil(baseUrl) ? {} : { baseUrl, apiKeyHeader: 'Authorization', models: [] }
}

function valueOf(prop: AppSystemProp): string | null {
    const value = system.get(prop)?.trim()
    return isNil(value) || value.length === 0 ? null : value
}

export type SharedModel = {
    credentials: AiProviderCredentials
    modelId: string
}
