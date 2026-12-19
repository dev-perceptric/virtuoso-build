import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const SHARED_GROUP = 'vb-automations-shared'
const APP_SERVICE = 'vb-automations-app'
const WORKER_SERVICE = 'vb-automations-worker'
const WORKER_INSTANCES = 2
const SECRET_KEYS = ['AP_ENCRYPTION_KEY', 'AP_JWT_SECRET', 'AP_SENTRY_DSN', 'AP_VB_INTERNAL_TOKEN', 'AP_VB_PLATFORM_ID']

const blueprint = parseBlueprint()
const sharedEnv = envMap(blueprint.envVarGroups.find((group) => group.name === SHARED_GROUP)?.envVars ?? [])

describe('render blueprint', () => {
    test('shared settings keep the guard on and phone-home off', () => {
        expect(sharedEnv.get('AP_NETWORK_MODE')?.value).toBe('STRICT')
        expect(sharedEnv.get('AP_TELEMETRY_ENABLED')?.value).toBe('false')
        expect(sharedEnv.get('AP_PIECES_SYNC_MODE')?.value).toBe('NONE')
        expect(sharedEnv.get('AP_CLOUD_AUTH_ENABLED')?.value).toBe('false')
        expect(sharedEnv.get('AP_EXECUTION_MODE')?.value).toBe('SANDBOX_CODE_ONLY')
        expect(sharedEnv.get('AP_EDITION')?.value).toBe('ce')
    })

    test('secrets are never written in the file', () => {
        const entries = SECRET_KEYS.map((key) => sharedEnv.get(key) ?? findServiceEnv({ serviceName: APP_SERVICE, key }))
        expect(entries.every((entry) => entry !== undefined && entry.value === undefined)).toBe(true)
    })

    test('app and worker share one group and run in split mode', () => {
        const app = findService(APP_SERVICE)
        const worker = findService(WORKER_SERVICE)
        expect(app.type).toBe('web')
        expect(worker.type).toBe('worker')
        expect(worker.numInstances).toBe(WORKER_INSTANCES)
        expect(findServiceEnv({ serviceName: APP_SERVICE, key: 'AP_CONTAINER_TYPE' })?.value).toBe('APP')
        expect(findServiceEnv({ serviceName: WORKER_SERVICE, key: 'AP_CONTAINER_TYPE' })?.value).toBe('WORKER')
        expect(findServiceEnv({ serviceName: WORKER_SERVICE, key: 'AP_WORKER_CONCURRENCY' })?.value).toBe('2')
        expect([app, worker].every((service) => service.envVars.some((entry) => entry.fromGroup === SHARED_GROUP))).toBe(true)
    })

    test('the worker reaches the app through the public url', () => {
        expect(sharedEnv.get('AP_FRONTEND_URL')?.value).toBe(`https://${findService(APP_SERVICE).domains?.[0]}`)
    })
})

function parseBlueprint(): Blueprint {
    const text = readFileSync(join(import.meta.dir, '..', '..', 'render.yaml'), 'utf8')
    const parsed: unknown = Bun.YAML.parse(text)
    if (!isBlueprint(parsed)) {
        throw new Error('render.yaml is missing services or envVarGroups')
    }
    return parsed
}

function isBlueprint(value: unknown): value is Blueprint {
    return typeof value === 'object' && value !== null && 'services' in value && Array.isArray(value.services) && 'envVarGroups' in value && Array.isArray(value.envVarGroups)
}

function envMap(entries: EnvEntry[]): Map<string, EnvEntry> {
    return new Map(entries.filter((entry) => entry.key !== undefined).map((entry) => [entry.key ?? '', entry]))
}

function findService(name: string): Service {
    const service = blueprint.services.find((candidate) => candidate.name === name)
    if (service === undefined) {
        throw new Error(`render.yaml has no ${name} service`)
    }
    return service
}

function findServiceEnv({ serviceName, key }: { serviceName: string, key: string }): EnvEntry | undefined {
    return findService(serviceName).envVars.find((entry) => entry.key === key)
}

type EnvEntry = { key?: string, value?: string, fromGroup?: string }
type Service = { name: string, type: string, numInstances?: number, domains?: string[], envVars: EnvEntry[] }
type Blueprint = { services: Service[], envVarGroups: { name: string, envVars: EnvEntry[] }[] }
