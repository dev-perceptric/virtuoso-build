import { isNil, tryCatch } from '@activepieces/core-utils'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { vbAppLoginService } from '../../app-logins/app-login.service'
import { LibraryPlace, ServiceTokens } from '../connections/connection-types'
import { ServiceAccess, ServiceAnswer, serviceAnswers, serviceCalls, serviceHttp, ServiceProblem } from '../connections/service-calls'
import { LIBRARY_LIMITS } from '../library-settings'

export const confluenceTokens = {
    async ask({ clientId, body, log }: { clientId: string, body: Record<string, string>, log: FastifyBaseLogger }): Promise<ServiceTokens | null> {
        const { data: secret } = await tryCatch(() => vbAppLoginService(log).secretFor({ tokenUrl: TOKEN_URL, clientId }))
        if (isNil(secret)) {
            throw new ServiceProblem({ kind: 'confluence', reason: 'not_set_up' })
        }
        const { data: answer, error } = await tryCatch(() => serviceHttp.send({ method: 'POST', url: TOKEN_URL, headers: HEADERS, body: { ...body, client_id: clientId, client_secret: secret } }))
        if (isNil(answer)) {
            log.warn({ error }, '[confluenceTokens] Atlassian could not be reached for a sign-in')
            throw new ServiceProblem({ kind: 'confluence', reason: 'unreachable' })
        }
        const { data: given } = TokenAnswer.safeParse(answer.body)
        if (answer.status < 300 && !isNil(given)) {
            return { accessToken: given.access_token, refreshToken: given.refresh_token ?? null }
        }
        const refusal = TokenRefusal.safeParse(answer.body).data?.error
        log.warn({ atlassian: { status: answer.status, code: refusal } }, '[confluenceTokens] Atlassian refused a sign-in')
        if (refusal === 'invalid_grant') {
            return null
        }
        throw new ServiceProblem({ kind: 'confluence', reason: refusal === 'invalid_client' || refusal === 'access_denied' ? 'not_set_up' : 'unreachable' })
    },
}

export const confluenceApi = ({ access, isPatient }: { access: ServiceAccess, isPatient: boolean }) => {
    const calls = serviceCalls({ kind: 'confluence', access, headers: HEADERS, pauseMs: () => LIBRARY_LIMITS.confluencePauseMs, isPatient })

    async function* list<T>({ siteId, path, query, schema }: { siteId: string, path: string, query: Record<string, string>, schema: z.ZodType<T> }): AsyncGenerator<T[]> {
        let next: Record<string, string> | null = query
        while (!isNil(next)) {
            const answer: ServiceAnswer = await calls.call({ method: 'GET', url: at({ siteId, path }), query: next })
            const data = serviceAnswers.understood({ kind: 'confluence', schema: List, answer })
            yield data.results.map((item) => serviceAnswers.understood({ kind: 'confluence', schema, answer: { ...answer, body: item } }))
            const cursor = isNil(data._links?.next) ? null : new URL(data._links.next, API).searchParams.get('cursor')
            next = isNil(cursor) ? null : { ...query, cursor }
        }
    }

    return {
        async sites(): Promise<ConfluenceSite[]> {
            const answer = await calls.call({ method: 'GET', url: `${API}/oauth/token/accessible-resources` })
            const sites = serviceAnswers.understood({ kind: 'confluence', schema: z.array(ConfluenceSite), answer })
            const known = new Map(sites.filter((site) => site.scopes.some((scope) => scope.includes('confluence'))).map((site) => [site.id, site]))
            return [...known.values()]
        },
        async spaces({ site, limit }: { site: ConfluenceSite, limit: number }): Promise<LibraryPlace[]> {
            const places: LibraryPlace[] = []
            for await (const spaces of list({ siteId: site.id, path: 'spaces', query: { status: 'current', sort: 'name', limit: PAGE_SIZE }, schema: Space })) {
                places.push(...spaces.filter((space) => space.type !== 'personal').map((space) => ({
                    id: `${site.id}:${space.id}`,
                    title: (space.name ?? space.key).slice(0, 300),
                    groupId: site.id,
                    groupName: site.name,
                    url: `${site.url}/wiki/spaces/${encodeURIComponent(space.key)}`,
                    isPrivate: false,
                })))
                if (places.length >= limit) {
                    break
                }
            }
            return places
        },
        async hasSpace({ siteId, spaceId }: ItemAt & { spaceId: string }): Promise<boolean> {
            const space = await calls.read({ method: 'GET', url: at({ siteId, path: `spaces/${encodeURIComponent(spaceId)}` }), schema: Space })
            return !isNil(space) && (isNil(space.status) || space.status === 'current')
        },
        pages({ siteId, spaceId, newestFirst }: ItemAt & { spaceId: string, newestFirst: boolean }): AsyncGenerator<ConfluencePage[]> {
            return list({
                siteId,
                path: `spaces/${encodeURIComponent(spaceId)}/pages`,
                query: { status: 'current', sort: newestFirst ? '-modified-date' : 'id', limit: newestFirst ? FEW : PAGE_SIZE },
                schema: ConfluencePage,
            })
        },
        async page({ siteId, id, withText }: ItemAt & { id: string, withText: boolean }): Promise<ConfluencePage | null> {
            const page = await calls.read({ method: 'GET', url: at({ siteId, path: `pages/${encodeURIComponent(id)}` }), ...(withText ? { query: { 'body-format': 'storage' } } : {}), schema: ConfluencePage })
            return page?.status === 'current' ? page : null
        },
        async folder({ siteId, id }: ItemAt & { id: string }): Promise<Above | null> {
            return calls.read({ method: 'GET', url: at({ siteId, path: `folders/${encodeURIComponent(id)}` }), schema: Above })
        },
        async isOpen({ siteId, id, type }: ItemAt & { id: string, type: 'page' | 'folder' }): Promise<boolean> {
            const answer = await calls.read({ method: 'GET', url: at({ siteId, path: `${type}s/${encodeURIComponent(id)}/restriction-state` }), schema: RestrictionState })
            return answer?.state === 'OPEN' || answer?.state === 'EDIT_RESTRICTED'
        },
    }
}

function at({ siteId, path }: { siteId: string, path: string }): string {
    return `${API}/ex/confluence/${encodeURIComponent(siteId)}/wiki/api/v2/${path}`
}

export const ATLASSIAN_HOST = 'auth.atlassian.com'
export const CONFLUENCE_SCOPES = ['read:space:confluence', 'read:page:confluence', 'read:folder:confluence', 'read:content.restriction:confluence', 'offline_access']
const API = 'https://api.atlassian.com'
const TOKEN_URL = `https://${ATLASSIAN_HOST}/oauth/token`
const HEADERS = { Accept: 'application/json' }
const PAGE_SIZE = '250'
const FEW = '25'
const TokenAnswer = z.object({ access_token: z.string().min(1), refresh_token: z.string().nullish() })
const TokenRefusal = z.object({ error: z.string() })
const ConfluenceSite = z.object({ id: z.string().min(1), name: z.string(), url: z.string().regex(/^https:\/\/[\w.-]+$/), scopes: z.array(z.string()) })
export type ConfluenceSite = z.infer<typeof ConfluenceSite>
const Space = z.object({ id: z.string(), key: z.string(), name: z.string().nullish(), type: z.string().nullish(), status: z.string().nullish() })
const Above = z.object({ parentId: z.string().nullish(), parentType: z.string().nullish() })
export type Above = z.infer<typeof Above>
const ConfluencePage = Above.extend({
    id: z.string(),
    status: z.string(),
    title: z.string(),
    spaceId: z.string(),
    version: z.object({ number: z.number(), createdAt: z.string() }),
    body: z.object({ storage: z.object({ value: z.string() }).optional() }).nullish(),
})
export type ConfluencePage = z.infer<typeof ConfluencePage>
const RestrictionState = z.object({ state: z.string() })
const List = z.object({ results: z.array(z.unknown()), _links: z.object({ next: z.string().nullish() }).nullish() })

type ItemAt = { siteId: string }

export type ConfluenceApi = ReturnType<typeof confluenceApi>
