import { execFileSync } from 'child_process'
import { readFileSync, writeFileSync } from 'fs'
import path from 'path'
import { importJWK, JWK, SignJWT } from 'jose'

const BASE_URL = withoutTrailingSlash(process.env.VB_LOAD_BASE_URL ?? 'http://localhost:3000')
const KEY_FILE = process.env.VB_LOAD_KEY_FILE ?? path.resolve(process.cwd(), 'dev', 'vb-keys', 'ed25519.json')
const KID = process.env.VB_LOAD_KID ?? 'vb-dev-1'
const WORKSPACES = Number(process.env.VB_LOAD_WORKSPACES ?? '50')
const CONCURRENCY = Number(process.env.VB_LOAD_CONCURRENCY ?? '5')
const MINUTES = Number(process.env.VB_LOAD_MINUTES ?? '10')
const WORKER_PID = process.env.VB_LOAD_WORKER_PID
const WEBHOOK_PIECE_VERSION = process.env.VB_LOAD_WEBHOOK_VERSION ?? '0.3.1'
const REPORT_FILE = process.env.VB_LOAD_REPORT ?? path.resolve(process.cwd(), 'vb-load-report.json')
const OWNER_PERMISSIONS = ['automations:read', 'automations:write', 'automations:publish', 'workspace:admin']
const MS_PER_MINUTE = 60_000
const MS_PER_SECOND = 1_000
const KB_PER_MB = 1_024
const MEMORY_SAMPLE_MS = 5_000
const DRAIN_TIMEOUT_MINUTES = 5
const DRAIN_TIMEOUT_MS = DRAIN_TIMEOUT_MINUTES * MS_PER_MINUTE
const JSON_INDENT = 2
const TOKEN_EXTRA_MINUTES = 30
const WORKSPACE_NUMBER_WIDTH = 2
const RATE_DECIMALS = 2
const DRAIN_POLL_MS = 5_000
const RUNS_PAGE_LIMIT = 100
const P50 = 0.5
const P95 = 0.95
const FINISHED_STATUSES = new Set(['SUCCEEDED', 'FAILED', 'TIMEOUT', 'INTERNAL_ERROR', 'QUOTA_EXCEEDED', 'MEMORY_LIMIT_EXCEEDED', 'CANCELED'])

async function main(): Promise<void> {
    const sign = await tokenSigner()
    log(`Setting up ${WORKSPACES} workspaces on ${BASE_URL}`)
    const workspaces = await Promise.all(Array.from({ length: WORKSPACES }, (_, index) => setUpWorkspace({ index, sign })))
    const memory = startMemorySampler()
    const endAt = Date.now() + MINUTES * MS_PER_MINUTE
    log(`Firing webhooks: ${WORKSPACES} workspaces x ${CONCURRENCY} at a time for ${MINUTES} min`)
    const sent = await Promise.all(workspaces.flatMap((workspace) => Array.from({ length: CONCURRENCY }, () => fireUntil({ workspace, endAt }))))
    const totalSent = sent.reduce((sum, count) => sum + count.sent, 0)
    const sendErrors = sent.reduce((sum, count) => sum + count.errors, 0)
    log(`Sent ${totalSent} webhooks (${sendErrors} errors). Waiting for runs to finish`)
    const runs = await drain({ workspaces, expected: totalSent })
    const memorySamples = memory.stop()
    const report = buildReport({ runs, totalSent, sendErrors, memorySamples })
    writeFileSync(REPORT_FILE, JSON.stringify(report, null, JSON_INDENT))
    log(JSON.stringify(report, null, JSON_INDENT))
}

async function tokenSigner(): Promise<(workspaceId: string) => Promise<string>> {
    const stored: { privateJwk: JWK } = JSON.parse(readFileSync(KEY_FILE, 'utf8'))
    const privateKey = await importJWK(stored.privateJwk, 'EdDSA')
    return (workspaceId) => new SignJWT({ wid: workspaceId, wname: `Load ${workspaceId}`, email: `${workspaceId}@load.vb.test`, name: null, role: 'owner', per: OWNER_PERMISSIONS })
        .setProtectedHeader({ alg: 'EdDSA', kid: KID })
        .setSubject(`usr_${workspaceId}`)
        .setIssuer('vb-web')
        .setAudience('vb-automations')
        .setIssuedAt()
        .setExpirationTime(`${MINUTES + TOKEN_EXTRA_MINUTES}m`)
        .sign(privateKey)
}

async function setUpWorkspace({ index, sign }: { index: number, sign: (workspaceId: string) => Promise<string> }): Promise<Workspace> {
    const workspaceId = `ws_load_${String(index + 1).padStart(WORKSPACE_NUMBER_WIDTH, '0')}`
    const token = await sign(workspaceId)
    const projects = await api<{ data: { id: string }[] }>({ token, method: 'GET', url: '/api/v1/projects' })
    const projectId = projects.data[0].id
    const flow = await api<{ id: string }>({ token, method: 'POST', url: '/api/v1/flows', body: { displayName: 'Load test webhook', projectId } })
    await api({ token, method: 'POST', url: `/api/v1/flows/${flow.id}`, body: {
        type: 'UPDATE_TRIGGER',
        request: {
            name: 'trigger',
            type: 'PIECE_TRIGGER',
            valid: true,
            displayName: 'Catch webhook',
            settings: { pieceName: '@activepieces/piece-webhook', pieceVersion: WEBHOOK_PIECE_VERSION, triggerName: 'catch_webhook', input: { authType: 'none' }, propertySettings: {} },
        },
    } })
    await api({ token, method: 'POST', url: `/api/v1/flows/${flow.id}`, body: { type: 'LOCK_AND_PUBLISH', request: {} } })
    await api({ token, method: 'POST', url: `/api/v1/flows/${flow.id}`, body: { type: 'CHANGE_STATUS', request: { status: 'ENABLED' } } })
    return { workspaceId, token, projectId, flowId: flow.id }
}

async function fireUntil({ workspace, endAt }: { workspace: Workspace, endAt: number }): Promise<{ sent: number, errors: number }> {
    const fire = async (counts: { sent: number, errors: number }): Promise<{ sent: number, errors: number }> => {
        if (Date.now() >= endAt) {
            return counts
        }
        const res = await fetch(`${BASE_URL}/api/v1/webhooks/${workspace.flowId}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sentAt: Date.now() }),
        }).catch(() => null)
        const ok = res !== null && res.ok
        return fire({ sent: counts.sent + (ok ? 1 : 0), errors: counts.errors + (ok ? 0 : 1) })
    }
    return fire({ sent: 0, errors: 0 })
}

async function drain({ workspaces, expected }: { workspaces: Workspace[], expected: number }): Promise<FlowRun[]> {
    const deadline = Date.now() + DRAIN_TIMEOUT_MS
    const poll = async (): Promise<FlowRun[]> => {
        const runs = (await Promise.all(workspaces.map((workspace) => listRuns(workspace)))).flat()
        const finished = runs.filter((run) => FINISHED_STATUSES.has(run.status)).length
        log(`Runs: ${runs.length} of ${expected} created, ${finished} finished`)
        if ((runs.length >= expected && finished === runs.length) || Date.now() >= deadline) {
            return runs
        }
        await new Promise((resolve) => setTimeout(resolve, DRAIN_POLL_MS))
        return poll()
    }
    return poll()
}

async function listRuns(workspace: Workspace): Promise<FlowRun[]> {
    const page = async (cursor: string | null): Promise<FlowRun[]> => {
        const query = new URLSearchParams({ projectId: workspace.projectId, limit: String(RUNS_PAGE_LIMIT), ...(cursor === null ? {} : { cursor }) })
        const res = await api<{ data: FlowRun[], next: string | null }>({ token: workspace.token, method: 'GET', url: `/api/v1/flow-runs?${query.toString()}` })
        return res.next === null ? res.data : [...res.data, ...await page(res.next)]
    }
    return page(null)
}

function startMemorySampler(): { stop: () => number[] } {
    if (WORKER_PID === undefined) {
        return { stop: () => [] }
    }
    const samples: number[] = []
    const timer = setInterval(() => {
        const rssKb = Number(execFileSync('ps', ['-o', 'rss=', '--ppid', WORKER_PID, '-p', WORKER_PID]).toString().trim().split('\n').reduce((sum, line) => sum + Number(line.trim()), 0))
        samples.push(Math.round(rssKb / KB_PER_MB))
    }, MEMORY_SAMPLE_MS)
    return {
        stop: () => {
            clearInterval(timer)
            return samples
        },
    }
}

function buildReport({ runs, totalSent, sendErrors, memorySamples }: { runs: FlowRun[], totalSent: number, sendErrors: number, memorySamples: number[] }): LoadReport {
    const delays = runs
        .filter((run) => run.startTime !== null && run.startTime !== undefined)
        .map((run) => Date.parse(run.startTime ?? '') - Date.parse(run.created))
        .sort((a, b) => a - b)
    const statuses = runs.reduce<Record<string, number>>((acc, run) => ({ ...acc, [run.status]: (acc[run.status] ?? 0) + 1 }), {})
    return {
        baseUrl: BASE_URL,
        workspaces: WORKSPACES,
        concurrency: CONCURRENCY,
        minutes: MINUTES,
        webhooksSent: totalSent,
        webhookErrors: sendErrors,
        runsCreated: runs.length,
        runsPerSecond: Number((runs.length / (MINUTES * MS_PER_MINUTE / MS_PER_SECOND)).toFixed(RATE_DECIMALS)),
        statuses,
        startDelayMs: { p50: percentile({ sorted: delays, p: P50 }), p95: percentile({ sorted: delays, p: P95 }), max: delays.at(-1) ?? null },
        workerMemoryMb: memorySamples.length === 0 ? null : { peak: Math.max(...memorySamples), last: memorySamples.at(-1) ?? null },
    }
}

function percentile({ sorted, p }: { sorted: number[], p: number }): number | null {
    if (sorted.length === 0) {
        return null
    }
    return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]
}

async function api<T = unknown>({ token, method, url, body }: { token: string, method: 'GET' | 'POST', url: string, body?: unknown }): Promise<T> {
    const res = await fetch(`${BASE_URL}${url}`, {
        method,
        headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    if (!res.ok) {
        throw new Error(`${method} ${url} answered ${res.status}: ${await res.text()}`)
    }
    return res.json()
}

function withoutTrailingSlash(url: string): string {
    return url.endsWith('/') ? withoutTrailingSlash(url.slice(0, -1)) : url
}

function log(message: string): void {
    process.stdout.write(`[vb-load] ${message}\n`)
}

main().catch((error: unknown) => {
    log(error instanceof Error ? error.message : String(error))
    process.exit(1)
})

type Workspace = {
    workspaceId: string
    token: string
    projectId: string
    flowId: string
}

type FlowRun = {
    id: string
    status: string
    created: string
    startTime?: string | null
    finishTime?: string | null
}

type LoadReport = {
    baseUrl: string
    workspaces: number
    concurrency: number
    minutes: number
    webhooksSent: number
    webhookErrors: number
    runsCreated: number
    runsPerSecond: number
    statuses: Record<string, number>
    startDelayMs: { p50: number | null, p95: number | null, max: number | null }
    workerMemoryMb: { peak: number, last: number | null } | null
}
