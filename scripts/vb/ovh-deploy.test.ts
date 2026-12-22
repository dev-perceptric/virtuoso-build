import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const DEPLOY_DIR = join(import.meta.dir, '..', '..', 'deploy', 'ovh')
const settings = readSettings()
const compose = readCompose()

describe('ovh deploy', () => {
    test('settings keep the guard on and telemetry off', () => {
        expect(settings.get('AP_NETWORK_MODE')).toBe('STRICT')
        expect(settings.get('AP_TELEMETRY_ENABLED')).toBe('false')
        expect(settings.get('AP_PIECES_SYNC_MODE')).toBe('OFFICIAL_AUTO')
        expect(settings.get('AP_CLOUD_AUTH_ENABLED')).toBe('true')
        expect(settings.get('AP_EXECUTION_MODE')).toBe('SANDBOX_CODE_ONLY')
        expect(settings.get('AP_EDITION')).toBe('ce')
        expect(settings.get('AP_WORKER_CONCURRENCY')).toBe('2')
    })

    test('company spaces and Better Auth reach the app and stay off until set', () => {
        expect(compose.services.app.environment.AP_VB_COMPANY_SPACES).toBe('${AP_VB_COMPANY_SPACES:-false}')
        expect(compose.services.app.environment.AP_VB_BETTER_AUTH).toBe('${AP_VB_BETTER_AUTH:-false}')
    })

    test('no secret is written in the settings file', () => {
        expect(SECRET_KEYS.filter((key) => settings.has(key))).toEqual([])
    })

    test('app and workers run in split mode', () => {
        expect(compose.services.app.environment.AP_CONTAINER_TYPE).toBe('APP')
        expect(compose.services.worker.environment.AP_CONTAINER_TYPE).toBe('WORKER')
        expect(compose.services.worker.deploy?.replicas).toBe(WORKER_REPLICAS)
    })

    test('nothing publishes a host port on the shared server', () => {
        expect(Object.values(compose.services).filter((service) => service.ports !== undefined)).toEqual([])
    })

    test('traefik serves the public url that the workers call', () => {
        const rule = compose.services.app.labels?.['traefik.http.routers.vb-automations.rule']
        expect(rule).toBe(`Host(\`${new URL(settings.get('AP_FRONTEND_URL') ?? '').host}\`)`)
    })
})

function readSettings(): Map<string, string> {
    const lines = readFileSync(join(DEPLOY_DIR, 'settings.env'), 'utf8').split('\n').map((line) => line.trim())
    const entries = lines.filter((line) => line.length > 0 && !line.startsWith('#')).map((line): [string, string] => {
        const separator = line.indexOf('=')
        return [line.slice(0, separator), line.slice(separator + 1)]
    })
    return new Map(entries)
}

function readCompose(): Compose {
    const parsed: unknown = Bun.YAML.parse(readFileSync(join(DEPLOY_DIR, 'docker-compose.yaml'), 'utf8'))
    if (!isCompose(parsed)) {
        throw new Error('docker-compose.yaml is missing the app or worker service')
    }
    return parsed
}

function isCompose(value: unknown): value is Compose {
    if (typeof value !== 'object' || value === null || !('services' in value)) {
        return false
    }
    const services: unknown = value.services
    return typeof services === 'object' && services !== null && 'app' in services && 'worker' in services
}

type Service = { environment: Record<string, string>, ports?: string[], labels?: Record<string, string>, deploy?: { replicas?: number } }
type Compose = { services: Record<string, Service> & { app: Service, worker: Service } }

const SECRET_KEYS = ['AP_ENCRYPTION_KEY', 'AP_JWT_SECRET', 'POSTGRES_PASSWORD', 'REDIS_PASSWORD', 'AP_VB_INTERNAL_TOKEN', 'AP_SENTRY_DSN', 'AP_GOOGLE_CLIENT_SECRET']
const WORKER_REPLICAS = 2
