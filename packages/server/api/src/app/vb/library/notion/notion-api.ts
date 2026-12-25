import { isNil, tryCatch } from '@activepieces/core-utils'
import { safeHttp } from '@activepieces/server-utils'
import { z } from 'zod'
import { LIBRARY_LIMITS } from '../library-settings'
import { NOTION_HOST } from './notion-types'

export const notionHttp = {
    async send({ method, path, headers, query, body }: HttpRequest): Promise<HttpAnswer> {
        const response = await safeHttp.axios.request<unknown>({
            url: `https://${NOTION_HOST}/v1/${path}`,
            method,
            headers: { ...headers, 'Notion-Version': NOTION_VERSION },
            params: query,
            data: body,
            maxRedirects: 0,
            maxContentLength: MAX_BYTES,
            timeout: TIMEOUT_MS,
            signal: AbortSignal.timeout(TIMEOUT_MS),
            validateStatus: () => true,
        })
        return { status: response.status, body: response.data, retryAfter: Number(response.headers['retry-after']) || null }
    },
}

export const notionApi = ({ access, isPatient = false }: { access: NotionAccess, isPatient?: boolean }) => {
    const state = { nextAt: 0 }

    async function call({ hasRenewed = false, attempt = 0, ...request }: CallParams): Promise<unknown> {
        await pause(state.nextAt - Date.now())
        state.nextAt = Date.now() + LIBRARY_LIMITS.notionPauseMs
        const token = await access.token()
        const { data: answer } = await tryCatch(() => notionHttp.send({ ...request, headers: { Authorization: `Bearer ${token}` } }))
        if (!isNil(answer) && answer.status < 300) {
            return answer.body
        }
        if (answer?.status === 401 && !hasRenewed) {
            await access.renew({ stale: token })
            return call({ ...request, attempt, hasRenewed: true })
        }
        if (answer?.status === 404) {
            return null
        }
        if (answer?.status === 400) {
            throw new NotionProblem('notion_not_understood')
        }
        if (!isNil(answer) && REFUSED.includes(answer.status)) {
            throw new NotionProblem(answer.status === 401 ? 'notion_sign_in' : 'notion_refused')
        }
        const waitMs = Math.min((answer?.retryAfter ?? 2 ** attempt) * 1000, isPatient ? MAX_WAIT_MS : MAX_SHORT_WAIT_MS)
        if (attempt >= (isPatient ? MANY_TRIES : FEW_TRIES)) {
            throw new NotionProblem('notion_unreachable')
        }
        await pause(waitMs)
        return call({ ...request, hasRenewed, attempt: attempt + 1 })
    }

    async function list({ path, body, cursor }: { path: string, body: Record<string, unknown>, cursor: string | null }): Promise<ListPage> {
        const answer = await call({ method: 'POST', path, body: { ...body, page_size: PAGE_SIZE, ...(isNil(cursor) ? {} : { start_cursor: cursor }) } })
        const data = understood({ schema: NotionList, answer })
        return { items: (data?.results ?? []).flatMap((item) => NotionItem.safeParse(item).data ?? []), next: data?.has_more === true ? data.next_cursor : null }
    }

    return {
        async page(id: string): Promise<NotionPage | null> {
            const data = understood({ schema: NotionPage, answer: await call({ method: 'GET', path: `pages/${id}` }) })
            return isNil(data) || isGone(data) ? null : data
        },
        async dataSource(id: string): Promise<NotionDataSource | null> {
            const data = understood({ schema: NotionDataSource, answer: await call({ method: 'GET', path: `data_sources/${id}` }) })
            return isNil(data) || isGone(data) ? null : data
        },
        async database(id: string): Promise<NotionDatabase | null> {
            const { data: answer, error } = await tryCatch(() => call({ method: 'GET', path: `databases/${id}` }))
            if (!isNil(error) && !isNotUnderstood(error)) {
                throw error
            }
            const data = understood({ schema: NotionDatabase, answer })
            return isNil(data) || isGone(data) ? null : data
        },
        async blockParent(id: string): Promise<NotionParent | null> {
            const data = understood({ schema: NotionBlock, answer: await call({ method: 'GET', path: `blocks/${id}` }) })
            return data?.parent ?? null
        },
        async markdown(id: string): Promise<string | null> {
            const parts: string[] = []
            const waiting = [id]
            const asked = new Set(waiting)
            for (let next = waiting.shift(); !isNil(next) && asked.size <= MAX_PARTS; next = waiting.shift()) {
                const { data: answer, error } = await tryCatch(() => call({ method: 'GET', path: `pages/${next}/markdown`, query: { markdown_version: 'v2' } }))
                if (!isNil(error) && (next === id || !isNotUnderstood(error))) {
                    throw error
                }
                const data = understood({ schema: NotionMarkdown, answer })
                if (isNil(data) && next === id) {
                    return null
                }
                parts.push(data?.markdown ?? '')
                const rest = data?.truncated === true ? data.unknown_block_ids.filter((block) => !asked.has(block)) : []
                rest.forEach((block) => asked.add(block))
                waiting.push(...rest)
            }
            return parts.join('\n\n')
        },
        async *rows(dataSourceId: string): AsyncGenerator<NotionItem[]> {
            let cursor: string | null = null
            do {
                const page: ListPage = await list({ path: `data_sources/${dataSourceId}/query`, body: {}, cursor })
                yield page.items
                cursor = page.next
            } while (!isNil(cursor))
        },
        async everything({ limit }: { limit: number }): Promise<{ items: NotionItem[], isCutOff: boolean }> {
            const items = new Map<string, NotionItem>()
            let cursor: string | null = null
            do {
                const page: ListPage = await list({ path: 'search', body: { sort: { timestamp: 'last_edited_time', direction: 'descending' } }, cursor })
                page.items.filter((item) => !isGone(item)).forEach((item) => items.set(item.id, item))
                cursor = page.next
            } while (!isNil(cursor) && items.size < limit)
            return { items: [...items.values()], isCutOff: !isNil(cursor) }
        },
    }
}

export class NotionProblem extends Error {
    constructor(readonly code: NotionProblemCode) {
        super(code)
        this.name = 'NotionProblem'
    }
}

function isNotUnderstood(error: unknown): boolean {
    return error instanceof NotionProblem && error.code === 'notion_not_understood'
}

function understood<T>({ schema, answer }: { schema: z.ZodType<T>, answer: unknown }): T | null {
    if (isNil(answer)) {
        return null
    }
    const { data } = schema.safeParse(answer)
    if (isNil(data)) {
        throw new NotionProblem('notion_not_understood')
    }
    return data
}

function isGone(item: { in_trash: boolean, is_archived: boolean }): boolean {
    return item.in_trash || item.is_archived
}

async function pause(ms: number): Promise<void> {
    if (ms > 0) {
        await new Promise((resolve) => setTimeout(resolve, ms))
    }
}

const NOTION_VERSION = '2026-03-11'
const TIMEOUT_MS = 60_000
const MAX_BYTES = 20 * 1024 * 1024
const PAGE_SIZE = 100
const MAX_PARTS = 20
const MANY_TRIES = 6
const FEW_TRIES = 2
const MAX_WAIT_MS = 60_000
const MAX_SHORT_WAIT_MS = 3_000
const REFUSED = [401, 403]

const gone = { in_trash: z.boolean().default(false), is_archived: z.boolean().default(false) }
const RichText = z.array(z.object({ plain_text: z.string() })).default([])
const NotionParent = z.object({
    type: z.string(),
    page_id: z.string().optional(),
    data_source_id: z.string().optional(),
    database_id: z.string().optional(),
    block_id: z.string().optional(),
})
export type NotionParent = z.infer<typeof NotionParent>

const NotionPage = z.object({
    object: z.literal('page'),
    id: z.string(),
    url: z.string(),
    last_edited_time: z.string(),
    parent: NotionParent,
    properties: z.record(z.string(), z.unknown()),
    ...gone,
})
export type NotionPage = z.infer<typeof NotionPage>

const NotionDataSource = z.object({
    object: z.literal('data_source'),
    id: z.string(),
    url: z.string(),
    title: RichText,
    description: RichText,
    parent: NotionParent,
    database_parent: NotionParent.optional(),
    properties: z.record(z.string(), z.unknown()),
    ...gone,
})
export type NotionDataSource = z.infer<typeof NotionDataSource>

const NotionDatabase = z.object({ id: z.string(), parent: NotionParent, data_sources: z.array(z.object({ id: z.string() })).default([]), ...gone })
type NotionDatabase = z.infer<typeof NotionDatabase>

const NotionItem = z.discriminatedUnion('object', [NotionPage, NotionDataSource])
export type NotionItem = z.infer<typeof NotionItem>

const NotionBlock = z.object({ parent: NotionParent })
const NotionList = z.object({ results: z.array(z.unknown()), has_more: z.boolean(), next_cursor: z.string().nullable() })
const NotionMarkdown = z.object({ markdown: z.string(), truncated: z.boolean().default(false), unknown_block_ids: z.array(z.string()).default([]) })

type ListPage = { items: NotionItem[], next: string | null }

export type NotionProblemCode = 'notion_sign_in' | 'notion_refused' | 'notion_unreachable' | 'notion_not_understood' | 'notion_not_set_up'

export type NotionAccess = {
    token: () => Promise<string>
    renew: ({ stale }: { stale: string }) => Promise<void>
}

export type NotionApi = ReturnType<typeof notionApi>

type HttpRequest = {
    method: 'GET' | 'POST'
    path: string
    headers: Record<string, string>
    query?: Record<string, string>
    body?: Record<string, unknown>
}

export type HttpAnswer = {
    status: number
    body: unknown
    retryAfter: number | null
}

type CallParams = Omit<HttpRequest, 'headers'> & { hasRenewed?: boolean, attempt?: number }
