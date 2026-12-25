import { isNil, tryCatch } from '@activepieces/core-utils'
import dayjs from 'dayjs'
import { NotionApi, NotionDataSource, NotionItem, NotionPage, NotionParent, NotionProblem, NotionProblemCode } from '../notion/notion-api'
import { notionText } from '../notion/notion-text'
import { NotionItemChange, NotionRoot } from '../notion/notion-types'

export const notionReader = {
    async *readAll({ api, roots, known, limit }: ReadAllParams): AsyncGenerator<NotionEvent> {
        const walk = newWalk({ api, roots, known, isIncluded: () => false })
        roots.forEach((root) => walk.add({ id: root.id, type: root.type, from: null }))
        yield* walkOn({ walk, limit, followKnown: true })
        if (walk.accepted.size >= limit) {
            return
        }
        const { items } = await api.everything({ limit: limit * SEARCH_FACTOR })
        const tried = new Set<string>()
        for (let hasNew = true; hasNew;) {
            for (const item of items.filter(({ id }) => !walk.queued.has(id) && !tried.has(id))) {
                const owner = await walk.ownerOf(parentOf(item))
                if (!isNil(owner) && walk.accepted.has(owner)) {
                    tried.add(item.id)
                    walk.add({ id: item.id, type: item.object, from: owner })
                }
            }
            hasNew = walk.queue.length > 0
            yield* walkOn({ walk, limit, followKnown: true })
        }
    },
    async *readChanged({ api, roots, known, changed, limit }: ReadChangedParams): AsyncGenerator<NotionEvent> {
        const walk = newWalk({ api, roots, known, isIncluded: (id) => known.has(id) })
        changed.forEach(({ id, type, parentId }) => {
            walk.add({ id, type, from: known.get(id)?.parentId ?? parentId, isForced: true })
            if (type === 'database' && !isNil(parentId)) {
                childrenOf({ known, id: parentId }).filter((child) => child.type === 'data_source').forEach((table) => walk.add({ ...table, from: parentId, isForced: true }))
            }
        })
        yield* walkOn({ walk, limit, followKnown: false })
    },
    parentOf,
    ownerFinder,
}

async function *walkOn({ walk, limit, followKnown }: { walk: Walk, limit: number, followKnown: boolean }): AsyncGenerator<NotionEvent> {
    for (let next = walk.queue.shift(); !isNil(next); next = walk.queue.shift()) {
        if (walk.accepted.size >= limit) {
            yield { type: 'full' }
            return
        }
        switch (next.type) {
            case 'database':
                await addTables({ walk, id: next.id, from: next.from, followKnown })
                break
            case 'data_source':
                yield* readTable({ walk, item: next, followKnown, limit })
                break
            case 'page':
                yield* readPage({ walk, item: next, followKnown })
                break
        }
    }
}

async function *readPage({ walk, item, followKnown }: StepParams): AsyncGenerator<NotionEvent> {
    const { api, known } = walk
    const before = known.get(item.id)
    const knownChildren = childrenOf({ known, id: item.id })
    const readAt = item.page?.readAt ?? now()
    const { data: opened, error } = await tryCatch(async () => {
        const page = item.page?.page ?? await api.page(item.id)
        const parentId = isNil(page) ? null : await walk.placeOf({ id: item.id, parent: page.parent })
        if (isNil(page) || isNil(parentId)) {
            return null
        }
        const isSame = item.isForced !== true && isUnchanged({ page, before })
        return { page, parentId, markdown: isSame ? null : await api.markdown(item.id) ?? '' }
    })
    if (!isNil(error)) {
        const isOnlyThisPage = error instanceof NotionProblem && ONE_PAGE_PROBLEMS.includes(error.code) && ++walk.state.misses <= MAX_MISSES
        if (!isOnlyThisPage || item.isForced === true) {
            throw error
        }
        yield { type: 'missed', id: item.id, found: walk.queued.size }
        if (!isNil(before)) {
            walk.accepted.add(item.id)
            knownChildren.forEach((child) => walk.add({ ...child, from: item.id }))
        }
        return
    }
    walk.state.misses = 0
    if (isNil(opened)) {
        walk.queued.delete(item.id)
        yield { type: 'gone', id: item.id }
        return
    }
    const { page, parentId, markdown } = opened
    walk.accepted.add(item.id)
    if (isNil(markdown)) {
        yield { type: 'same', id: item.id, parentId, found: walk.queued.size }
        if (followKnown) {
            knownChildren.forEach((child) => walk.add({ ...child, from: item.id }))
        }
        return
    }
    const content = notionText.read(markdown)
    const text = [notionText.fieldsOf(page), content.text].filter((part) => part.length > 0).join('\n\n')
    yield {
        type: 'page',
        id: item.id,
        itemType: 'page',
        parentId,
        url: page.url,
        title: notionText.titleOf(page),
        text,
        editedAt: settled({ editedAt: page.last_edited_time, readAt }),
        readAt,
        found: walk.queued.size,
    }
    const listed = content.children.filter((child) => child.id !== item.id)
    listed.filter((child) => followKnown || !known.has(child.id)).forEach((child) => walk.add({ ...child, from: item.id }))
    knownChildren.filter((child) => !listed.some(({ id }) => id === child.id)).forEach((child) => walk.add({ ...child, from: item.id }))
}

async function *readTable({ walk, item, followKnown, limit }: StepParams & { limit: number }): AsyncGenerator<NotionEvent> {
    const { api, known } = walk
    const readAt = now()
    const table = await api.dataSource(item.id)
    const parentId = isNil(table) ? null : await walk.placeOf({ id: item.id, parent: parentOf(table) })
    if (isNil(table) || isNil(parentId)) {
        walk.queued.delete(item.id)
        yield { type: 'gone', id: item.id }
        return
    }
    walk.accepted.add(item.id)
    const rows: NotionItem[] = []
    for await (const some of api.rows(item.id)) {
        rows.push(...some)
        if (rows.length >= limit) {
            break
        }
    }
    const rowTitles = rows.flatMap((row) => row.object === 'page' ? [notionText.titleOf(row)] : [])
    yield {
        type: 'page',
        id: item.id,
        itemType: 'data_source',
        parentId,
        url: `${table.url}#${item.id.replace(/-/g, '')}`,
        title: notionText.titleFrom(table.title),
        text: notionText.tableText({ table, rowTitles }),
        editedAt: null,
        readAt,
        found: walk.queued.size,
    }
    for (const row of rows) {
        const page = row.object === 'page' ? { page: row, readAt } : undefined
        if (followKnown || isNil(page) || !isUnchanged({ page: row, before: known.get(row.id) })) {
            walk.add({ id: row.id, type: row.object, from: item.id, page })
        }
    }
    const listed = new Set(rows.map((row) => row.id))
    childrenOf({ known, id: item.id }).filter((child) => !listed.has(child.id)).forEach((child) => walk.add({ ...child, from: item.id }))
}

async function addTables({ walk, id, from, followKnown }: { walk: Walk, id: string, from: string | null, followKnown: boolean }): Promise<void> {
    const database = await walk.api.database(id)
    const tables = database?.data_sources ?? []
    tables.filter((table) => followKnown || !walk.known.has(table.id)).forEach((table) => walk.add({ id: table.id, type: 'data_source', from }))
}

function newWalk({ api, roots, known, isIncluded }: { api: NotionApi, roots: NotionRoot[], known: KnownItems, isIncluded: (id: string) => boolean }): Walk {
    const rootIds = new Set(roots.map((root) => root.id))
    const accepted = new Set<string>()
    const queued = new Set<string>()
    const queue: WalkItem[] = []
    const ownerOf = ownerFinder({ api })
    return {
        api,
        known,
        accepted,
        queued,
        queue,
        ownerOf,
        state: { misses: 0 },
        add(item) {
            if (!queued.has(item.id)) {
                queued.add(item.id)
                queue.push(item)
            }
        },
        async placeOf({ id, parent }) {
            const owner = await ownerOf(parent)
            if (!isNil(owner) && (accepted.has(owner) || isIncluded(owner))) {
                return owner
            }
            return rootIds.has(id) ? TOP : null
        },
    }
}

function ownerFinder({ api, maxLookups = Infinity }: { api: Pick<NotionApi, 'database' | 'blockParent'>, maxLookups?: number }): (parent: NotionParent) => Promise<string | null> {
    const known = new Map<string, NotionParent | null>()
    const parentAt = async ({ id, load }: { id: string, load: () => Promise<NotionParent | null> }): Promise<NotionParent | null> => {
        if (!known.has(id) && known.size < maxLookups) {
            known.set(id, await load())
        }
        return known.get(id) ?? null
    }
    return async (parent) => {
        let current: NotionParent | null = parent
        for (let depth = 0; depth < MAX_DEPTH && !isNil(current); depth++) {
            const { page_id: pageId, data_source_id: tableId, database_id: databaseId, block_id: blockId }: NotionParent = current
            if (!isNil(pageId) || !isNil(tableId)) {
                return pageId ?? tableId ?? null
            }
            if (!isNil(databaseId)) {
                current = await parentAt({ id: databaseId, load: async () => (await api.database(databaseId))?.parent ?? null })
            }
            else if (!isNil(blockId)) {
                current = await parentAt({ id: blockId, load: () => api.blockParent(blockId) })
            }
            else {
                return null
            }
        }
        return null
    }
}

function parentOf(item: NotionPage | NotionDataSource): NotionParent {
    return item.object === 'page' ? item.parent : item.database_parent ?? item.parent
}

function childrenOf({ known, id }: { known: KnownItems, id: string }): Pick<NotionRoot, 'id' | 'type'>[] {
    return [...known].flatMap(([childId, child]) => child.parentId === id ? [{ id: childId, type: child.type }] : [])
}

function isUnchanged({ page, before }: { page: NotionItem, before: KnownItem | undefined }): boolean {
    return page.object === 'page' && !isNil(before?.editedAt) && dayjs(before.editedAt).isSame(page.last_edited_time)
}

function settled({ editedAt, readAt }: { editedAt: string, readAt: string }): string | null {
    return dayjs(readAt).diff(editedAt, 'second') > UNSETTLED_SECONDS ? editedAt : null
}

function now(): string {
    return dayjs().toISOString()
}

const TOP = 'top'
const MAX_DEPTH = 10
const MAX_MISSES = 5
const ONE_PAGE_PROBLEMS: NotionProblemCode[] = ['notion_unreachable', 'notion_not_understood']
const SEARCH_FACTOR = 5
const UNSETTLED_SECONDS = 120

type KnownItem = { type: NotionRoot['type'], parentId: string | null, editedAt: string | null }

export type KnownItems = Map<string, KnownItem>

export type NotionEvent =
    | NotionPageEvent
    | { type: 'same', id: string, parentId: string, found: number }
    | { type: 'missed', id: string, found: number }
    | { type: 'gone', id: string }
    | { type: 'full' }

export type NotionPageEvent = {
    type: 'page'
    id: string
    itemType: NotionRoot['type']
    parentId: string
    url: string
    title: string
    text: string
    editedAt: string | null
    readAt: string
    found: number
}

type ReadAllParams = {
    api: NotionApi
    roots: NotionRoot[]
    known: KnownItems
    limit: number
}

type ReadChangedParams = ReadAllParams & { changed: NotionItemChange[] }

type WalkItem = {
    id: string
    type: 'page' | 'data_source' | 'database'
    from: string | null
    page?: { page: NotionPage, readAt: string }
    isForced?: boolean
}

type Walk = {
    api: NotionApi
    known: KnownItems
    accepted: Set<string>
    queued: Set<string>
    queue: WalkItem[]
    state: { misses: number }
    ownerOf: (parent: NotionParent) => Promise<string | null>
    add: (item: WalkItem) => void
    placeOf: (item: { id: string, parent: NotionParent }) => Promise<string | null>
}

type StepParams = {
    walk: Walk
    item: WalkItem
    followKnown: boolean
}
