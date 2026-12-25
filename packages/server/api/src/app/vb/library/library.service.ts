import { ActivepiecesError, apId, ErrorCode, isNil, tryCatch } from '@activepieces/core-utils'
import { FileCompression, FileType } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { IsNull, Not } from 'typeorm'
import { z } from 'zod'
import { repoFactory } from '../../core/db/repo-factory'
import { transaction } from '../../core/db/transaction'
import { fileService } from '../../file/file.service'
import { ConnectedKind, VbLibraryLogin } from './connections/connection-types'
import { vbLibraryLogins } from './connections/library-login.service'
import { vbLibraryQueue } from './library-queue'
import { LIBRARY_LIMITS } from './library-settings'
import { DocumentView, LibraryKind, LibraryReader, LibraryRefresh, LibraryScope, SourceView, VbSource } from './library-types'
import { VbDocumentEntity, VbSourceEntity } from './library.entity'
import { vbNotionLogins } from './notion/notion-login.service'
import { VbNotionLogin } from './notion/notion-types'
import { fileReader } from './readers/file-reader'
import { pageFetcher } from './readers/page-fetcher'

const sourceRepo = repoFactory(VbSourceEntity)
const documentRepo = repoFactory(VbDocumentEntity)

export const vbLibraryService = (log: FastifyBaseLogger) => ({
    async list({ platformId, projectId }: LibraryReader): Promise<SourceView[]> {
        const sources = await sourceRepo().find({
            where: [{ platformId, projectId }, { platformId, scope: 'company' }],
            order: { created: 'DESC' },
        })
        return viewsOf({ sources, projectId })
    },
    async getOrThrow({ id, projectId }: OwnSource): Promise<VbSource> {
        const source = await sourceRepo().findOneBy({ id, projectId })
        if (isNil(source)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'library_source', entityId: id } })
        }
        return source
    },
    async view({ id, projectId }: OwnSource): Promise<SourceView> {
        const [view] = await viewsOf({ sources: [await this.getOrThrow({ id, projectId })], projectId })
        return view
    },
    async addWebsite({ reader, userId, address, scope, refresh }: AddWebsiteParams): Promise<SourceView> {
        const url = pageFetcher.urlOf({ address: /^[a-z][a-z0-9+.-]*:\/\//i.test(address) ? address : `https://${address}` })
        if (isNil(url) || !url.hostname.includes('.') || url.username.length > 0) {
            throw problem('bad_address')
        }
        url.hash = ''
        await assertRoom(reader)
        const taken = await sourceRepo().existsBy({ projectId: reader.projectId, kind: 'website', url: url.toString() })
        if (taken) {
            throw problem('already_added')
        }
        const id = apId()
        await sourceRepo().insert({ ...newSource({ reader, userId, scope }), id, kind: 'website', url: url.toString(), name: nameOf(url), refresh })
        await vbLibraryQueue(log).add({ sourceId: id })
        return this.view({ id, projectId: reader.projectId })
    },
    async addFileSource({ reader, userId, name, scope }: AddFilesParams): Promise<SourceView> {
        await assertRoom(reader)
        const id = apId()
        await sourceRepo().insert({ ...newSource({ reader, userId, scope }), id, kind: 'files', url: null, name, refresh: 'never' })
        return this.view({ id, projectId: reader.projectId })
    },
    async addNotion({ reader, userId, loginId, pageIds, name, scope }: AddNotionParams): Promise<SourceView> {
        await assertRoom(reader)
        const logins = vbNotionLogins(log)
        const login = await logins.unfinishedOrThrow({ id: loginId, projectId: reader.projectId, userId })
        const roots = await logins.rootsFrom({ login, pageIds })
        const id = apId()
        await transaction(async (manager) => {
            await sourceRepo(manager).insert({ ...newSource({ reader, userId, scope }), id, kind: 'notion', url: null, name, refresh: 'daily' })
            await logins.attach({ login, sourceId: id, roots, manager })
        })
        await vbLibraryQueue(log).add({ sourceId: id })
        return this.view({ id, projectId: reader.projectId })
    },
    async changeNotion({ id, projectId, userId, loginId, pageIds }: OwnSource & { userId: string, loginId?: string, pageIds: string[] }): Promise<SourceView> {
        const logins = vbNotionLogins(log)
        const current = await this.notionLoginOrThrow({ id, projectId })
        const login = isNil(loginId)
            ? await logins.ofSourceAndUserOrThrow({ sourceId: id, userId })
            : await logins.unfinishedOrThrow({ id: loginId, projectId, userId })
        if (login.workspaceId !== current.workspaceId) {
            throw problem('notion_other_workspace')
        }
        const roots = await logins.rootsFrom({ login: { ...login, roots: current.userId === userId ? current.roots : [] }, pageIds })
        await transaction(async (manager) => {
            await logins.attach({ login, sourceId: id, roots, manager })
            await manager.query(KEEP_ONLY_BRANCHES_SQL, [id, roots.map((root) => root.id)])
            await sourceRepo(manager).update({ id, status: Not('reading') }, { status: 'waiting', error: null })
        })
        await vbLibraryQueue(log).add({ sourceId: id })
        return this.view({ id, projectId })
    },
    async notionLoginOrThrow({ id, projectId }: OwnSource): Promise<VbNotionLogin> {
        await this.getOrThrow({ id, projectId })
        const login = await vbNotionLogins(log).ofSource({ sourceId: id })
        if (isNil(login)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'library_source', entityId: id } })
        }
        return login
    },
    async addConnected({ reader, userId, kind, loginId, placeIds, name, scope }: AddConnectedParams): Promise<SourceView> {
        await assertRoom(reader)
        const logins = vbLibraryLogins(log)
        const login = await logins.unfinishedOrThrow({ id: loginId, projectId: reader.projectId, userId, kind })
        const places = await logins.chosenFrom({ login, placeIds })
        const id = apId()
        await transaction(async (manager) => {
            await sourceRepo(manager).insert({ ...newSource({ reader, userId, scope }), id, kind, url: null, name, refresh: 'daily' })
            await logins.attach({ login, sourceId: id, places, manager })
        })
        await vbLibraryQueue(log).add({ sourceId: id })
        return this.view({ id, projectId: reader.projectId })
    },
    async changeConnected({ id, projectId, userId, loginId, placeIds }: OwnSource & { userId: string, loginId: string, placeIds: string[] }): Promise<SourceView> {
        const logins = vbLibraryLogins(log)
        const { kind } = await this.connectionOrThrow({ id, projectId })
        const login = await logins.unfinishedOrThrow({ id: loginId, projectId, userId, kind })
        const places = await logins.chosenFrom({ login, placeIds })
        await transaction(async (manager) => {
            await logins.attach({ login, sourceId: id, places, manager })
            await manager.query(KEEP_ONLY_PLACES_SQL, [id, places.map((place) => place.id)])
            await sourceRepo(manager).update({ id, status: Not('reading') }, { status: 'waiting', error: null })
        })
        await vbLibraryQueue(log).add({ sourceId: id })
        return this.view({ id, projectId })
    },
    async connectionOrThrow({ id, projectId }: OwnSource): Promise<VbLibraryLogin> {
        await this.getOrThrow({ id, projectId })
        const login = await vbLibraryLogins(log).ofSource({ sourceId: id })
        if (isNil(login)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'library_source', entityId: id } })
        }
        return login
    },
    async addFile({ id, projectId, fileName, data }: OwnSource & { fileName: string, data: Buffer }): Promise<SourceView> {
        const source = await this.getOrThrow({ id, projectId })
        if (source.kind !== 'files') {
            throw problem('not_a_file_source')
        }
        const kind = fileReader.kindOf(fileName)
        if (isNil(kind)) {
            throw problem('wrong_file_type')
        }
        if (data.length > LIBRARY_LIMITS.fileBytes) {
            throw problem('file_too_big')
        }
        if (data.length === 0 || !fileReader.looksRight({ kind, data })) {
            throw problem('could_not_read')
        }
        if (await documentRepo().countBy({ sourceId: id }) >= LIBRARY_LIMITS.filesPerSource) {
            throw problem('too_many_files')
        }
        const file = await fileService(log).save({
            projectId,
            platformId: source.platformId,
            data,
            size: data.length,
            type: FileType.KNOWLEDGE_BASE,
            compression: FileCompression.NONE,
            fileName,
        })
        const { error } = await tryCatch(() => documentRepo().insert({ id: apId(), platformId: source.platformId, projectId, sourceId: id, title: fileName, fileId: file.id, status: 'waiting', text: '' }))
        if (!isNil(error)) {
            await fileService(log).delete({ projectId, fileId: file.id })
            throw error
        }
        await sourceRepo().update({ id }, { status: 'waiting', error: null })
        await vbLibraryQueue(log).add({ sourceId: id })
        return this.view({ id, projectId })
    },
    async update({ id, projectId, change }: OwnSource & { change: { name?: string, scope?: LibraryScope, refresh?: LibraryRefresh } }): Promise<SourceView> {
        const source = await this.getOrThrow({ id, projectId })
        const refresh = FIXED_REFRESH[source.kind] ?? change.refresh ?? source.refresh
        await sourceRepo().update({ id, projectId }, {
            name: change.name ?? source.name,
            scope: change.scope ?? source.scope,
            refresh,
            ...(refresh === source.refresh ? {} : { nextSyncAt: refresh === 'never' ? null : dayjs().add(refresh === 'daily' ? 1 : 7, 'day').toISOString() }),
        })
        return this.view({ id, projectId })
    },
    async readAgain({ id, projectId }: OwnSource): Promise<SourceView> {
        const source = await this.getOrThrow({ id, projectId })
        if (source.status !== 'reading') {
            await documentRepo().update({ sourceId: id, editedAt: Not(IsNull()) }, { editedAt: null })
            await documentRepo().update({ sourceId: id, version: Not(IsNull()) }, { version: null })
            await documentRepo().update({ sourceId: id, status: 'failed', fileId: Not(IsNull()) }, { status: 'waiting', error: null })
            await sourceRepo().update({ id, projectId }, { status: 'waiting', error: null })
            await vbLibraryQueue(log).add({ sourceId: id })
        }
        return this.view({ id, projectId })
    },
    async remove({ id, projectId }: OwnSource): Promise<void> {
        await this.getOrThrow({ id, projectId })
        await deleteFiles({ where: { sourceId: id, projectId }, log })
        await sourceRepo().delete({ id, projectId })
        log.info({ librarySource: { id } }, '[vbLibraryService#remove] Removed a source with everything read from it')
    },
    async listDocuments({ id, projectId }: OwnSource): Promise<DocumentView[]> {
        await this.getOrThrow({ id, projectId })
        return documentRepo().find({
            select: ['id', 'title', 'url', 'fileId', 'status', 'error', 'updated'],
            where: { sourceId: id, projectId },
            order: { title: 'ASC' },
        })
    },
    async removeFile({ id, projectId, documentId }: OwnSource & { documentId: string }): Promise<void> {
        const document = await documentRepo().findOneBy({ id: documentId, sourceId: id, projectId })
        if (isNil(document?.fileId)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'library_file', entityId: documentId } })
        }
        await fileService(log).delete({ projectId, fileId: document.fileId })
        await documentRepo().delete({ id: documentId, projectId })
    },
    async removeProjectFiles({ projectId }: { projectId: string }): Promise<void> {
        await deleteFiles({ where: { projectId }, log })
    },
})

async function viewsOf({ sources, projectId }: { sources: VbSource[], projectId: string }): Promise<SourceView[]> {
    const counts = CountRows.parse(await documentRepo().query(COUNTS_SQL, [sources.map((source) => source.id)]))
    const bySource = new Map(counts.map((count) => [count.sourceId, count]))
    return sources.map((source) => SourceView.parse({
        ...source,
        pages: bySource.get(source.id)?.pages ?? 0,
        failedPages: bySource.get(source.id)?.failed ?? 0,
        canChange: source.projectId === projectId,
    }))
}

async function assertRoom({ projectId }: LibraryReader): Promise<void> {
    if (await sourceRepo().countBy({ projectId }) >= LIBRARY_LIMITS.sourcesPerProject) {
        throw problem('too_many_sources')
    }
}

async function deleteFiles({ where, log }: { where: { projectId: string, sourceId?: string }, log: FastifyBaseLogger }): Promise<void> {
    const documents = await documentRepo().find({ select: ['fileId'], where: { ...where, fileId: Not(IsNull()) } })
    for (const { fileId } of documents) {
        if (!isNil(fileId)) {
            await fileService(log).delete({ projectId: where.projectId, fileId })
        }
    }
}

function newSource({ reader, userId, scope }: { reader: LibraryReader, userId: string, scope: LibraryScope }) {
    return { ...reader, addedByUserId: userId, scope, status: 'waiting' as const }
}

function nameOf(url: URL): string {
    const path = url.pathname.replace(/\/+$/, '')
    return `${url.hostname.replace(/^www\./, '')}${path}`
}

function problem(code: string): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: code } })
}

const FIXED_REFRESH: Partial<Record<LibraryKind, LibraryRefresh>> = { files: 'never', notion: 'daily', github: 'daily', confluence: 'daily' }
const KEEP_ONLY_BRANCHES_SQL = `
    WITH RECURSIVE "kept" AS (
        SELECT "externalId" FROM "vb_document" WHERE "sourceId" = $1 AND "externalId" = ANY($2::text[])
        UNION
        SELECT "child"."externalId" FROM "vb_document" "child" JOIN "kept" ON "child"."parentExternalId" = "kept"."externalId" WHERE "child"."sourceId" = $1
    )
    DELETE FROM "vb_document" WHERE "sourceId" = $1 AND "externalId" NOT IN (SELECT "externalId" FROM "kept")
`
const KEEP_ONLY_PLACES_SQL = 'DELETE FROM "vb_document" WHERE "sourceId" = $1 AND "parentExternalId" <> ALL($2::text[])'
const CountRows = z.array(z.object({ sourceId: z.string(), pages: z.coerce.number(), failed: z.coerce.number() }))
const COUNTS_SQL = `
    SELECT "sourceId", COUNT(*) FILTER (WHERE "status" = 'ready') AS "pages", COUNT(*) FILTER (WHERE "status" = 'failed') AS "failed"
    FROM "vb_document" WHERE "sourceId" = ANY($1) GROUP BY "sourceId"
`

type OwnSource = {
    id: string
    projectId: string
}

type AddWebsiteParams = {
    reader: LibraryReader
    userId: string
    address: string
    scope: LibraryScope
    refresh: LibraryRefresh
}

type AddNotionParams = {
    reader: LibraryReader
    userId: string
    loginId: string
    pageIds: string[]
    name: string
    scope: LibraryScope
}

type AddConnectedParams = {
    reader: LibraryReader
    userId: string
    kind: ConnectedKind
    loginId: string
    placeIds: string[]
    name: string
    scope: LibraryScope
}

type AddFilesParams = {
    reader: LibraryReader
    userId: string
    name: string
    scope: LibraryScope
}
