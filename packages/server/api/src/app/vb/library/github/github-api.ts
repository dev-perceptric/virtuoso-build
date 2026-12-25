import { isNil, tryCatch } from '@activepieces/core-utils'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { LibraryPlace, SignedIn } from '../connections/connection-types'
import { serviceAnswers, ServiceCalls, serviceCalls, serviceHttp, ServiceProblem } from '../connections/service-calls'
import { LIBRARY_LIMITS } from '../library-settings'
import { VbGithubApp } from './github-app.entity'
import { vbGithubApps } from './github-app.service'
import { GITHUB_API, GITHUB_HEADERS, GITHUB_READS, GITHUB_SITE } from './github-types'

export const githubApi = (log: FastifyBaseLogger) => ({
    async signIn({ code, redirectUri }: { code: string, redirectUri: string }): Promise<SignedIn | null> {
        const app = await vbGithubApps(log).active()
        if (isNil(app)) {
            throw new ServiceProblem({ kind: 'github', reason: 'not_set_up' })
        }
        const { clientSecret } = await vbGithubApps(log).secretsOf(app)
        const { data: answer } = await tryCatch(() => serviceHttp.send({
            method: 'POST',
            url: `${GITHUB_SITE}/login/oauth/access_token`,
            headers: { Accept: 'application/json', 'User-Agent': GITHUB_HEADERS['User-Agent'] },
            body: { client_id: app.clientId, client_secret: clientSecret, code, redirect_uri: redirectUri },
        }))
        if (isNil(answer) || answer.status >= 500) {
            throw new ServiceProblem({ kind: 'github', reason: 'unreachable' })
        }
        const { data: given } = UserToken.safeParse(answer.body)
        if (isNil(given)) {
            const refusal = TokenRefusal.safeParse(answer.body).data?.error
            log.warn({ github: { status: answer.status, code: refusal } }, '[githubApi#signIn] GitHub refused a sign-in')
            if (refusal === 'bad_verification_code') {
                return null
            }
            throw new ServiceProblem({ kind: 'github', reason: 'not_set_up' })
        }
        const person = await personCalls(given.access_token).read({ method: 'GET', url: `${GITHUB_API}/user`, schema: Person })
        return { clientId: app.clientId, accountName: person?.login ?? 'GitHub', tokens: { accessToken: given.access_token, refreshToken: null } }
    },
    async placesOf({ accessToken, limit }: { accessToken: string, limit: number }): Promise<{ places: LibraryPlace[], isCutOff: boolean }> {
        const calls = personCalls(accessToken)
        const places: LibraryPlace[] = []
        for await (const installations of pages({ calls, url: `${GITHUB_API}/user/installations`, schema: Installations })) {
            for (const installation of installations.installations.filter((one) => isNil(one.suspended_at))) {
                for await (const found of pages({ calls, url: `${GITHUB_API}/user/installations/${installation.id}/repositories`, schema: Repositories })) {
                    places.push(...found.repositories.map((repository) => placeOf({ repository, installationId: String(installation.id) })))
                    if (places.length >= limit) {
                        return { places: places.slice(0, limit), isCutOff: true }
                    }
                }
            }
        }
        return { places, isCutOff: false }
    },
    repositoryAt({ app, place, isPatient }: { app: VbGithubApp, place: LibraryPlace, isPatient: boolean }): RepositoryApi {
        const appCalls = serviceCalls({ kind: 'github', access: appAccess({ app, log }), headers: GITHUB_HEADERS, pauseMs: noPause, isPatient })
        const state: { token: string | null } = { token: null }
        const askForToken = async (body: Record<string, unknown>): Promise<TokenAnswer> => {
            const { data: answer, error } = await tryCatch(() => appCalls.call({ method: 'POST', url: `${GITHUB_API}/app/installations/${encodeURIComponent(place.groupId)}/access_tokens`, body }))
            if (error instanceof ServiceProblem && /suspended/i.test(error.detail)) {
                return { status: 'gone' }
            }
            if (isNil(answer)) {
                throw error
            }
            if (answer.status === 404 || answer.status === 410) {
                return { status: 'gone' }
            }
            if (answer.status === 422) {
                return { status: 'not_allowed' }
            }
            return { status: 'given', token: serviceAnswers.understood({ kind: 'github', schema: InstallationToken, answer }).token }
        }
        const tokenForThisOne = async (): Promise<string | null> => {
            const answer = await askForToken({ repository_ids: [Number(place.id)], permissions: GITHUB_READS })
            if (answer.status !== 'not_allowed') {
                return answer.status === 'given' ? answer.token : null
            }
            const wide = await askForToken({ permissions: { metadata: 'read' } })
            if (wide.status !== 'given') {
                return null
            }
            const { token } = wide
            const lookCalls = serviceCalls({ kind: 'github', access: fixedAccess(token), headers: GITHUB_HEADERS, pauseMs: noPause, isPatient })
            for await (const found of pages({ calls: lookCalls, url: `${GITHUB_API}/installation/repositories`, schema: Repositories })) {
                if (found.repositories.some((repository) => String(repository.id) === place.id)) {
                    throw new ServiceProblem({ kind: 'github', reason: 'refused' })
                }
            }
            return null
        }
        const calls = serviceCalls({
            kind: 'github',
            headers: GITHUB_HEADERS,
            pauseMs: () => LIBRARY_LIMITS.githubPauseMs,
            isPatient,
            access: {
                async token() {
                    state.token ??= await tokenForThisOne()
                    if (isNil(state.token)) {
                        throw new ServiceProblem({ kind: 'github', reason: 'no_access' })
                    }
                    return state.token
                },
                async renew() {
                    state.token = null
                },
            },
        })
        return repositoryCalls({ calls, place })
    },
})

function repositoryCalls({ calls, place }: { calls: ServiceCalls, place: LibraryPlace }) {
    const at = (path: string): string => `${GITHUB_API}/repos/${path}`
    return {
        async about(): Promise<GithubRepository | null> {
            const { data: found, error } = await tryCatch(() => calls.read({ method: 'GET', url: `${GITHUB_API}/installation/repositories`, schema: Repositories }))
            if (error instanceof ServiceProblem && error.reason === 'no_access') {
                return null
            }
            if (!isNil(error)) {
                throw error
            }
            return found?.repositories.find((repository) => String(repository.id) === place.id) ?? null
        },
        async files(repository: GithubRepository): Promise<GithubFile[]> {
            const root = at(`${repository.full_name}/git/trees/`)
            const read = async ({ name, prefix }: { name: string, prefix: string }): Promise<GithubFile[]> => {
                const all = await treeAt({ calls, url: `${root}${encodeURIComponent(name)}`, isDeep: true })
                if (!all.truncated) {
                    return all.tree.map((entry) => ({ ...entry, path: `${prefix}${entry.path}` }))
                }
                const own = await treeAt({ calls, url: `${root}${encodeURIComponent(name)}`, isDeep: false })
                const files: GithubFile[] = own.tree.filter((entry) => entry.type !== 'tree').map((entry) => ({ ...entry, path: `${prefix}${entry.path}` }))
                for (const folder of own.tree.filter((entry) => entry.type === 'tree')) {
                    files.push(...await read({ name: folder.sha, prefix: `${prefix}${folder.path}/` }))
                }
                return files
            }
            return read({ name: repository.default_branch, prefix: '' })
        },
        async textOf({ repository, sha }: { repository: GithubRepository, sha: string }): Promise<string | null> {
            const answer = await calls.call({ method: 'GET', url: at(`${repository.full_name}/git/blobs/${encodeURIComponent(sha)}`) })
            const blob = serviceAnswers.understood({ kind: 'github', schema: Blob, answer })
            const data = Buffer.from(blob.content, blob.encoding === 'base64' ? 'base64' : 'utf-8')
            return data.subarray(0, 8000).includes(0) ? null : data.toString('utf-8')
        },
        async *issues(repository: GithubRepository): AsyncGenerator<GithubIssue[]> {
            yield* pages({ calls, url: at(`${repository.full_name}/issues`), query: { state: 'all', sort: 'updated', direction: 'desc' }, schema: z.array(GithubIssue) })
        },
        async issue({ repository, number }: { repository: GithubRepository, number: number }): Promise<GithubIssue | null> {
            const answer = await calls.call({ method: 'GET', url: at(`${repository.full_name}/issues/${number}`) })
            if (answer.status === 404 || answer.status === 410) {
                return null
            }
            const movedTo = answer.status === 301 ? Moved.safeParse(answer.body).data?.url ?? '' : null
            if (!isNil(movedTo) && movedTo.length > 0 && !movedTo.includes(`/repositories/${place.id}/`)) {
                return null
            }
            return serviceAnswers.understood({ kind: 'github', schema: GithubIssue, answer })
        },
        async comments({ repository, number }: { repository: GithubRepository, number: number }): Promise<GithubComment[]> {
            const comments: GithubComment[] = []
            for await (const page of pages({ calls, url: at(`${repository.full_name}/issues/${number}/comments`), schema: z.array(GithubComment) })) {
                comments.push(...page)
                if (comments.length >= MAX_COMMENTS) {
                    break
                }
            }
            return comments
        },
    }
}

async function treeAt({ calls, url, isDeep }: { calls: ServiceCalls, url: string, isDeep: boolean }): Promise<Tree> {
    const answer = await calls.call({ method: 'GET', url, ...(isDeep ? { query: { recursive: '1' } } : {}) })
    if (answer.status === 409 || (answer.status === 404 && isDeep)) {
        return { truncated: false, tree: [] }
    }
    return serviceAnswers.understood({ kind: 'github', schema: Tree, answer })
}

async function* pages<T>({ calls, url, query = {}, schema }: { calls: ServiceCalls, url: string, query?: Record<string, string>, schema: z.ZodType<T> }): AsyncGenerator<T> {
    let next: { url: string, query?: Record<string, string> } | null = { url, query: { ...query, per_page: String(PAGE_SIZE) } }
    while (!isNil(next)) {
        const answer: Awaited<ReturnType<ServiceCalls['call']>> = await calls.call({ method: 'GET', ...next })
        yield serviceAnswers.understood({ kind: 'github', schema, answer })
        const address = NEXT_LINK.exec(answer.headers['link'] ?? '')?.[1]
        next = isNil(address) || !address.startsWith(`${GITHUB_API}/`) ? null : { url: address }
    }
}

function placeOf({ repository, installationId }: { repository: GithubRepository, installationId: string }): LibraryPlace {
    return {
        id: String(repository.id),
        title: repository.full_name.slice(0, 300),
        groupId: installationId,
        groupName: repository.full_name.split('/')[0],
        url: repository.html_url,
        isPrivate: repository.private,
    }
}

function personCalls(accessToken: string): ServiceCalls {
    return serviceCalls({ kind: 'github', access: fixedAccess(accessToken), headers: GITHUB_HEADERS, pauseMs: noPause, isPatient: false })
}

function fixedAccess(token: string) {
    return {
        async token() {
            return token
        },
        async renew(): Promise<void> {
            throw new ServiceProblem({ kind: 'github', reason: 'sign_in' })
        },
    }
}

function appAccess({ app, log }: { app: VbGithubApp, log: FastifyBaseLogger }) {
    return {
        async token() {
            return vbGithubApps(log).passFor(app)
        },
        async renew(): Promise<void> {
            log.error({ githubApp: { id: app.id } }, '[githubApi] GitHub does not accept the key of our GitHub App')
            throw new ServiceProblem({ kind: 'github', reason: 'not_set_up' })
        },
    }
}

function noPause(): number {
    return 0
}

const PAGE_SIZE = 100
const MAX_COMMENTS = 300
const NEXT_LINK = /<([^>]+)>;\s*rel="next"/
const UserToken = z.object({ access_token: z.string().min(1) })
const TokenRefusal = z.object({ error: z.string() })
const InstallationToken = z.object({ token: z.string().min(1) })
const Person = z.object({ login: z.string() })
const Installations = z.object({ installations: z.array(z.object({ id: z.number(), suspended_at: z.string().nullish() })) })
const GithubRepository = z.object({
    id: z.number(),
    full_name: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
    html_url: z.string(),
    private: z.boolean(),
    default_branch: z.string(),
})
export type GithubRepository = z.infer<typeof GithubRepository>
const Repositories = z.object({ repositories: z.array(GithubRepository) })
const GithubFile = z.object({ path: z.string(), type: z.string(), sha: z.string(), size: z.number().optional() })
export type GithubFile = z.infer<typeof GithubFile>
const Tree = z.object({ truncated: z.boolean(), tree: z.array(GithubFile) })
type Tree = z.infer<typeof Tree>
const Blob = z.object({ content: z.string(), encoding: z.string() })
const Moved = z.object({ url: z.string() })
const Writer = z.object({ login: z.string(), type: z.string().optional() }).nullish()
const GithubIssue = z.object({
    number: z.number().int(),
    title: z.string(),
    body: z.string().nullish(),
    state: z.string(),
    html_url: z.string(),
    created_at: z.string(),
    updated_at: z.string(),
    comments: z.number(),
    user: Writer,
    labels: z.array(z.union([z.string(), z.object({ name: z.string().nullish() })])).default([]),
    pull_request: z.object({ merged_at: z.string().nullish() }).nullish(),
})
export type GithubIssue = z.infer<typeof GithubIssue>
const GithubComment = z.object({ body: z.string().nullish(), created_at: z.string(), user: Writer })
export type GithubComment = z.infer<typeof GithubComment>

type TokenAnswer = { status: 'given', token: string } | { status: 'gone' } | { status: 'not_allowed' }

export type RepositoryApi = ReturnType<typeof repositoryCalls>
