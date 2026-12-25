import { isNil } from '@activepieces/core-utils'
import dayjs from 'dayjs'
import { KnownPlaceItems, LibraryPlace, PlaceEvent, PlaceReader } from '../connections/connection-types'
import { GithubIssue, GithubRepository, RepositoryApi } from '../github/github-api'
import { githubText } from '../github/github-text'

export const githubReader = ({ places, open }: { places: LibraryPlace[], open: (place: LibraryPlace) => Promise<RepositoryApi> }): PlaceReader => ({
    async *readAll({ known, limit }) {
        const waiting: OpenRepository[] = []
        for (const place of places) {
            const api = await open(place)
            const repository = await api.about()
            if (isNil(repository)) {
                yield { type: 'lost', placeId: place.id }
                continue
            }
            yield { type: 'open', placeId: place.id }
            waiting.push({ api, repository, placeId: place.id })
        }
        let found = 0
        for (const [index, one] of waiting.entries()) {
            const share = Math.ceil((limit - found) / (waiting.length - index))
            for await (const event of readDocuments({ ...one, known, limit: share })) {
                found += isFound(event) ? 1 : 0
                yield withCount({ event, found })
            }
        }
        for (const [index, one] of waiting.entries()) {
            const share = Math.ceil((limit - found) / (waiting.length - index))
            for await (const event of readIssues({ ...one, known, limit: share })) {
                found += isFound(event) ? 1 : 0
                yield withCount({ event, found })
            }
        }
    },
    async *readChanged({ known, limit, change }) {
        if (change.type === 'access') {
            for (const place of places) {
                const repository = await (await open(place)).about()
                yield { type: isNil(repository) ? 'lost' : 'open', placeId: place.id }
            }
            return
        }
        const place = 'placeId' in change ? places.find((one) => one.id === change.placeId) : undefined
        if (isNil(place)) {
            return
        }
        const api = await open(place)
        const repository = await api.about()
        if (isNil(repository)) {
            yield { type: 'lost', placeId: place.id }
            return
        }
        if (change.type === 'files') {
            const own = ownedBy({ known, placeId: place.id, itemType: FILE })
            const present = new Set<string>()
            for await (const event of readDocuments({ api, repository, placeId: place.id, known, limit: limit + own.length })) {
                if (isFound(event)) {
                    present.add(event.id)
                }
                yield withCount({ event, found: 0 })
            }
            for (const id of own.filter((one) => !present.has(one))) {
                yield { type: 'gone', id }
            }
        }
        if (change.type === 'issue') {
            const id = issueId({ placeId: place.id, number: change.number })
            const readAt = now()
            const issue = await api.issue({ repository, number: change.number })
            if (isNil(issue)) {
                yield { type: 'gone', id }
                return
            }
            if (!isRobotWork(issue) && (limit > 0 || known.has(id))) {
                yield await issueItem({ api, repository, placeId: place.id, issue, readAt })
            }
        }
    },
})

async function* readDocuments({ api, repository, placeId, known, limit }: ReadParams): AsyncGenerator<PlaceEvent> {
    const readAt = now()
    const files = githubText.documentsIn(await api.files(repository)).filter((file) => githubText.addressOf({ repository, path: file.path }).length <= MAX_ADDRESS)
    for (const file of files.slice(0, limit)) {
        const id = `${placeId}:file:${file.path}`
        const url = githubText.addressOf({ repository, path: file.path })
        if (known.get(id)?.version === file.sha) {
            yield { type: 'same', id, placeId, url, found: 0 }
            continue
        }
        const raw = await api.textOf({ repository, sha: file.sha })
        const { title, text } = githubText.document({ repository, path: file.path, raw: raw ?? '' })
        yield { type: 'item', id, itemType: FILE, placeId, title, text, url, version: file.sha, editedAt: null, readAt, found: 0 }
    }
    if (files.length > limit) {
        yield { type: 'full' }
    }
}

async function* readIssues({ api, repository, placeId, known, limit }: ReadParams): AsyncGenerator<PlaceEvent> {
    const seen = new Set<string>()
    let readAt = now()
    for await (const page of api.issues(repository)) {
        for (const issue of page.filter((one) => !isRobotWork(one))) {
            const id = issueId({ placeId, number: issue.number })
            if (seen.has(id)) {
                continue
            }
            if (seen.size >= limit) {
                yield { type: 'full' }
                return
            }
            seen.add(id)
            yield known.get(id)?.version === issue.updated_at
                ? { type: 'same', id, placeId, url: issue.html_url, found: 0 }
                : await issueItem({ api, repository, placeId, issue, readAt })
        }
        readAt = now()
    }
    const missing = ownedBy({ known, placeId, itemType: ISSUE }).filter((id) => !seen.has(id))
    for (const id of missing.slice(0, Math.min(MAX_CHECKS, Math.max(limit - seen.size, 0)))) {
        const askedAt = now()
        const issue = await api.issue({ repository, number: Number(id.split(':').pop()) })
        if (!isNil(issue)) {
            yield await issueItem({ api, repository, placeId, issue, readAt: askedAt })
        }
    }
}

async function issueItem({ api, repository, placeId, issue, readAt }: OpenRepository & { issue: GithubIssue, readAt: string }): Promise<PlaceEvent> {
    const comments = issue.comments > 0 ? await api.comments({ repository, number: issue.number }) : []
    return {
        type: 'item',
        id: issueId({ placeId, number: issue.number }),
        itemType: ISSUE,
        placeId,
        ...githubText.issue({ repository, issue, comments }),
        url: issue.html_url,
        version: issue.updated_at,
        editedAt: issue.updated_at,
        readAt,
        found: 0,
    }
}

function isRobotWork(issue: GithubIssue): boolean {
    return !isNil(issue.pull_request) && githubText.isByRobot(issue)
}

function ownedBy({ known, placeId, itemType }: { known: KnownPlaceItems, placeId: string, itemType: string }): string[] {
    return [...known].filter(([, item]) => item.placeId === placeId && item.type === itemType).map(([id]) => id)
}

function issueId({ placeId, number }: { placeId: string, number: number }): string {
    return `${placeId}:issue:${number}`
}

function isFound(event: PlaceEvent): event is Extract<PlaceEvent, { type: 'item' | 'same' }> {
    return event.type === 'item' || event.type === 'same'
}

function now(): string {
    return dayjs().toISOString()
}

function withCount({ event, found }: { event: PlaceEvent, found: number }): PlaceEvent {
    return isFound(event) ? { ...event, found } : event
}

const FILE = 'file'
const ISSUE = 'issue'
const MAX_CHECKS = 100
const MAX_ADDRESS = 2000

type OpenRepository = {
    api: RepositoryApi
    repository: GithubRepository
    placeId: string
}

type ReadParams = OpenRepository & {
    known: KnownPlaceItems
    limit: number
}
