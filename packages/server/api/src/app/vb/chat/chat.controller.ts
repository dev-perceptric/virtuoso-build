import { ActivepiecesError, ApMultipartFile, ErrorCode, Permission } from '@activepieces/core-utils'
import { PrincipalType } from '@activepieces/shared'
import contentDisposition from 'content-disposition'
import { FastifyBaseLogger } from 'fastify'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { ProjectResourceType } from '../../core/security/authorization/common'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { FlowEntity } from '../../flows/flow/flow.entity'
import { attachMultipartFieldsToBody } from '../../helper/multipart-body'
import { vbChatAccess } from './chat-access'
import { vbChatAutomations } from './chat-automations'
import { vbChatFiles } from './chat-files'
import { vbChatRatings } from './chat-ratings'
import { ChatAutomation, ChatCandidate, ChatConversationSummary, ChatConversationView, ChatFile, ChatMcpServerInput, ChatRatingsSummary, ChatRatingValue, ChatStatus, VbChatConversation, VbChatMcpServer } from './chat-types'
import { VbChatConversationEntity, VbChatMcpServerEntity } from './chat.entity'
import { vbChatService } from './chat.service'
import { vbSharedChats } from './shared-chats'

export const vbChatController: FastifyPluginAsyncZod = async (app) => {
    app.get('/status', StatusRequest, async (req) => {
        return vbSharedChats.status({ projectId: req.query.projectId })
    })

    app.get('/people', PeopleRequest, async (req) => {
        return vbChatAccess(req.log).candidates({ projectId: req.query.projectId, userId: req.principal.id })
    })

    app.get('/ratings', RatingsRequest, async (req) => {
        return vbChatRatings.summary({ platformId: req.principal.platform.id })
    })

    app.get('/conversations', ListConversationsRequest, async (req) => {
        return vbChatService(req.log).list({ projectId: req.query.projectId, userId: req.principal.id })
    })

    app.post('/conversations', CreateConversationRequest, async (req, reply) => {
        const conversation = await vbChatService(req.log).create({ projectId: req.body.projectId, userId: req.principal.id })
        return reply.status(StatusCodes.CREATED).send(conversation)
    })

    app.get('/conversations/:id', GetConversationRequest, async (req) => {
        return vbChatService(req.log).view({ id: req.params.id, projectId: req.projectId, userId: req.principal.id, since: req.query.since })
    })

    app.post('/conversations/:id/messages', SendMessageRequest, async (req) => {
        return vbChatService(req.log).send({ id: req.params.id, projectId: req.projectId, userId: req.principal.id, ...req.body })
    })

    app.post('/conversations/:id/messages/:messageId/stop', StopRequest, async (req, reply) => {
        await vbChatService(req.log).stop({ id: req.params.id, projectId: req.projectId, userId: req.principal.id, messageId: req.params.messageId })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })

    app.post('/conversations/:id/messages/:messageId/rating', RateRequest, async (req, reply) => {
        await openWhenOn(req)
        await vbChatRatings.rate({ conversationId: req.params.id, messageId: req.params.messageId, userId: req.principal.id, ...req.body })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })

    app.post('/conversations/:id/people', AddPeopleRequest, async (req) => {
        const visitor = { id: req.params.id, projectId: req.projectId, userId: req.principal.id }
        await vbChatAccess(req.log).add({ ...visitor, userIds: req.body.userIds })
        return vbChatService(req.log).view(visitor)
    })

    app.delete('/conversations/:id/people/:userId', RemovePersonRequest, async (req, reply) => {
        await vbChatAccess(req.log).remove({ id: req.params.id, projectId: req.projectId, userId: req.principal.id, personId: req.params.userId })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })

    app.post('/conversations/:id/files', AddFileRequest, async (req, reply) => {
        const conversation = await openWhenOn(req)
        const { filename, data } = req.body.file
        if (!Buffer.isBuffer(data)) {
            throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'could_not_read' } })
        }
        const file = await vbChatFiles(req.log).add({ conversation, platformId: req.principal.platform.id, userId: req.principal.id, name: filename.slice(-MAX_FILE_NAME), data })
        return reply.status(StatusCodes.CREATED).send(file)
    })

    app.get('/conversations/:id/files/:fileId', DownloadRequest, async (req, reply) => {
        const conversation = await openWhenOn(req)
        const { name, data } = await vbChatFiles(req.log).download({ conversation, userId: req.principal.id, fileId: req.params.fileId })
        return reply
            .type('application/octet-stream')
            .header('Content-Disposition', contentDisposition(name, { type: 'attachment' }))
            .send(data)
    })

    app.delete('/conversations/:id', DeleteConversationRequest, async (req, reply) => {
        await vbChatService(req.log).delete({ id: req.params.id, projectId: req.projectId, userId: req.principal.id })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })

    app.get('/automations/:id', GetAutomationRequest, async (req) => {
        return vbChatAutomations(req.log).view({ flowId: req.params.id, projectId: req.projectId, platformId: req.principal.platform.id })
    })

    app.post('/automations/:id/connection', ConnectAutomationRequest, async (req) => {
        return vbChatAutomations(req.log).connect({ flowId: req.params.id, projectId: req.projectId, platformId: req.principal.platform.id, userId: req.principal.id, ...req.body })
    })

    app.post('/automations/:id/test', TestAutomationRequest, async (req, reply) => {
        const run = await vbChatAutomations(req.log).test({ flowId: req.params.id, projectId: req.projectId, platformId: req.principal.platform.id, userId: req.principal.id })
        return reply.status(StatusCodes.CREATED).send(run)
    })

    app.get('/mcp-servers', ListMcpServersRequest, async (req) => {
        return vbChatService(req.log).listMcpServers({ projectId: req.query.projectId })
    })

    app.post('/mcp-servers', AddMcpServerRequest, async (req, reply) => {
        const { projectId, ...input } = req.body
        const server = await vbChatService(req.log).addMcpServer({ projectId, input })
        return reply.status(StatusCodes.CREATED).send(server)
    })

    app.delete('/mcp-servers/:id', DeleteMcpServerRequest, async (req, reply) => {
        await vbChatService(req.log).deleteMcpServer({ id: req.params.id, projectId: req.projectId })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })
}

async function openWhenOn({ params, projectId, principal, log }: ChatRequest): Promise<VbChatConversation> {
    const { isOn } = await vbSharedChats.status({ projectId })
    if (!isOn) {
        throw new ActivepiecesError({ code: ErrorCode.FEATURE_DISABLED, params: { message: 'Shared chats are off' } })
    }
    return vbChatAccess(log).openOrThrow({ id: params.id, projectId, userId: principal.id })
}

const MESSAGE_MAX_LENGTH = 20000
const REASON_MAX_LENGTH = 1000
const MAX_FILES_PER_MESSAGE = 5
const MAX_PEOPLE_AT_ONCE = 20
const MAX_FILE_NAME = 200
const USER = [PrincipalType.USER] as const
const conversationTable = { type: ProjectResourceType.TABLE, tableName: VbChatConversationEntity } as const
const mcpServerTable = { type: ProjectResourceType.TABLE, tableName: VbChatMcpServerEntity } as const
const IdParams = z.object({ id: z.string() })
const MessageParams = z.object({ id: z.string(), messageId: z.string() })
const ProjectQuery = z.object({ projectId: z.string() })
const fromQuery = { security: securityAccess.project(USER, Permission.WRITE_FLOW, { type: ProjectResourceType.QUERY }) }
const fromAutomation = { security: securityAccess.project(USER, Permission.WRITE_FLOW, { type: ProjectResourceType.TABLE, tableName: FlowEntity }) }
const fromConversation = { security: securityAccess.project(USER, Permission.WRITE_FLOW, conversationTable) }

const StatusRequest = {
    config: fromQuery,
    schema: { querystring: ProjectQuery, response: { [StatusCodes.OK]: ChatStatus } },
}

const PeopleRequest = {
    config: fromQuery,
    schema: { querystring: ProjectQuery, response: { [StatusCodes.OK]: z.array(ChatCandidate) } },
}

const RatingsRequest = {
    config: { security: securityAccess.platformAdminOnly(USER) },
    schema: { response: { [StatusCodes.OK]: ChatRatingsSummary } },
}

const ListConversationsRequest = {
    config: fromQuery,
    schema: { querystring: ProjectQuery, response: { [StatusCodes.OK]: z.array(ChatConversationSummary) } },
}

const CreateConversationRequest = {
    config: { security: securityAccess.project(USER, Permission.WRITE_FLOW, { type: ProjectResourceType.BODY }) },
    schema: { body: ProjectQuery, response: { [StatusCodes.CREATED]: ChatConversationView } },
}

const GetConversationRequest = {
    config: fromConversation,
    schema: { params: IdParams, querystring: z.object({ since: z.iso.datetime().optional() }), response: { [StatusCodes.OK]: ChatConversationView } },
}

const SendMessageRequest = {
    config: fromConversation,
    schema: {
        params: IdParams,
        body: z.object({
            text: z.string().trim().min(1).max(MESSAGE_MAX_LENGTH),
            wantsAnswer: z.boolean().optional(),
            fileIds: z.array(z.string()).max(MAX_FILES_PER_MESSAGE).optional(),
            agentId: z.string().optional(),
        }),
        response: { [StatusCodes.OK]: ChatConversationView },
    },
}

const StopRequest = {
    config: fromConversation,
    schema: { params: MessageParams },
}

const RateRequest = {
    config: fromConversation,
    schema: {
        params: MessageParams,
        body: z.object({ rating: ChatRatingValue.nullable(), reason: z.string().trim().max(REASON_MAX_LENGTH).optional() }),
    },
}

const AddPeopleRequest = {
    config: fromConversation,
    schema: {
        params: IdParams,
        body: z.object({ userIds: z.array(z.string()).min(1).max(MAX_PEOPLE_AT_ONCE) }),
        response: { [StatusCodes.OK]: ChatConversationView },
    },
}

const RemovePersonRequest = {
    config: fromConversation,
    schema: { params: z.object({ id: z.string(), userId: z.string() }) },
}

const AddFileRequest = {
    config: fromConversation,
    preValidation: attachMultipartFieldsToBody,
    schema: {
        consumes: ['multipart/form-data'],
        params: IdParams,
        body: z.object({ file: ApMultipartFile }),
        response: { [StatusCodes.CREATED]: ChatFile },
    },
}

const DownloadRequest = {
    config: fromConversation,
    schema: { params: z.object({ id: z.string(), fileId: z.string() }) },
}

const DeleteConversationRequest = {
    config: fromConversation,
    schema: { params: IdParams },
}

const GetAutomationRequest = {
    config: fromAutomation,
    schema: { params: IdParams, response: { [StatusCodes.OK]: ChatAutomation } },
}

const ConnectAutomationRequest = {
    config: fromAutomation,
    schema: {
        params: IdParams,
        body: z.object({ pieceName: z.string().min(1), externalId: z.string().min(1) }),
        response: { [StatusCodes.OK]: ChatAutomation },
    },
}

const TestAutomationRequest = {
    config: fromAutomation,
    schema: { params: IdParams, response: { [StatusCodes.CREATED]: z.object({ runId: z.string() }) } },
}

const ListMcpServersRequest = {
    config: { security: securityAccess.project(USER, Permission.READ_MCP, { type: ProjectResourceType.QUERY }) },
    schema: { querystring: ProjectQuery, response: { [StatusCodes.OK]: z.array(VbChatMcpServer) } },
}

const AddMcpServerRequest = {
    config: { security: securityAccess.project(USER, Permission.WRITE_MCP, { type: ProjectResourceType.BODY }) },
    schema: { body: ChatMcpServerInput.extend({ projectId: z.string() }), response: { [StatusCodes.CREATED]: VbChatMcpServer } },
}

const DeleteMcpServerRequest = {
    config: { security: securityAccess.project(USER, Permission.WRITE_MCP, mcpServerTable) },
    schema: { params: IdParams },
}

type ChatRequest = {
    params: { id: string }
    projectId: string
    principal: { id: string }
    log: FastifyBaseLogger
}
