import { ServiceAnswer, ServiceRequest } from '../../src/app/vb/library/connections/service-calls'

export function fakeConfluence() {
    const spaces = new Map<string, Space>()
    const items = new Map<string, Item>()
    const calls: string[] = []
    const planned: ServiceAnswer[] = []
    const codes = new Set<string>()
    const state = { next: 1, broken: null as number | null, access: '', refresh: '', hasSite: true, isLeavingOutRestrictions: false }

    const now = (): string => new Date().toISOString()

    function grantTokens(): ServiceAnswer {
        state.access = `access-${state.next++}`
        state.refresh = `refresh-${state.next++}`
        return answer(200, { access_token: state.access, refresh_token: state.refresh, expires_in: 3600 })
    }

    function pageView({ item, withText }: { item: Item, withText: boolean }) {
        const { id, status, title, spaceId, parentId, parentType, version, text } = item
        return { id, status, title, spaceId, parentId, parentType, version, body: withText ? { storage: { value: text } } : {} }
    }

    function listed({ request, all }: { request: ServiceRequest, all: unknown[] }): ServiceAnswer {
        const start = Number(request.query?.cursor ?? 0)
        const size = Number(request.query?.limit)
        const next = start + size < all.length ? `/wiki/api/v2/next?limit=${size}&cursor=${start + size}` : undefined
        return answer(200, { results: all.slice(start, start + size), _links: { next } })
    }

    function reply(request: ServiceRequest): ServiceAnswer {
        const url = new URL(request.url)
        if (url.pathname === '/oauth/token' && url.hostname === 'auth.atlassian.com') {
            if (request.body?.client_secret !== 'our-atlassian-secret') {
                return answer(401, { error: 'invalid_client' })
            }
            if (request.body?.grant_type === 'refresh_token') {
                return request.body.refresh_token === state.refresh ? grantTokens() : answer(403, { error: 'invalid_grant' })
            }
            return codes.delete(String(request.body?.code)) ? grantTokens() : answer(403, { error: 'invalid_grant' })
        }
        if (request.headers?.Authorization !== `Bearer ${state.access}`) {
            return answer(401, { message: 'Unauthorized' })
        }
        if (url.pathname === '/oauth/token/accessible-resources') {
            return answer(200, state.hasSite ? [{ id: SITE, name: 'Acme', url: 'https://acme.atlassian.net', scopes: ['read:page:confluence'] }] : [])
        }
        const path = url.pathname.replace(`/ex/confluence/${SITE}/wiki/api/v2/`, '')
        if (path === 'spaces') {
            return listed({ request, all: [...spaces.values()] })
        }
        const inSpace = /^spaces\/(\w+)(\/pages)?$/.exec(path)
        if (inSpace) {
            const space = spaces.get(inSpace[1])
            if (space === undefined) {
                return answer(404, {})
            }
            const pages = [...items.values()].filter((item) => item.type === 'page' && item.spaceId === space.id && item.status === 'current')
            const sorted = request.query?.sort === '-modified-date' ? pages.sort((a, b) => b.version.createdAt.localeCompare(a.version.createdAt)) : pages
            return inSpace[2] === undefined ? answer(200, space) : listed({ request, all: sorted.map((item) => pageView({ item, withText: false })) })
        }
        const one = /^(page|folder)s\/(\w+)(\/restriction-state)?$/.exec(path)
        const item = items.get(one?.[2] ?? '')
        if (item === undefined || item.type !== one?.[1]) {
            return answer(404, {})
        }
        if (one[3] !== undefined) {
            return state.isLeavingOutRestrictions ? answer(403, { message: 'Scope is missing' }) : answer(200, { state: item.restriction })
        }
        return answer(200, item.type === 'page' ? pageView({ item, withText: request.query?.['body-format'] === 'storage' }) : { id: item.id, parentId: item.parentId, parentType: item.parentType })
    }

    return {
        calls,
        addSpace({ name, type = 'global' }: { name: string, type?: string }): string {
            const id = String(state.next++)
            spaces.set(id, { id, key: `K${id}`, name, type, status: 'current' })
            return id
        },
        add({ spaceId, title, text = '', parentId, type = 'page', restriction = 'OPEN' }: { spaceId: string, title: string, text?: string, parentId?: string, type?: 'page' | 'folder', restriction?: string }): string {
            const id = String(state.next++)
            const parentType = parentId === undefined ? null : items.get(parentId)?.type ?? 'whiteboard'
            items.set(id, { id, type, title, text, spaceId, restriction, status: 'current', parentId: parentId ?? null, parentType, version: { number: 1, createdAt: now() } })
            return id
        },
        edit({ id, ...changes }: { id: string } & Partial<Omit<Item, 'version'>>): void {
            const item = items.get(id)
            if (item !== undefined) {
                const isNewText = changes.text !== undefined || changes.title !== undefined
                items.set(id, { ...item, ...changes, version: isNewText ? { number: item.version.number + 1, createdAt: now() } : item.version })
            }
        },
        removeSpace(id: string): void {
            spaces.delete(id)
        },
        removeSite(): void {
            state.hasSite = false
        },
        refuseRestrictions(): void {
            state.isLeavingOutRestrictions = true
        },
        grant(): string {
            const code = `code-${state.next++}`
            codes.add(code)
            return code
        },
        signOut({ keepRefresh = false }: { keepRefresh?: boolean } = {}): void {
            state.access = 'nobody has this'
            state.refresh = keepRefresh ? state.refresh : 'nobody has this either'
        },
        breakWith(status: number | null): void {
            state.broken = status
        },
        plan(...answers: ServiceAnswer[]): void {
            planned.push(...answers)
        },
        placeOf(spaceId: string): string {
            return `${SITE}:${spaceId}`
        },
        async answer(request: ServiceRequest): Promise<ServiceAnswer> {
            const { pathname } = new URL(request.url)
            const text = request.query?.['body-format'] === undefined ? '' : ' with text'
            calls.push(`${request.method} ${pathname.replace(`/ex/confluence/${SITE}/wiki/api/v2/`, '')}${text}`)
            return planned.shift() ?? (state.broken === null ? reply(request) : answer(state.broken, { message: 'Trouble' }))
        },
    }
}

function answer(status: number, body: unknown): ServiceAnswer {
    return { status, body, headers: {} }
}

const SITE = '11111111-2222-3333-4444-555555555555'

type Space = { id: string, key: string, name: string, type: string, status: string }

type Item = {
    id: string
    type: 'page' | 'folder'
    title: string
    text: string
    spaceId: string
    restriction: string
    status: string
    parentId: string | null
    parentType: string | null
    version: { number: number, createdAt: string }
}

export type FakeConfluence = ReturnType<typeof fakeConfluence>
