import { createHmac, randomUUID } from 'node:crypto'

export function fakeNotion(): FakeNotion {
    const items = new Map<string, Item>()
    const codes = new Map<string, Grant>()
    const tokens = new Map<string, string>()
    const refreshTokens = new Map<string, string>()
    const shared = new Map<string, Set<string>>()
    const planned: Answer[] = []
    const calls: string[] = []
    const state: State = { minutes: 0, brokenWith: null, isSearchBehind: false, tokenNumber: 0, beforeAnswer: async () => undefined }

    const tokenAnswer = (botId: string): Answer => {
        const number = ++state.tokenNumber
        tokens.set(`access-${number}`, botId)
        refreshTokens.set(`refresh-${number}`, botId)
        return ok({ access_token: `access-${number}`, refresh_token: `refresh-${number}`, bot_id: botId, workspace_id: WORKSPACE, workspace_name: 'Acme' })
    }
    const isVisible = ({ item, botId }: { item: Item, botId: string }): boolean => {
        for (let current: Item | undefined = item; current !== undefined; current = items.get(current.parentId ?? '')) {
            if (shared.get(botId)?.has(current.id) === true) {
                return true
            }
        }
        return false
    }
    const isTrashed = (item: Item): boolean => {
        const parent = items.get(item.parentId ?? '')
        return item.trashed || (parent !== undefined && isTrashed(parent))
    }
    const view = (item: Item): Record<string, unknown> => {
        const parent = items.get(item.parentId ?? '')
        const about = { id: item.id, url: `https://www.notion.so/${slug(item)}`, last_edited_time: item.editedAt, in_trash: isTrashed(item), is_archived: false }
        const place = parent === undefined ? { type: 'workspace', workspace: true } : parent.type === 'page' ? { type: 'page_id', page_id: parent.id } : { type: 'data_source_id', data_source_id: parent.id, database_id: parent.databaseId }
        return item.type === 'page'
            ? { ...about, object: 'page', parent: item.blockId === undefined ? place : { type: 'block_id', block_id: item.blockId }, properties: { Name: { id: 'title', type: 'title', title: text(item.title) }, ...item.properties } }
            : { ...about, object: 'data_source', parent: { type: 'database_id', database_id: item.databaseId }, database_parent: place, title: text(item.title), description: [], properties: { Name: {}, Price: {} } }
    }
    const childTags = (item: Item): string => [...items.values()]
        .filter((child) => child.parentId === item.id && !isTrashed(child) && !child.unlisted)
        .map((child) => child.type === 'page' ? `<page url="https://www.notion.so/${slug(child)}">${child.title}</page>` : `<database url="https://www.notion.so/${child.databaseId.replace(/-/g, '')}">${child.title}</database>`)
        .join('\n')

    const notion: FakeNotion = {
        calls,
        async answer({ method, path, headers, body }) {
            const call = `${method} ${path}`
            await state.beforeAnswer(call)
            calls.push(call)
            if (state.brokenWith !== null) {
                return { status: state.brokenWith, body: { code: 'trouble' }, retryAfter: null }
            }
            const next = path === 'oauth/token' ? undefined : planned.shift()
            if (next !== undefined) {
                return next
            }
            if (path === 'oauth/token') {
                if (headers.Authorization !== `Basic ${Buffer.from('our-notion:our-secret').toString('base64')}`) {
                    return { status: 401, body: { error: 'invalid_client' }, retryAfter: null }
                }
                const grant = codes.get(String(body?.code))
                if (grant !== undefined) {
                    codes.delete(String(body?.code))
                    const pages = shared.get(grant.botId) ?? new Set()
                    grant.pageIds.forEach((id) => pages.add(id))
                    shared.set(grant.botId, pages)
                    return tokenAnswer(grant.botId)
                }
                const botId = refreshTokens.get(String(body?.refresh_token))
                refreshTokens.delete(String(body?.refresh_token))
                return botId === undefined ? { status: 400, body: { error: 'invalid_grant' }, retryAfter: null } : tokenAnswer(botId)
            }
            const botId = tokens.get(headers.Authorization?.replace('Bearer ', '') ?? '')
            if (botId === undefined) {
                return { status: 401, body: { code: 'unauthorized' }, retryAfter: null }
            }
            const seen = [...items.values()].filter((item) => isVisible({ item, botId }))
            const [kind, id, action] = path.split('/')
            const item = seen.find((candidate) => kind === 'databases' ? candidate.databaseId === id : candidate.id === id)
            if (path === 'search') {
                return page({ results: seen.filter((candidate) => state.isSearchBehind || !isTrashed(candidate)).map((candidate) => ({ ...view(candidate), in_trash: false })), cursor: body?.start_cursor })
            }
            if (kind === 'blocks') {
                const inside = seen.find((candidate) => candidate.blockId === id)
                return inside?.parentId === undefined ? MISSING : ok({ object: 'block', id, parent: { type: 'page_id', page_id: inside.parentId } })
            }
            if (item === undefined) {
                return MISSING
            }
            if (kind === 'databases') {
                const { parent: _parent, database_parent: parent, ...about } = view(item)
                return ok({ ...about, object: 'database', parent, data_sources: [{ id: item.id, name: item.title }] })
            }
            if (action === 'markdown') {
                return ok({ object: 'page_markdown', id, markdown: [item.markdown, childTags(item)].filter((part) => part.length > 0).join('\n'), truncated: false, unknown_block_ids: [] })
            }
            if (action === 'query') {
                return page({ results: seen.filter((row) => row.parentId === id && !isTrashed(row)).map(view), cursor: body?.start_cursor })
            }
            return ok(view(item))
        },
        add({ title, parentId = undefined, markdown = '', type = 'page', blockId = undefined, unlisted = false, properties = {} }) {
            const id = randomUUID()
            items.set(id, { id, databaseId: randomUUID(), title, parentId, markdown, type, blockId, unlisted, properties, trashed: false, editedAt: editTime(state.minutes) })
            return id
        },
        edit(id, change) {
            const item = items.get(id)
            if (item !== undefined) {
                items.set(id, { ...item, ...change, editedAt: editTime(++state.minutes) })
            }
        },
        grant({ botId = 'bot-ada', pageIds }) {
            const code = randomUUID()
            codes.set(code, { botId, pageIds })
            return code
        },
        unshare({ botId = 'bot-ada', pageId }) {
            shared.get(botId)?.delete(pageId)
        },
        signOut({ keepRefresh = false } = {}) {
            tokens.clear()
            if (!keepRefresh) {
                refreshTokens.clear()
            }
        },
        plan(...answers) {
            planned.push(...answers)
        },
        breakWith(status) {
            state.brokenWith = status
        },
        letSearchFallBehind() {
            state.isSearchBehind = true
        },
        beforeAnswer(wait) {
            state.beforeAnswer = wait
        },
        event({ type, id, parentId }) {
            const item = items.get(id)
            const parent = items.get(parentId ?? item?.parentId ?? '')
            return JSON.stringify({
                id: randomUUID(),
                type,
                workspace_id: WORKSPACE,
                timestamp: new Date().toISOString(),
                entity: { id, type: item?.type ?? 'page' },
                data: { parent: parent === undefined ? { id: WORKSPACE, type: 'space' } : { id: parent.id, type: 'page' } },
            })
        },
        sign({ body, token }) {
            return `sha256=${createHmac('sha256', token).update(body).digest('hex')}`
        },
    }
    return notion
}

function page({ results, cursor }: { results: unknown[], cursor: unknown }): Answer {
    const start = Number(cursor ?? 0)
    const end = start + PAGE
    return ok({ object: 'list', results: results.slice(start, end), has_more: results.length > end, next_cursor: results.length > end ? String(end) : null })
}

function ok(body: unknown): Answer {
    return { status: 200, body, retryAfter: null }
}

function text(value: string): { plain_text: string }[] {
    return [{ plain_text: value }]
}

function slug(item: Item): string {
    return `${item.title.replace(/[^a-z0-9]+/gi, '-')}-${item.id.replace(/-/g, '')}`
}

function editTime(minutes: number): string {
    return new Date(Date.UTC(2026, 0, 1, 0, minutes)).toISOString()
}

const PAGE = 100
const WORKSPACE = 'workspace-acme'
const MISSING: Answer = { status: 404, body: { code: 'object_not_found' }, retryAfter: null }

type State = { minutes: number, tokenNumber: number, brokenWith: number | null, isSearchBehind: boolean, beforeAnswer: (call: string) => Promise<void> }
type Answer = { status: number, body: unknown, retryAfter: number | null }
type Grant = { botId: string, pageIds: string[] }
type Item = {
    id: string
    databaseId: string
    title: string
    parentId: string | undefined
    markdown: string
    type: 'page' | 'data_source'
    blockId: string | undefined
    unlisted: boolean
    properties: Record<string, unknown>
    trashed: boolean
    editedAt: string
}
type NewItem = Pick<Item, 'title'> & Partial<Pick<Item, 'parentId' | 'markdown' | 'type' | 'blockId' | 'unlisted' | 'properties'>>

export type FakeNotion = {
    calls: string[]
    answer: (request: { method: string, path: string, headers: Record<string, string>, body?: Record<string, unknown> }) => Promise<Answer>
    add: (item: NewItem) => string
    edit: (id: string, change: Partial<Pick<Item, 'title' | 'markdown' | 'trashed' | 'parentId'>>) => void
    grant: (grant: { botId?: string, pageIds: string[] }) => string
    unshare: (share: { botId?: string, pageId: string }) => void
    signOut: (options?: { keepRefresh?: boolean }) => void
    plan: (...answers: Answer[]) => void
    breakWith: (status: number | null) => void
    letSearchFallBehind: () => void
    beforeAnswer: (wait: (call: string) => Promise<void>) => void
    event: (event: { type: string, id: string, parentId?: string }) => string
    sign: (params: { body: string, token: string }) => string
}
