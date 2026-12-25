import { createHash, createHmac, generateKeyPairSync } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { ServiceAnswer, ServiceRequest } from '../../src/app/vb/library/connections/service-calls'

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } })

export function fakeGithub() {
    const repositories = new Map<number, Repository>()
    const suspended = new Set<number>()
    const people = new Map<string, number[]>()
    const tokens = new Map<string, number[]>()
    const calls: string[] = []
    const planned: ServiceAnswer[] = []
    const state = { next: 1, broken: null as number | null, clock: Date.parse('2026-01-01T00:00:00Z') }

    const fresh = (): string => new Date(state.clock += 60_000).toISOString()
    const visibleTo = (request: ServiceRequest): Repository[] => (tokens.get((request.headers?.Authorization ?? '').replace('Bearer ', '')) ?? []).flatMap((id) => repositories.get(id) ?? [])
    const view = (one: Repository) => ({ id: one.id, full_name: `${one.owner}/${one.name}`, html_url: `https://github.com/${one.owner}/${one.name}`, private: one.isPrivate, default_branch: 'main' })

    function paged(request: ServiceRequest, items: unknown[], wrap: (items: unknown[]) => unknown = (all) => all): ServiceAnswer {
        const url = new URL(request.url)
        const page = Number(url.searchParams.get('page') ?? 1)
        const size = Number(url.searchParams.get('per_page') ?? request.query?.per_page ?? 30)
        const rest = items.length > page * size
        return {
            status: 200,
            body: wrap(items.slice((page - 1) * size, page * size)),
            headers: rest ? { link: `<${url.origin}${url.pathname}?per_page=${size}&page=${page + 1}>; rel="next"` } : {},
        }
    }

    function fromApp(request: ServiceRequest, installationId: number): ServiceAnswer {
        try {
            jwt.verify((request.headers?.Authorization ?? '').replace('Bearer ', ''), publicKey, { algorithms: ['RS256'], issuer: '4711' })
        }
        catch {
            return answer(401, { message: 'A JSON web token could not be decoded' })
        }
        if (suspended.has(installationId)) {
            return answer(403, { message: 'This installation has been suspended' })
        }
        const all = [...repositories.values()].filter((one) => one.installationId === installationId && one.isInstalled).map((one) => one.id)
        const wanted = request.body?.repository_ids
        if (Array.isArray(wanted) && !wanted.every((id) => all.includes(id))) {
            return answer(all.length === 0 ? 404 : 422, { message: 'There is at least one repository that does not exist or is not accessible' })
        }
        const token = `ghs_${state.next++}`
        tokens.set(token, Array.isArray(wanted) ? wanted : all)
        return answer(201, { token })
    }

    function inRepository(request: ServiceRequest, one: Repository, rest: string): ServiceAnswer {
        const tree = /^git\/trees\//.exec(rest)
        if (tree) {
            const entries = [...one.files].map(([path, text]) => ({ path, type: 'blob', sha: sha(text), size: text.length }))
            return entries.length === 0 ? answer(409, { message: 'Git Repository is empty.' }) : answer(200, { truncated: false, tree: entries })
        }
        const blob = /^git\/blobs\/(\w+)$/.exec(rest)
        if (blob) {
            const text = [...one.files.values()].find((candidate) => sha(candidate) === blob[1])
            return text === undefined ? answer(404, {}) : answer(200, { content: Buffer.from(text).toString('base64'), encoding: 'base64' })
        }
        if (rest === 'issues') {
            return paged(request, [...one.issues.values()].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).map(({ said, ...issue }) => ({ ...issue, comments: said.length })))
        }
        const comments = /^issues\/(\d+)\/comments$/.exec(rest)
        const issue = one.issues.get(Number(comments?.[1] ?? /^issues\/(\d+)$/.exec(rest)?.[1]))
        if (issue === undefined) {
            return answer(410, { message: 'This issue was deleted' })
        }
        const { said, ...about } = issue
        return comments ? paged(request, said) : answer(200, { ...about, comments: said.length })
    }

    function reply(request: ServiceRequest): ServiceAnswer {
        const url = new URL(request.url)
        if (url.pathname === '/login/oauth/access_token') {
            const seen = people.get(String(request.body?.code))
            if (request.body?.client_secret !== 'our-github-secret') {
                return answer(200, { error: 'incorrect_client_credentials' })
            }
            if (seen === undefined) {
                return answer(200, { error: 'bad_verification_code' })
            }
            people.delete(String(request.body?.code))
            const token = `ghu_${state.next++}`
            tokens.set(token, seen)
            return answer(200, { access_token: token })
        }
        if (/^\/app-manifests\/good\/conversions$/.test(url.pathname)) {
            return answer(201, { id: 4711, slug: 'oak-knowledge', name: 'Oak Knowledge', client_id: 'our-github', client_secret: 'our-github-secret', webhook_secret: 'our-events-key', pem: privateKey })
        }
        const installation = /^\/app\/installations\/(\d+)\/access_tokens$/.exec(url.pathname)
        if (installation) {
            return fromApp(request, Number(installation[1]))
        }
        if (!tokens.has((request.headers?.Authorization ?? '').replace('Bearer ', ''))) {
            return answer(url.pathname.startsWith('/app-manifests') ? 404 : 401, { message: 'Bad credentials' })
        }
        const mine = visibleTo(request)
        if (url.pathname === '/user') {
            return answer(200, { login: 'ada' })
        }
        if (url.pathname === '/user/installations') {
            const ids = [...new Set(mine.filter((one) => one.isInstalled).map((one) => one.installationId))]
            return paged(request, ids.map((id) => ({ id, suspended_at: suspended.has(id) ? fresh() : null })), (installations) => ({ installations }))
        }
        const listed = /^\/user\/installations\/(\d+)\/repositories$/.exec(url.pathname)
        if (listed || url.pathname === '/installation/repositories') {
            const shown = mine.filter((one) => one.isInstalled && (!listed || one.installationId === Number(listed[1])))
            return paged(request, shown.map(view), (all) => ({ repositories: all }))
        }
        const at = /^\/repos\/([^/]+)\/([^/]+)\/(.+)$/.exec(url.pathname)
        const one = mine.find((candidate) => candidate.isInstalled && candidate.owner === at?.[1] && candidate.name === at?.[2])
        return one === undefined || !at ? answer(404, { message: 'Not Found' }) : inRepository(request, one, at[3])
    }

    return {
        calls,
        addRepository({ name, owner = 'acme', installationId = 1, isPrivate = false, files = {} }: { name: string, owner?: string, installationId?: number, isPrivate?: boolean, files?: Record<string, string> }): string {
            const id = 100 + state.next++
            repositories.set(id, { id, name, owner, installationId, isPrivate, isInstalled: true, files: new Map(Object.entries(files)), issues: new Map() })
            return String(id)
        },
        repository(id: string): Repository {
            const one = repositories.get(Number(id))
            if (one === undefined) {
                throw new Error('No such repository')
            }
            return one
        },
        addIssue({ repositoryId, title, body = '', isPull = false, by = 'ben', said = [] }: { repositoryId: string, title: string, body?: string, isPull?: boolean, by?: string, said?: string[] }): number {
            const one = this.repository(repositoryId)
            const number = one.issues.size + 1
            const at = fresh()
            one.issues.set(number, {
                number, title, body, state: 'open', html_url: `https://github.com/${one.owner}/${one.name}/${isPull ? 'pull' : 'issues'}/${number}`,
                created_at: at, updated_at: at, user: { login: by, type: by.endsWith('[bot]') ? 'Bot' : 'User' }, labels: [], ...(isPull ? { pull_request: { merged_at: null } } : {}),
                said: said.map((text) => ({ body: text, created_at: at, user: { login: 'ada', type: 'User' } })),
            })
            return number
        },
        editIssue({ repositoryId, number, ...changes }: { repositoryId: string, number: number, title?: string, body?: string }): void {
            const issues = this.repository(repositoryId).issues
            const issue = issues.get(number)
            if (issue !== undefined) {
                issues.set(number, { ...issue, ...changes, updated_at: fresh() })
            }
        },
        grant({ repositoryIds }: { repositoryIds: string[] }): string {
            const code = `code-${state.next++}`
            people.set(code, repositoryIds.map(Number))
            return code
        },
        suspend(installationId: number): void {
            suspended.add(installationId)
        },
        breakWith(status: number | null): void {
            state.broken = status
        },
        plan(...answers: ServiceAnswer[]): void {
            planned.push(...answers)
        },
        event({ repositoryId, ...rest }: { repositoryId: string } & Record<string, unknown>): string {
            const one = this.repository(repositoryId)
            return JSON.stringify({ repository: view(one), installation: { id: one.installationId }, ...rest })
        },
        sign({ body, key = 'our-events-key' }: { body: string, key?: string }): string {
            return `sha256=${createHmac('sha256', key).update(body).digest('hex')}`
        },
        async answer(request: ServiceRequest): Promise<ServiceAnswer> {
            const url = new URL(request.url)
            calls.push(`${request.method} ${url.pathname}`)
            return planned.shift() ?? (state.broken === null ? reply(request) : answer(state.broken, { message: 'Trouble' }))
        },
    }
}

function answer(status: number, body: unknown): ServiceAnswer {
    return { status, body, headers: {} }
}

function sha(text: string): string {
    return createHash('sha1').update(text).digest('hex')
}

type Issue = {
    number: number
    title: string
    body: string
    state: string
    html_url: string
    created_at: string
    updated_at: string
    user: { login: string, type: string }
    labels: { name: string }[]
    pull_request?: { merged_at: string | null }
    said: { body: string, created_at: string, user: { login: string, type: string } }[]
}

type Repository = {
    id: number
    name: string
    owner: string
    installationId: number
    isPrivate: boolean
    isInstalled: boolean
    files: Map<string, string>
    issues: Map<number, Issue>
}

export type FakeGithub = ReturnType<typeof fakeGithub>
