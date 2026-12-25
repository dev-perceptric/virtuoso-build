import { isNil } from '@activepieces/core-utils'
import dayjs from 'dayjs'
import { ConfluenceApi, ConfluencePage } from '../confluence/confluence-api'
import { confluenceText } from '../confluence/confluence-text'
import { LibraryPlace, PlaceEvent, PlaceReader } from '../connections/connection-types'

export const confluenceReader = ({ api, places, lookedAt }: { api: ConfluenceApi, places: LibraryPlace[], lookedAt: string | Date | null }): PlaceReader => ({
    async *readAll({ known, limit }) {
        const siteIds = new Set((await api.sites()).map((site) => site.id))
        let found = 0
        for (const [index, place] of places.entries()) {
            const at = addressOf(place)
            if (!siteIds.has(at.siteId) || !await api.hasSpace(at)) {
                yield { type: 'lost', placeId: place.id }
                continue
            }
            yield { type: 'open', placeId: place.id }
            const pages: ConfluencePage[] = []
            for await (const some of api.pages({ ...at, newestFirst: false })) {
                pages.push(...some)
            }
            const isVisible = visibility({ api, siteId: at.siteId, listed: pages })
            const share = Math.ceil((limit - found) / (places.length - index))
            let own = 0
            for (const page of newestFirst(pages)) {
                if (own >= share) {
                    yield { type: 'full' }
                    break
                }
                if (!await isVisible({ id: page.id, type: 'page' })) {
                    continue
                }
                const id = idOf({ siteId: at.siteId, pageId: page.id })
                const url = urlOf({ place, page })
                const event = known.get(id)?.version === String(page.version.number)
                    ? { type: 'same' as const, id, placeId: place.id, url, found: 0 }
                    : await readPage({ api, place, siteId: at.siteId, pageId: page.id })
                if (!isNil(event)) {
                    own++
                    found++
                    yield { ...event, found }
                }
            }
        }
    },
    async *readChanged({ known, limit, change }) {
        if (change.type !== 'recent') {
            return
        }
        const since = isNil(lookedAt) ? null : dayjs(lookedAt).subtract(OVERLAP_MINUTES, 'minute')
        const siteIds = new Set((await api.sites()).map((site) => site.id))
        let room = limit
        for (const place of places) {
            const at = addressOf(place)
            if (!siteIds.has(at.siteId)) {
                continue
            }
            const isVisible = visibility({ api, siteId: at.siteId, listed: [] })
            for (const page of await changedSince({ api, at, since })) {
                const id = idOf({ siteId: at.siteId, pageId: page.id })
                const isKnown = known.has(id)
                if (known.get(id)?.version === String(page.version.number) || (!isKnown && room <= 0)) {
                    continue
                }
                const event = await isVisible({ id: page.id, type: 'page' }) ? await readPage({ api, place, siteId: at.siteId, pageId: page.id }) : null
                if (!isNil(event)) {
                    room -= isKnown ? 0 : 1
                    yield event
                }
                else if (isKnown) {
                    yield { type: 'gone', id }
                }
            }
        }
    },
})

async function changedSince({ api, at, since }: { api: ConfluenceApi, at: SpaceAddress, since: dayjs.Dayjs | null }): Promise<ConfluencePage[]> {
    const changed: ConfluencePage[] = []
    for await (const pages of api.pages({ ...at, newestFirst: true })) {
        const fresh = pages.filter((page) => isNil(since) || dayjs(page.version.createdAt).isAfter(since))
        changed.push(...fresh)
        if (isNil(since) || fresh.length < pages.length || changed.length >= MAX_CHANGED) {
            break
        }
    }
    return changed
}

function visibility({ api, siteId, listed }: { api: ConfluenceApi, siteId: string, listed: ConfluencePage[] }): (item: Item) => Promise<boolean> {
    const above = new Map(listed.map((page) => [page.id, parentOf(page)]))
    const answers = new Map<string, Promise<boolean>>()

    async function parentAt({ id, type }: Item): Promise<Parent | undefined> {
        if (above.has(id)) {
            return above.get(id)
        }
        const item = type === 'page' ? await api.page({ siteId, id, withText: false }) : await api.folder({ siteId, id })
        return isNil(item) ? undefined : parentOf(item)
    }

    async function look({ id, type, below }: Placed): Promise<boolean> {
        const parent = await parentAt({ id, type })
        if (parent === undefined || parent === 'unknown') {
            return false
        }
        if (parent !== null && !await ask({ ...parent, below: [...below, id] })) {
            return false
        }
        return api.isOpen({ siteId, id, type })
    }

    async function ask({ below, ...item }: Placed): Promise<boolean> {
        if (below.includes(item.id)) {
            return false
        }
        const known = answers.get(item.id)
        if (!isNil(known)) {
            return known
        }
        const answer = look({ ...item, below })
        answers.set(item.id, answer)
        return answer
    }

    return (item) => ask({ ...item, below: [] })
}

async function readPage({ api, place, siteId, pageId }: { api: ConfluenceApi, place: LibraryPlace, siteId: string, pageId: string }): Promise<Extract<PlaceEvent, { type: 'item' }> | null> {
    const readAt = dayjs().toISOString()
    const page = await api.page({ siteId, id: pageId, withText: true })
    if (isNil(page) || page.spaceId !== addressOf(place).spaceId) {
        return null
    }
    return {
        type: 'item',
        id: idOf({ siteId, pageId }),
        itemType: 'page',
        placeId: place.id,
        title: page.title,
        text: confluenceText.read(page.body?.storage?.value ?? ''),
        url: urlOf({ place, page }),
        version: String(page.version.number),
        editedAt: page.version.createdAt,
        readAt,
        found: 0,
    }
}

function parentOf({ parentId, parentType }: { parentId?: string | null, parentType?: string | null }): Parent {
    if (isNil(parentId)) {
        return null
    }
    return parentType === 'page' || parentType === 'folder' ? { id: parentId, type: parentType } : 'unknown'
}

function newestFirst(pages: ConfluencePage[]): ConfluencePage[] {
    return [...pages].sort((a, b) => dayjs(b.version.createdAt).valueOf() - dayjs(a.version.createdAt).valueOf())
}

function addressOf(place: LibraryPlace): SpaceAddress {
    return { siteId: place.groupId, spaceId: place.id.slice(place.groupId.length + 1) }
}

function idOf({ siteId, pageId }: { siteId: string, pageId: string }): string {
    return `${siteId}:${pageId}`
}

function urlOf({ place, page }: { place: LibraryPlace, page: ConfluencePage }): string {
    return `${place.url}/pages/${page.id}`
}

const OVERLAP_MINUTES = 3
const MAX_CHANGED = 500

type Item = { id: string, type: 'page' | 'folder' }
type Placed = Item & { below: string[] }
type Parent = Item | null | 'unknown'
type SpaceAddress = { siteId: string, spaceId: string }
