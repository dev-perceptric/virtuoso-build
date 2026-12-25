import { AiProviderCredentials, isNil } from '@activepieces/core-utils'
import { system } from '../../helper/system/system'
import { AppSystemProp } from '../../helper/system/system-props'
import { vbSharedKey } from '../ai/shared-key'
import { vbSwitches } from '../switches'
import { LibraryKind } from './library-types'

export const vbLibrarySettings = {
    enabledFor(platformId: string): boolean {
        return vbSwitches.isOnFor({ prop: AppSystemProp.VB_LIBRARY, platformId })
    },
    notionEnabledFor(platformId: string): boolean {
        return vbLibrarySettings.kindEnabledFor({ kind: 'notion', platformId })
    },
    kindEnabledFor({ kind, platformId }: { kind: LibraryKind, platformId: string }): boolean {
        const prop = KIND_SWITCHES[kind]
        return vbLibrarySettings.enabledFor(platformId) && (isNil(prop) || vbSwitches.isOnFor({ prop, platformId }))
    },
    isPaused({ kind, platformId }: { kind: LibraryKind, platformId: string }): boolean {
        return !isNil(KIND_SWITCHES[kind]) && !vbLibrarySettings.kindEnabledFor({ kind, platformId })
    },
    isOn(): boolean {
        return vbSwitches.isOn(AppSystemProp.VB_LIBRARY)
    },
    hasOwnIndexer(): boolean {
        return valueOf(AppSystemProp.VB_LIBRARY_INDEXER) === 'separate'
    },
    embedding(): EmbeddingSettings | null {
        const modelId = valueOf(AppSystemProp.VB_EMBED_MODEL) ?? DEFAULT_MODEL
        const ownKey = valueOf(AppSystemProp.VB_EMBED_API_KEY)
        const baseUrl = valueOf(AppSystemProp.VB_EMBED_BASE_URL)
        if (!isNil(ownKey) && !isNil(baseUrl)) {
            return settingsOf({ credentials: { provider: 'custom', auth: { apiKey: vbSharedKey.asHeader(ownKey) }, config: { baseUrl, apiKeyHeader: 'Authorization', models: [] } }, modelId })
        }
        const sharedKey = valueOf(AppSystemProp.VB_AI_PROVIDER) === 'openai' ? valueOf(AppSystemProp.VB_AI_API_KEY) : null
        const apiKey = ownKey ?? sharedKey
        return isNil(apiKey) ? null : settingsOf({ credentials: { provider: 'openai', auth: { apiKey }, config: {} }, modelId })
    },
}

function settingsOf({ credentials, modelId }: { credentials: unknown, modelId: string }): EmbeddingSettings | null {
    const parsed = AiProviderCredentials.safeParse(credentials)
    return parsed.success ? { credentials: parsed.data, modelId } : null
}

function valueOf(prop: AppSystemProp): string | null {
    const value = system.get(prop)?.trim()
    return isNil(value) || value.length === 0 ? null : value
}

const DEFAULT_MODEL = 'text-embedding-3-small'
const KIND_SWITCHES: Partial<Record<LibraryKind, AppSystemProp>> = {
    notion: AppSystemProp.VB_NOTION,
    github: AppSystemProp.VB_GITHUB,
    confluence: AppSystemProp.VB_CONFLUENCE,
}

export const LIBRARY_LIMITS = {
    pagesPerWebsite: 200,
    pagesPerNotion: 1000,
    pagesPerGithub: 2000,
    pagesPerConfluence: 1000,
    pagesToChooseFrom: 1000,
    notionPauseMs: 330,
    githubPauseMs: 100,
    confluencePauseMs: 100,
    filesPerSource: 50,
    fileBytes: 20 * 1024 * 1024,
    sourcesPerProject: 50,
    piecesPerCompany: 50_000,
    textPerDocument: 2_000_000,
}

export type EmbeddingSettings = {
    credentials: AiProviderCredentials
    modelId: string
}
