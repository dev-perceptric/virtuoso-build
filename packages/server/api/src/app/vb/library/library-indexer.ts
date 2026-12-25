import { apId, isNil, sanitizeObjectForPostgresql, tryCatch } from '@activepieces/core-utils'
import { FileType } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { In, IsNull, Not } from 'typeorm'
import { repoFactory } from '../../core/db/repo-factory'
import { transaction } from '../../core/db/transaction'
import { fileService } from '../../file/file.service'
import { AI_LIMIT_REACHED, AiLimitReachedError } from '../ai/ai-limits'
import { vbPlanRules } from '../billing/plans/plan-rules'
import { KnownPlaceItems, PlaceChange, VbLibraryLogin } from './connections/connection-types'
import { vbLibraryLogins } from './connections/library-login.service'
import { ServiceProblem } from './connections/service-calls'
import { vbLibraryEmbedder } from './library-embedder'
import { LIBRARY_LIMITS, vbLibrarySettings } from './library-settings'
import { librarySplitter } from './library-splitter'
import { LibraryKind, LibraryRefresh, VbDocument, VbSource } from './library-types'
import { vbLibraryVectors } from './library-vectors'
import { VbDocumentEntity, VbPieceEntity, VbSourceEntity } from './library.entity'
import { NotionProblem } from './notion/notion-api'
import { vbNotionLogins } from './notion/notion-login.service'
import { NotionItemChange, NotionRoot, VbNotionLogin } from './notion/notion-types'
import { fileReader } from './readers/file-reader'
import { KnownItems, notionReader } from './readers/notion-reader'
import { websiteReader } from './readers/website-reader'

const sourceRepo = repoFactory(VbSourceEntity)
const documentRepo = repoFactory(VbDocumentEntity)
const pieceRepo = repoFactory(VbPieceEntity)

export const vbLibraryIndexer = (log: FastifyBaseLogger) => ({
    async sync({ sourceId, isStopping = () => false }: { sourceId: string, isStopping?: () => boolean }): Promise<void> {
        const source = await sourceRepo().findOneBy({ id: sourceId })
        if (isNil(source)) {
            return
        }
        if (vbLibrarySettings.isPaused(source) || await vbPlanRules.isReadOnly(source)) {
            await sourceRepo().update({ id: sourceId }, { nextSyncAt: tomorrow() })
            return
        }
        await sourceRepo().update({ id: sourceId }, { status: 'reading', error: null, pagesFound: 0, pagesRead: 0, lastTriedAt: now() })
        const { data: outcome, error } = await tryCatch(() => READERS[source.kind]({ source, isStopping, log }))
        if (!isNil(error)) {
            const isGone = isNil(await sourceRepo().findOneBy({ id: sourceId }))
            if (isGone) {
                return
            }
            log.warn({ error, librarySource: { id: sourceId } }, '[vbLibraryIndexer#sync] Reading stopped')
        }
        const hasNewFiles = source.kind === 'files' && isNil(error) && await documentRepo().existsBy({ sourceId, status: 'waiting' })
        await finish({ source, outcome: hasNewFiles ? { status: 'waiting', error: null } : outcome ?? { status: 'failed', error: 'interrupted' }, log })
    },
    async applyChange({ sourceId, change }: { sourceId: string, change: NotionItemChange | PlaceChange }): Promise<void> {
        const source = await sourceRepo().findOneBy({ id: sourceId })
        if (isNil(source) || !vbLibrarySettings.kindEnabledFor(source) || await vbPlanRules.isReadOnly(source)) {
            return
        }
        if (isPlaceChange(change)) {
            const { error } = await tryCatch(() => applyPlaceChange({ source, change, log }))
            if (error instanceof ServiceProblem && error.reason === 'sign_in') {
                await sourceRepo().update({ id: source.id, status: 'ready' }, { status: 'waiting', error: null })
                return
            }
            if (!isNil(error)) {
                throw error
            }
            return
        }
        const login = await vbNotionLogins(log).ofSource({ sourceId })
        if (isNil(login)) {
            return
        }
        const known = await knownItems({ sourceId })
        const isInside = known.has(change.id) || (!isNil(change.parentId) && known.has(change.parentId)) || login.roots.some((root) => root.id === change.id)
        if (!isInside) {
            return
        }
        const events = notionReader.readChanged({
            api: vbNotionLogins(log).apiFor({ login, isPatient: true }),
            roots: login.roots,
            known,
            changed: [change],
            limit: Math.max(LIBRARY_LIMITS.pagesPerNotion - known.size, 1),
        })
        for await (const event of events) {
            if (event.type === 'page') {
                await saveItem({ source, item: event, wasKnown: known.has(event.id) })
            }
            if (event.type === 'gone') {
                await documentRepo().query(REMOVE_BRANCH_SQL, [sourceId, event.id])
            }
        }
        await meaningOf({ source, log }).finish()
        await sourceRepo().update({ id: sourceId, status: 'ready' }, { lastSyncedAt: now() })
    },
    async hasMoreToRead({ sourceId }: { sourceId: string }): Promise<boolean> {
        return await sourceRepo().existsBy({ id: sourceId, status: 'waiting' }) || documentRepo().existsBy({ sourceId, status: 'waiting' })
    },
    async markInterrupted({ sourceId }: { sourceId: string }): Promise<void> {
        await sourceRepo().update({ id: sourceId, status: 'reading' }, { status: 'failed', error: 'interrupted', nextSyncAt: tomorrow() })
    },
})

async function readWebsite({ source, isStopping, log }: ReadParams): Promise<Outcome> {
    const meaning = meaningOf({ source, log })
    const seenAddresses = new Set<string>()
    const seenTexts = new Set<string>()
    const unsure = new Set<string>()
    let read = 0
    let empty = 0
    for await (const event of websiteReader.read({ address: source.url ?? '', limit: LIBRARY_LIMITS.pagesPerWebsite })) {
        if (isStopping()) {
            return { status: 'waiting', error: null }
        }
        if (event.type === 'stopped') {
            return { status: 'failed', error: event.reason }
        }
        if (event.type === 'missed') {
            if (!event.gone) {
                unsure.add(event.url)
            }
            continue
        }
        read++
        const text = clean(event.text)
        const textHash = librarySplitter.hash(text)
        if (text.length === 0) {
            empty++
        }
        else if (!seenTexts.has(textHash)) {
            seenTexts.add(textHash)
            seenAddresses.add(event.url)
            const isFull = !await savePage({ source, url: event.url, title: clean(event.title), text, textHash })
            if (isFull) {
                return { status: 'ready', error: await meaning.finish() ?? await whyFull(source) }
            }
        }
        await sourceRepo().update({ id: source.id }, { pagesRead: read, pagesFound: Math.max(event.found, read) })
        await meaning.keepUp()
    }
    if (seenAddresses.size === 0) {
        return { status: 'failed', error: empty > 0 ? 'no_text' : 'unreachable' }
    }
    const old = await documentRepo().find({ select: ['id', 'url'], where: { sourceId: source.id } })
    const gone = old.filter((document) => isNil(document.url) || (!seenAddresses.has(document.url) && !unsure.has(document.url)))
    if (gone.length > 0) {
        await documentRepo().delete({ id: In(gone.map((document) => document.id)), sourceId: source.id })
    }
    return { status: 'ready', error: await meaning.finish() }
}

async function readNotion({ source, isStopping, log }: ReadParams): Promise<Outcome> {
    const logins = vbNotionLogins(log)
    const login = await logins.ofSource({ sourceId: source.id })
    if (isNil(login)) {
        return { status: 'failed', error: 'notion_sign_in' }
    }
    const { data: outcome, error } = await tryCatch(() => readNotionPages({ source, login, isStopping, log }))
    if (!isNil(error) && !(error instanceof NotionProblem)) {
        throw error
    }
    const current = await logins.ofSource({ sourceId: source.id })
    if (isNil(current) || current.id !== login.id || !sameRoots(current.roots, login.roots)) {
        return { status: 'waiting', error: null }
    }
    if (!isNil(outcome)) {
        return outcome
    }
    const code = error?.code ?? 'notion_unreachable'
    log.warn({ librarySource: { id: source.id, error: code } }, '[vbLibraryIndexer] Notion could not be read')
    if (code === 'notion_sign_in') {
        await documentRepo().delete({ sourceId: source.id })
    }
    return { status: 'failed', error: code === 'notion_not_understood' ? 'notion_unreachable' : code }
}

async function readNotionPages({ source, login, isStopping, log }: ReadParams & { login: VbNotionLogin }): Promise<Outcome> {
    const startedAt = now()
    const meaning = meaningOf({ source, log })
    const known = await knownItems({ sourceId: source.id })
    const seen = new Set<string>()
    const state = { isLibraryFull: false, isTooBig: false }
    const events = notionReader.readAll({ api: vbNotionLogins(log).apiFor({ login, isPatient: true }), roots: login.roots, known, limit: LIBRARY_LIMITS.pagesPerNotion })
    for await (const event of events) {
        if (isStopping()) {
            return { status: 'waiting', error: null }
        }
        if (event.type === 'full') {
            state.isTooBig = true
            continue
        }
        if (event.type === 'gone') {
            continue
        }
        seen.add(event.id)
        if (event.type === 'same') {
            await documentRepo().update({ sourceId: source.id, externalId: event.id }, { parentExternalId: event.parentId })
        }
        if (event.type === 'page' && !await saveItem({ source, item: event, wasKnown: known.has(event.id) })) {
            state.isLibraryFull = true
        }
        await sourceRepo().update({ id: source.id }, { pagesRead: seen.size, pagesFound: Math.max(event.found, seen.size) })
        await meaning.keepUp()
    }
    await documentRepo().query(REMOVE_UNSEEN_SQL, [source.id, [...seen], startedAt])
    if (seen.size === 0) {
        return { status: 'failed', error: 'notion_no_pages' }
    }
    const problem = await meaning.finish()
    return { status: 'ready', error: problem ?? (state.isLibraryFull ? await whyFull(source) : state.isTooBig ? 'notion_too_big' : null) }
}

async function readPlaces({ source, isStopping, log }: ReadParams): Promise<Outcome> {
    const logins = vbLibraryLogins(log)
    const login = await logins.ofSource({ sourceId: source.id })
    if (isNil(login)) {
        return { status: 'failed', error: `${source.kind}_sign_in` }
    }
    const { data: outcome, error } = await tryCatch(() => readPlacesOf({ source, login, isStopping, log }))
    if (!isNil(error) && !(error instanceof ServiceProblem)) {
        throw error
    }
    const current = await logins.ofSource({ sourceId: source.id })
    if (current?.id !== login.id) {
        return { status: 'waiting', error: null }
    }
    if (!isNil(outcome)) {
        return outcome
    }
    log.warn({ librarySource: { id: source.id, kind: source.kind, error: error?.code, detail: error?.detail } }, '[vbLibraryIndexer] A connected service could not be read')
    if (error?.reason === 'sign_in') {
        await documentRepo().delete({ sourceId: source.id })
    }
    return { status: 'failed', error: error?.code ?? 'interrupted' }
}

async function readPlacesOf({ source, login, isStopping, log }: ReadParams & { login: VbLibraryLogin }): Promise<Outcome> {
    const startedAt = now()
    const meaning = meaningOf({ source, log })
    const known = await knownPlaceItems({ sourceId: source.id })
    const seen = new Set<string>()
    const lost = new Set<string>()
    const state = { isLibraryFull: false, isTooBig: false }
    const reader = await vbLibraryLogins(log).readerFor({ login })
    for await (const event of reader.readAll({ known, limit: placeLimitOf(login) })) {
        if (isStopping()) {
            return { status: 'waiting', error: null }
        }
        if (event.type === 'full') {
            state.isTooBig = true
        }
        if (event.type === 'lost') {
            lost.add(event.placeId)
        }
        if (event.type !== 'item' && event.type !== 'same') {
            continue
        }
        seen.add(event.id)
        if (event.type === 'same' && known.get(event.id)?.url !== event.url) {
            await freeAddress({ sourceId: source.id, url: event.url, externalId: event.id })
            await documentRepo().update({ sourceId: source.id, externalId: event.id }, { url: event.url })
        }
        if (event.type === 'item' && !await saveItem({ source, item: { ...event, parentId: event.placeId }, wasKnown: known.has(event.id) })) {
            state.isLibraryFull = true
        }
        await sourceRepo().update({ id: source.id }, { pagesRead: seen.size, pagesFound: Math.max(event.found, seen.size) })
        await meaning.keepUp()
    }
    await documentRepo().query(REMOVE_UNSEEN_SQL, [source.id, [...seen], startedAt])
    if (seen.size === 0) {
        return { status: 'failed', error: `${source.kind}_${lost.size === login.places.length ? 'no_access' : 'no_pages'}` }
    }
    await vbLibraryLogins(log).lookedAt({ login, at: startedAt })
    const problem = await meaning.finish()
    return { status: 'ready', error: problem ?? (state.isLibraryFull ? await whyFull(source) : lost.size > 0 ? `${source.kind}_some_lost` : state.isTooBig ? `${source.kind}_too_big` : null) }
}

async function applyPlaceChange({ source, change, log }: EmbedParams & { change: PlaceChange }): Promise<void> {
    const startedAt = now()
    const login = await vbLibraryLogins(log).ofSource({ sourceId: source.id })
    if (isNil(login)) {
        return
    }
    const known = await knownPlaceItems({ sourceId: source.id })
    const reader = await vbLibraryLogins(log).readerFor({ login })
    const state = { hasNews: false, hasLost: false }
    for await (const event of reader.readChanged({ known, change, limit: Math.max(placeLimitOf(login) - known.size, 0) })) {
        if (event.type === 'item') {
            state.hasNews = true
            await saveItem({ source, item: { ...event, parentId: event.placeId }, wasKnown: known.has(event.id) })
        }
        if (event.type === 'gone') {
            await documentRepo().delete({ sourceId: source.id, externalId: event.id })
        }
        if (event.type === 'lost') {
            state.hasLost = true
            await documentRepo().delete({ sourceId: source.id, parentExternalId: event.placeId })
        }
    }
    if (state.hasNews) {
        await meaningOf({ source, log }).finish()
    }
    if (change.type === 'access' || state.hasLost) {
        await sourceRepo().update({ id: source.id, status: Not('reading') }, { status: 'waiting', error: null })
        return
    }
    if (change.type === 'recent') {
        await vbLibraryLogins(log).lookedAt({ login, at: startedAt })
    }
    await sourceRepo().update({ id: source.id, status: 'ready' }, { lastSyncedAt: now() })
}

async function knownPlaceItems({ sourceId }: { sourceId: string }): Promise<KnownPlaceItems> {
    const documents = await documentRepo().find({ select: ['id', 'externalId', 'externalType', 'parentExternalId', 'version', 'url'], where: { sourceId }, order: { created: 'ASC' } })
    return new Map(documents.flatMap((document) => isNil(document.externalId) ? [] : [[document.externalId, {
        placeId: document.parentExternalId,
        type: document.externalType,
        version: document.version,
        url: document.url,
    }]]))
}

async function freeAddress({ sourceId, url, externalId }: { sourceId: string, url: string, externalId: string }): Promise<void> {
    await documentRepo().update({ sourceId, url, externalId: Not(externalId) }, { url: null })
}

function isPlaceChange(change: NotionItemChange | PlaceChange): change is PlaceChange {
    return PlaceChange.safeParse(change).success
}

function placeLimitOf({ kind }: VbLibraryLogin): number {
    return kind === 'github' ? LIBRARY_LIMITS.pagesPerGithub : LIBRARY_LIMITS.pagesPerConfluence
}

async function saveItem({ source, item, wasKnown }: { source: VbSource, item: ReadItem, wasKnown: boolean }): Promise<boolean> {
    const title = clean(item.title)
    const text = clean(item.text)
    const textHash = librarySplitter.hash(text)
    const about = { url: item.url, parentExternalId: item.parentId, version: item.version ?? null, editedAt: item.editedAt, readAt: item.readAt }
    const known = await documentRepo().findOneBy({ sourceId: source.id, externalId: item.id })
    if (isNil(known) && wasKnown) {
        return true
    }
    if (!isNil(known) && !isNil(known.readAt) && dayjs(known.readAt).isAfter(item.readAt)) {
        return true
    }
    await freeAddress({ sourceId: source.id, url: item.url, externalId: item.id })
    if (known?.textHash === textHash && known.title === title) {
        await documentRepo().update({ id: known.id }, about)
        return true
    }
    const documentId = known?.id ?? apId()
    if (isNil(known)) {
        const { identifiers } = await documentRepo().createQueryBuilder().insert().values({
            id: documentId,
            platformId: source.platformId,
            projectId: source.projectId,
            sourceId: source.id,
            externalId: item.id,
            externalType: item.itemType,
            parentExternalId: item.parentId,
            title,
            status: 'reading',
            text: '',
        }).orIgnore().returning('id').execute()
        const isInserted = identifiers.some((row) => !isNil(row))
        if (!isInserted) {
            return saveItem({ source, item, wasKnown: true })
        }
    }
    const isSaved = await saveText({ source, documentId, title, text, textHash, about })
    if (!isSaved && isNil(known)) {
        await documentRepo().delete({ id: documentId, sourceId: source.id })
    }
    return isSaved
}

async function knownItems({ sourceId }: { sourceId: string }): Promise<KnownItems> {
    const documents = await documentRepo().find({ select: ['id', 'externalId', 'externalType', 'parentExternalId', 'editedAt'], where: { sourceId }, order: { created: 'ASC' } })
    return new Map(documents.flatMap((document) => isNil(document.externalId) ? [] : [[document.externalId, {
        type: document.externalType === 'data_source' ? 'data_source' as const : 'page' as const,
        parentId: document.parentExternalId,
        editedAt: isNil(document.editedAt) ? null : dayjs(document.editedAt).toISOString(),
    }]]))
}

function sameRoots(a: NotionRoot[], b: NotionRoot[]): boolean {
    const ids = (roots: NotionRoot[]): string => roots.map((root) => root.id).sort().join()
    return ids(a) === ids(b)
}

async function readFiles({ source, isStopping, log }: ReadParams): Promise<Outcome> {
    const meaning = meaningOf({ source, log })
    await documentRepo().update({ sourceId: source.id, status: 'reading' }, { status: 'failed', error: 'could_not_read' })
    for (;;) {
        if (isStopping()) {
            return { status: 'waiting', error: null }
        }
        const [document] = await documentRepo().find({ where: { sourceId: source.id, status: 'waiting' }, order: { created: 'ASC' }, take: 1 })
        if (isNil(document)) {
            break
        }
        await documentRepo().update({ id: document.id }, { status: 'reading' })
        const { error } = await tryCatch(() => readFile({ source, document, log }))
        if (!isNil(error)) {
            const code = error.message in FILE_PROBLEMS ? error.message : 'could_not_read'
            await documentRepo().update({ id: document.id }, { status: 'failed', error: code })
        }
        const [pagesFound, left] = await Promise.all([documentRepo().countBy({ sourceId: source.id }), documentRepo().countBy({ sourceId: source.id, status: 'waiting' })])
        await sourceRepo().update({ id: source.id }, { pagesFound, pagesRead: pagesFound - left })
        await meaning.keepUp()
    }
    const [all, ready] = await Promise.all([documentRepo().countBy({ sourceId: source.id }), documentRepo().countBy({ sourceId: source.id, status: 'ready' })])
    const problem = await meaning.finish()
    return all > 0 && ready === 0 ? { status: 'failed', error: 'no_file_worked' } : { status: 'ready', error: problem }
}

async function readFile({ source, document, log }: { source: VbSource, document: VbDocument, log: FastifyBaseLogger }): Promise<void> {
    const { data } = await fileService(log).getDataOrThrow({ projectId: source.projectId, fileId: document.fileId ?? '', type: FileType.KNOWLEDGE_BASE })
    const kind = fileReader.kindOf(document.title)
    const { data: raw, error } = await tryCatch(async () => isNil(kind) ? '' : fileReader.read({ kind, data }))
    if (!isNil(error)) {
        log.info({ error, libraryDocument: { id: document.id } }, '[vbLibraryIndexer#readFile] The file could not be opened')
        throw new Error('could_not_read')
    }
    const text = clean(raw ?? '')
    if (text.length === 0) {
        throw new Error('no_text')
    }
    const isSaved = await saveText({ source, documentId: document.id, title: document.title, text, textHash: librarySplitter.hash(text) })
    if (!isSaved) {
        throw new Error(await whyFull(source))
    }
}

async function savePage({ source, url, title, text, textHash }: { source: VbSource, url: string, title: string, text: string, textHash: string }): Promise<boolean> {
    const known = await documentRepo().findOneBy({ sourceId: source.id, url })
    if (known?.textHash === textHash && known.title === title) {
        return true
    }
    const documentId = known?.id ?? apId()
    if (isNil(known)) {
        await documentRepo().insert({ id: documentId, platformId: source.platformId, projectId: source.projectId, sourceId: source.id, title, url, status: 'reading', text: '' })
    }
    const isSaved = await saveText({ source, documentId, title, text, textHash })
    if (!isSaved && isNil(known)) {
        await documentRepo().delete({ id: documentId, sourceId: source.id })
    }
    return isSaved
}

async function isBeyondPlan({ platformId, documentId }: { platformId: string, documentId?: string }): Promise<boolean> {
    const plan = await vbPlanRules.planOf({ platformId })
    if (isNil(plan?.pages)) {
        return false
    }
    const isRead = { platformId, textHash: Not(IsNull()) }
    const isKnown = !isNil(documentId) && await documentRepo().existsBy({ ...isRead, id: documentId })
    return !isKnown && await documentRepo().countBy(isRead) >= plan.pages
}

async function whyFull({ platformId }: VbSource): Promise<'plan_full' | 'library_full'> {
    return await isBeyondPlan({ platformId }) ? 'plan_full' : 'library_full'
}

async function saveText({ source, documentId, title, text, textHash, about = {} }: SaveTextParams): Promise<boolean> {
    const pieces = librarySplitter.split({ title, text })
    const inUse = await pieceRepo().count({ where: { platformId: source.platformId, documentId: Not(documentId) } })
    if (inUse + pieces.length > LIBRARY_LIMITS.piecesPerCompany || await isBeyondPlan({ platformId: source.platformId, documentId })) {
        return false
    }
    await transaction(async (manager) => {
        const current = await documentRepo(manager).findOne({ select: ['id', 'readAt'], where: { id: documentId }, lock: { mode: 'pessimistic_write' } })
        const isOutdated = !isNil(current?.readAt) && !isNil(about.readAt) && dayjs(current.readAt).isAfter(about.readAt)
        if (isNil(current) || isOutdated) {
            return
        }
        const repo = pieceRepo(manager)
        const old = await repo.find({ select: ['id', 'hash', 'position'], where: { documentId } })
        const reusable = new Map(old.map((piece) => [piece.hash, piece]))
        const kept = new Set<string>()
        const added: PieceRow[] = []
        for (const [position, piece] of pieces.entries()) {
            const same = reusable.get(piece.hash)
            if (isNil(same) || kept.has(same.id)) {
                added.push({ id: apId(), platformId: source.platformId, projectId: source.projectId, sourceId: source.id, documentId, position, ...piece })
                continue
            }
            kept.add(same.id)
            if (same.position !== position) {
                await repo.update({ id: same.id }, { position })
            }
        }
        const removed = old.filter((piece) => !kept.has(piece.id)).map((piece) => piece.id)
        if (removed.length > 0) {
            await repo.delete({ id: In(removed) })
        }
        for (let start = 0; start < added.length; start += INSERT_GROUP) {
            await repo.insert(added.slice(start, start + INSERT_GROUP))
        }
        await documentRepo(manager).update({ id: documentId }, { ...about, title, text, textHash, status: 'ready', error: null })
    })
    return true
}

function meaningOf({ source, log }: EmbedParams): { keepUp: () => Promise<void>, finish: () => Promise<string | null> } {
    const state = { isBroken: false }
    return {
        async keepUp() {
            const model = await vbLibraryEmbedder.model()
            if (isNil(model) || state.isBroken) {
                return
            }
            const { error } = await tryCatch(() => embedAll({ source, model, onlyFullGroups: true, log }))
            state.isBroken = !isNil(error)
        },
        async finish() {
            const model = await vbLibraryEmbedder.model()
            if (isNil(model)) {
                return null
            }
            const { error } = await tryCatch(() => embedAll({ source, model, onlyFullGroups: false, log }))
            if (isNil(error)) {
                await sourceRepo().update({ id: source.id }, { embeddedWith: model })
                return null
            }
            log.warn({ error, librarySource: { id: source.id } }, '[vbLibraryIndexer] Could not prepare search by meaning')
            return error instanceof AiLimitReachedError ? AI_LIMIT_REACHED : 'meaning_unavailable'
        },
    }
}

async function embedAll({ source, model, onlyFullGroups, log }: EmbedParams & { model: string, onlyFullGroups: boolean }): Promise<void> {
    for (;;) {
        const pieces = await vbLibraryVectors.missing({ sourceId: source.id, model, limit: EMBED_GROUP })
        if (pieces.length === 0 || (onlyFullGroups && pieces.length < EMBED_GROUP)) {
            return
        }
        const embeddings = await vbLibraryEmbedder.embed({
            texts: pieces.map((piece) => `${piece.heading}\n\n${piece.content}`),
            reader: { platformId: source.platformId, projectId: source.projectId },
            log,
        })
        await vbLibraryVectors.save({ model, rows: pieces.map((piece, index) => ({ pieceId: piece.id, embedding: embeddings[index] })) })
    }
}

async function finish({ source, outcome, log }: { source: VbSource, outcome: Outcome, log: FastifyBaseLogger }): Promise<void> {
    const isRead = outcome.status === 'ready'
    const isDone = isRead && isNil(outcome.error)
    await sourceRepo().update({ id: source.id }, {
        status: outcome.status,
        error: outcome.error,
        ...(isRead ? { lastSyncedAt: now() } : {}),
        nextSyncAt: outcome.status === 'waiting' ? now() : outcome.error?.endsWith('_unreachable') === true ? inAnHour() : isDone || source.refresh === 'never' ? nextSync(source.refresh) : tomorrow(),
    })
    log.info({ librarySource: { id: source.id, kind: source.kind, status: outcome.status, error: outcome.error } }, '[vbLibraryIndexer] Finished reading a source')
}

function clean(text: string): string {
    return sanitizeObjectForPostgresql(text).trim().slice(0, LIBRARY_LIMITS.textPerDocument)
}

function nextSync(refresh: LibraryRefresh): string | null {
    switch (refresh) {
        case 'daily':
            return tomorrow()
        case 'weekly':
            return dayjs().add(7, 'day').toISOString()
        case 'never':
            return null
    }
}

function tomorrow(): string {
    return dayjs().add(1, 'day').toISOString()
}

function inAnHour(): string {
    return dayjs().add(1, 'hour').toISOString()
}

function now(): string {
    return dayjs().toISOString()
}

const READERS: Record<LibraryKind, (params: ReadParams) => Promise<Outcome>> = { website: readWebsite, files: readFiles, notion: readNotion, github: readPlaces, confluence: readPlaces }
const EMBED_GROUP = 100
const INSERT_GROUP = 100
const FILE_PROBLEMS = { no_text: true, library_full: true, plan_full: true, could_not_read: true }

const REMOVE_BRANCH_SQL = `
    WITH RECURSIVE "branch" AS (
        SELECT "externalId" FROM "vb_document" WHERE "sourceId" = $1 AND "externalId" = $2
        UNION
        SELECT "child"."externalId" FROM "vb_document" "child" JOIN "branch" ON "child"."parentExternalId" = "branch"."externalId" WHERE "child"."sourceId" = $1
    )
    DELETE FROM "vb_document" WHERE "sourceId" = $1 AND "externalId" IN (SELECT "externalId" FROM "branch")
`
const REMOVE_UNSEEN_SQL = `
    DELETE FROM "vb_document"
    WHERE "sourceId" = $1 AND "externalId" <> ALL($2::text[]) AND "created" < $3 AND ("readAt" IS NULL OR "readAt" < $3)
`

type Outcome = {
    status: 'ready' | 'failed' | 'waiting'
    error: string | null
}

type EmbedParams = {
    source: VbSource
    log: FastifyBaseLogger
}

type ReadParams = EmbedParams & { isStopping: () => boolean }

type SaveTextParams = {
    source: VbSource
    documentId: string
    title: string
    text: string
    textHash: string
    about?: { url?: string, parentExternalId?: string, version?: string | null, editedAt?: string | null, readAt?: string }
}

type ReadItem = {
    id: string
    itemType: string
    parentId: string
    title: string
    text: string
    url: string
    version?: string
    editedAt: string | null
    readAt: string
}

type PieceRow = {
    id: string
    platformId: string
    projectId: string
    sourceId: string
    documentId: string
    position: number
    heading: string
    content: string
    hash: string
}
