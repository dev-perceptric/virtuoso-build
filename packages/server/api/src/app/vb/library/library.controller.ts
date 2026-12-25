import { ActivepiecesError, ApMultipartFile, ErrorCode, isNil, Permission } from '@activepieces/core-utils'
import { FileType, PrincipalType } from '@activepieces/shared'
import contentDisposition from 'content-disposition'
import { FastifyBaseLogger } from 'fastify'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { ProjectResourceType } from '../../core/security/authorization/common'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { fileService } from '../../file/file.service'
import { attachMultipartFieldsToBody } from '../../helper/multipart-body'
import { userService } from '../../user/user-service'
import { vbAppLoginService } from '../app-logins/app-login.service'
import { ATLASSIAN_HOST, CONFLUENCE_SCOPES } from './confluence/confluence-api'
import { ConnectedKind, LibraryConnection, PlaceChoices } from './connections/connection-types'
import { vbLibraryLogins } from './connections/library-login.service'
import { vbGithubApps } from './github/github-app.service'
import { vbGithubController } from './github/github.controller'
import { vbLibraryEmbedder } from './library-embedder'
import { vbLibrarySearch } from './library-search'
import { vbLibrarySettings } from './library-settings'
import { DocumentView, LibraryKind, LibraryMatch, LibraryPassage, LibraryRefresh, LibraryScope, SourceView } from './library-types'
import { VbSourceEntity } from './library.entity'
import { vbLibraryService } from './library.service'
import { vbNotionLogins } from './notion/notion-login.service'
import { NOTION_HOST, NotionChoices, NotionConnection } from './notion/notion-types'
import { vbNotionController } from './notion/notion.controller'

export const vbLibraryController: FastifyPluginAsyncZod = async (app) => {
    app.get('/status', StatusRequest, async (req) => {
        const platformId = req.principal.platform.id
        const isOn = (kind: LibraryKind): boolean => vbLibrarySettings.kindEnabledFor({ kind, platformId })
        const [notion, atlassian, github] = await Promise.all([
            isOn('notion') ? vbAppLoginService(req.log).activeAt({ host: NOTION_HOST }) : null,
            isOn('confluence') ? vbAppLoginService(req.log).activeAt({ host: ATLASSIAN_HOST }) : null,
            isOn('github') ? vbGithubApps(req.log).active() : null,
        ])
        return {
            enabled: vbLibrarySettings.enabledFor(platformId),
            findsMeaning: !isNil(await vbLibraryEmbedder.model()),
            notion: isNil(notion) ? null : { clientId: notion.clientId, isLive: notion.isListening },
            confluence: isNil(atlassian) ? null : { clientId: atlassian.clientId, scope: CONFLUENCE_SCOPES.join(' ') },
            github: isNil(github) ? null : { clientId: github.clientId, installAddress: `${vbGithubApps(req.log).addressOf(github)}/installations/new`, isLive: !isNil(github.lastEventAt) },
        }
    })

    await app.register(librarySources)
    await app.register(vbNotionController, { prefix: '/notion' })
    await app.register(vbGithubController, { prefix: '/github' })
}

const librarySources: FastifyPluginAsyncZod = async (app) => {
    app.addHook('preHandler', async (req) => {
        if (!('platform' in req.principal) || !vbLibrarySettings.enabledFor(req.principal.platform.id)) {
            throw new ActivepiecesError({ code: ErrorCode.FEATURE_DISABLED, params: { message: 'Knowledge is off' } })
        }
    })

    app.get('/sources', ListRequest, async (req) => {
        return vbLibraryService(req.log).list({ platformId: req.principal.platform.id, projectId: req.query.projectId })
    })

    app.post('/sources/website', AddWebsiteRequest, async (req, reply) => {
        const { projectId, url, scope, refresh } = req.body
        await assertMayShare({ scope, userId: req.principal.id, log: req.log })
        const source = await vbLibraryService(req.log).addWebsite({ reader: { platformId: req.principal.platform.id, projectId }, userId: req.principal.id, address: url, scope, refresh })
        return reply.status(StatusCodes.CREATED).send(source)
    })

    app.post('/sources/notion', AddNotionRequest, async (req, reply) => {
        const { projectId, loginId, pageIds, name, scope } = req.body
        assertNotion({ platformId: req.principal.platform.id })
        await assertMayShare({ scope, userId: req.principal.id, log: req.log })
        const source = await vbLibraryService(req.log).addNotion({ reader: { platformId: req.principal.platform.id, projectId }, userId: req.principal.id, loginId, pageIds, name, scope })
        return reply.status(StatusCodes.CREATED).send(source)
    })

    app.post('/notion/connect', ConnectNotionRequest, async (req) => {
        const { projectId, code } = req.body
        assertNotion({ platformId: req.principal.platform.id })
        const id = await vbNotionLogins(req.log).connect({ reader: { platformId: req.principal.platform.id, projectId }, userId: req.principal.id, code })
        return { id }
    })

    app.post('/notion/choices', NotionChoicesRequest, async (req) => {
        assertNotion({ platformId: req.principal.platform.id })
        const logins = vbNotionLogins(req.log)
        const login = await logins.unfinishedOrThrow({ id: req.body.loginId, projectId: req.body.projectId, userId: req.principal.id })
        return logins.choices({ login })
    })

    app.get('/sources/:id/notion', NotionConnectionRequest, async (req) => {
        const login = await vbLibraryService(req.log).notionLoginOrThrow({ id: req.params.id, projectId: req.projectId })
        return vbNotionLogins(req.log).viewOf({ login, userId: req.principal.id })
    })

    app.post('/sources/:id/notion/choices', OwnNotionChoicesRequest, async (req) => {
        await vbLibraryService(req.log).notionLoginOrThrow({ id: req.params.id, projectId: req.projectId })
        const logins = vbNotionLogins(req.log)
        return logins.choices({ login: await logins.ofSourceAndUserOrThrow({ sourceId: req.params.id, userId: req.principal.id }) })
    })

    app.post('/sources/:id/notion', ChangeNotionRequest, async (req) => {
        return vbLibraryService(req.log).changeNotion({ id: req.params.id, projectId: req.projectId, userId: req.principal.id, ...req.body })
    })

    app.post('/connections', ConnectRequest, async (req) => {
        const { projectId, kind, code } = req.body
        assertKind({ kind, platformId: req.principal.platform.id })
        const id = await vbLibraryLogins(req.log).connect({ reader: { platformId: req.principal.platform.id, projectId }, userId: req.principal.id, kind, code })
        return { id }
    })

    app.post('/connections/choices', PlaceChoicesRequest, async (req) => {
        const { projectId, kind, loginId, sourceId } = req.body
        assertKind({ kind, platformId: req.principal.platform.id })
        const logins = vbLibraryLogins(req.log)
        const login = await logins.unfinishedOrThrow({ id: loginId, projectId, userId: req.principal.id, kind })
        const current = isNil(sourceId) ? null : await vbLibraryService(req.log).connectionOrThrow({ id: sourceId, projectId })
        return logins.choices({ login, chosen: current?.places ?? [] })
    })

    app.post('/sources/connected', AddConnectedRequest, async (req, reply) => {
        const { projectId, scope, ...rest } = req.body
        assertKind({ kind: rest.kind, platformId: req.principal.platform.id })
        await assertMayShare({ scope, userId: req.principal.id, log: req.log })
        const source = await vbLibraryService(req.log).addConnected({ reader: { platformId: req.principal.platform.id, projectId }, userId: req.principal.id, scope, ...rest })
        return reply.status(StatusCodes.CREATED).send(source)
    })

    app.get('/sources/:id/connection', ConnectionRequest, async (req) => {
        const login = await vbLibraryService(req.log).connectionOrThrow({ id: req.params.id, projectId: req.projectId })
        return vbLibraryLogins(req.log).viewOf({ login })
    })

    app.post('/sources/:id/connection', ChangeConnectedRequest, async (req) => {
        const service = vbLibraryService(req.log)
        const { kind } = await service.connectionOrThrow({ id: req.params.id, projectId: req.projectId })
        assertKind({ kind, platformId: req.principal.platform.id })
        return service.changeConnected({ id: req.params.id, projectId: req.projectId, userId: req.principal.id, ...req.body })
    })

    app.post('/sources/files', AddFilesRequest, async (req, reply) => {
        const { projectId, name, scope } = req.body
        await assertMayShare({ scope, userId: req.principal.id, log: req.log })
        const source = await vbLibraryService(req.log).addFileSource({ reader: { platformId: req.principal.platform.id, projectId }, userId: req.principal.id, name, scope })
        return reply.status(StatusCodes.CREATED).send(source)
    })

    app.post('/sources/:id/files', UploadRequest, async (req, reply) => {
        const { filename, data } = req.body.file
        if (!Buffer.isBuffer(data)) {
            throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'could_not_read' } })
        }
        const source = await vbLibraryService(req.log).addFile({ id: req.params.id, projectId: req.projectId, fileName: filename.slice(-MAX_FILE_NAME), data })
        return reply.status(StatusCodes.CREATED).send(source)
    })

    app.post('/sources/:id', UpdateRequest, async (req) => {
        const service = vbLibraryService(req.log)
        const { scope } = await service.getOrThrow({ id: req.params.id, projectId: req.projectId })
        if (!isNil(req.body.scope) && req.body.scope !== scope) {
            await assertMayShare({ scope: 'company', userId: req.principal.id, log: req.log })
        }
        return service.update({ id: req.params.id, projectId: req.projectId, change: req.body })
    })

    app.post('/sources/:id/read-again', WriteSourceRequest, async (req) => {
        return vbLibraryService(req.log).readAgain({ id: req.params.id, projectId: req.projectId })
    })

    app.delete('/sources/:id', RemoveRequest, async (req, reply) => {
        await vbLibraryService(req.log).remove({ id: req.params.id, projectId: req.projectId })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })

    app.get('/sources/:id/documents', ListDocumentsRequest, async (req) => {
        return vbLibraryService(req.log).listDocuments({ id: req.params.id, projectId: req.projectId })
    })

    app.delete('/sources/:id/documents/:documentId', RemoveFileRequest, async (req, reply) => {
        await vbLibraryService(req.log).removeFile({ id: req.params.id, projectId: req.projectId, documentId: req.params.documentId })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })

    app.post('/find', FindRequest, async (req) => {
        return vbLibrarySearch(req.log).find({ query: req.body.query, reader: { platformId: req.principal.platform.id, projectId: req.body.projectId } })
    })

    app.get('/documents/:id/passage', PassageRequest, async (req) => {
        return vbLibrarySearch(req.log).passage({
            documentId: req.params.id,
            pieceId: req.query.pieceId ?? null,
            reader: { platformId: req.principal.platform.id, projectId: req.query.projectId },
        })
    })

    app.get('/documents/:id/file', DownloadRequest, async (req, reply) => {
        const { fileId, projectId, title } = await vbLibrarySearch(req.log).fileOf({ documentId: req.params.id, reader: { platformId: req.principal.platform.id, projectId: req.query.projectId } })
        const { data } = await fileService(req.log).getDataOrThrow({ projectId, fileId, type: FileType.KNOWLEDGE_BASE })
        return reply
            .type('application/octet-stream')
            .header('Content-Disposition', contentDisposition(title, { type: 'attachment' }))
            .send(data)
    })
}

function assertNotion({ platformId }: { platformId: string }): void {
    if (!vbLibrarySettings.notionEnabledFor(platformId)) {
        throw new ActivepiecesError({ code: ErrorCode.FEATURE_DISABLED, params: { message: 'Notion is off' } })
    }
}

function assertKind({ kind, platformId }: { kind: ConnectedKind, platformId: string }): void {
    if (!vbLibrarySettings.kindEnabledFor({ kind, platformId })) {
        throw new ActivepiecesError({ code: ErrorCode.FEATURE_DISABLED, params: { message: `${kind} is off` } })
    }
}

async function assertMayShare({ scope, userId, log }: { scope: LibraryScope, userId: string, log: FastifyBaseLogger }): Promise<void> {
    if (scope === 'team') {
        return
    }
    const service = userService(log)
    if (!service.isUserPrivileged(await service.getOneOrFail({ id: userId }))) {
        throw new ActivepiecesError({ code: ErrorCode.AUTHORIZATION, params: { message: 'Only a platform admin can share a source with the whole company' } })
    }
}

const MAX_FILE_NAME = 200
const MAX_CHOSEN_PAGES = 500
const USER = [PrincipalType.USER] as const
const sourceTable = { type: ProjectResourceType.TABLE, tableName: VbSourceEntity } as const
const read = Permission.READ_KNOWLEDGE_BASE
const write = Permission.WRITE_KNOWLEDGE_BASE
const readFromQuery = { security: securityAccess.project(USER, read, { type: ProjectResourceType.QUERY }) }
const readFromBody = { security: securityAccess.project(USER, read, { type: ProjectResourceType.BODY }) }
const writeFromBody = { security: securityAccess.project(USER, write, { type: ProjectResourceType.BODY }) }
const readOwn = { security: securityAccess.project(USER, read, sourceTable) }
const writeOwn = { security: securityAccess.project(USER, write, sourceTable) }
const IdParams = z.object({ id: z.string() })
const DocumentParams = z.object({ id: z.string(), documentId: z.string() })
const ProjectQuery = z.object({ projectId: z.string() })
const SourceName = z.string().trim().min(1).max(100)
const PlaceIds = z.array(z.string().min(1).max(200)).min(1).max(MAX_CHOSEN_PAGES)
const PageIds = z.array(z.uuid()).min(1).max(MAX_CHOSEN_PAGES)

const StatusRequest = {
    config: { security: securityAccess.publicPlatform(USER) },
    schema: {
        response: {
            [StatusCodes.OK]: z.object({
                enabled: z.boolean(),
                findsMeaning: z.boolean(),
                notion: z.object({ clientId: z.string(), isLive: z.boolean() }).nullable(),
                confluence: z.object({ clientId: z.string(), scope: z.string() }).nullable(),
                github: z.object({ clientId: z.string(), installAddress: z.string(), isLive: z.boolean() }).nullable(),
            }),
        },
    },
}

const ListRequest = {
    config: readFromQuery,
    schema: { querystring: ProjectQuery, response: { [StatusCodes.OK]: z.array(SourceView) } },
}

const AddWebsiteRequest = {
    config: writeFromBody,
    schema: {
        body: z.object({
            projectId: z.string(),
            url: z.string().trim().min(1).max(2000),
            scope: LibraryScope,
            refresh: LibraryRefresh,
        }),
        response: { [StatusCodes.CREATED]: SourceView },
    },
}

const AddNotionRequest = {
    config: writeFromBody,
    schema: {
        body: z.object({ projectId: z.string(), loginId: z.string(), pageIds: PageIds, name: SourceName, scope: LibraryScope }),
        response: { [StatusCodes.CREATED]: SourceView },
    },
}

const ConnectNotionRequest = {
    config: writeFromBody,
    schema: {
        body: z.object({ projectId: z.string(), code: z.string().min(1).max(2000) }),
        response: { [StatusCodes.OK]: z.object({ id: z.string() }) },
    },
}

const NotionChoicesRequest = {
    config: writeFromBody,
    schema: {
        body: z.object({ projectId: z.string(), loginId: z.string() }),
        response: { [StatusCodes.OK]: NotionChoices },
    },
}

const NotionConnectionRequest = {
    config: writeOwn,
    schema: { params: IdParams, response: { [StatusCodes.OK]: NotionConnection } },
}

const OwnNotionChoicesRequest = {
    config: writeOwn,
    schema: { params: IdParams, response: { [StatusCodes.OK]: NotionChoices } },
}

const ChangeNotionRequest = {
    config: writeOwn,
    schema: {
        params: IdParams,
        body: z.object({ loginId: z.string().optional(), pageIds: PageIds }),
        response: { [StatusCodes.OK]: SourceView },
    },
}

const ConnectRequest = {
    config: writeFromBody,
    schema: {
        body: z.object({ projectId: z.string(), kind: ConnectedKind, code: z.string().min(1).max(5000) }),
        response: { [StatusCodes.OK]: z.object({ id: z.string() }) },
    },
}

const PlaceChoicesRequest = {
    config: writeFromBody,
    schema: {
        body: z.object({ projectId: z.string(), kind: ConnectedKind, loginId: z.string(), sourceId: z.string().optional() }),
        response: { [StatusCodes.OK]: PlaceChoices },
    },
}

const AddConnectedRequest = {
    config: writeFromBody,
    schema: {
        body: z.object({ projectId: z.string(), kind: ConnectedKind, loginId: z.string(), placeIds: PlaceIds, name: SourceName, scope: LibraryScope }),
        response: { [StatusCodes.CREATED]: SourceView },
    },
}

const ConnectionRequest = {
    config: writeOwn,
    schema: { params: IdParams, response: { [StatusCodes.OK]: LibraryConnection } },
}

const ChangeConnectedRequest = {
    config: writeOwn,
    schema: {
        params: IdParams,
        body: z.object({ loginId: z.string(), placeIds: PlaceIds }),
        response: { [StatusCodes.OK]: SourceView },
    },
}

const AddFilesRequest = {
    config: writeFromBody,
    schema: {
        body: z.object({ projectId: z.string(), name: SourceName, scope: LibraryScope }),
        response: { [StatusCodes.CREATED]: SourceView },
    },
}

const UploadRequest = {
    config: writeOwn,
    preValidation: attachMultipartFieldsToBody,
    schema: {
        consumes: ['multipart/form-data'],
        params: IdParams,
        body: z.object({ file: ApMultipartFile }),
        response: { [StatusCodes.CREATED]: SourceView },
    },
}

const UpdateRequest = {
    config: writeOwn,
    schema: {
        params: IdParams,
        body: z.object({ name: SourceName.optional(), scope: LibraryScope.optional(), refresh: LibraryRefresh.optional() }),
        response: { [StatusCodes.OK]: SourceView },
    },
}

const WriteSourceRequest = {
    config: writeOwn,
    schema: { params: IdParams, response: { [StatusCodes.OK]: SourceView } },
}

const RemoveRequest = {
    config: writeOwn,
    schema: { params: IdParams },
}

const ListDocumentsRequest = {
    config: readOwn,
    schema: { params: IdParams, response: { [StatusCodes.OK]: z.array(DocumentView) } },
}

const RemoveFileRequest = {
    config: writeOwn,
    schema: { params: DocumentParams },
}

const FindRequest = {
    config: readFromBody,
    schema: {
        body: z.object({ projectId: z.string(), query: z.string().trim().min(1).max(1000) }),
        response: { [StatusCodes.OK]: z.array(LibraryMatch) },
    },
}

const PassageRequest = {
    config: readFromQuery,
    schema: {
        params: IdParams,
        querystring: ProjectQuery.extend({ pieceId: z.string().optional() }),
        response: { [StatusCodes.OK]: LibraryPassage },
    },
}

const DownloadRequest = {
    config: readFromQuery,
    schema: { params: IdParams, querystring: ProjectQuery },
}
