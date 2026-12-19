import { Permission } from '@activepieces/core-utils'
import { PrincipalType } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { ProjectResourceType } from '../../core/security/authorization/common'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { ChatConversationSummary, ChatMcpServerInput, VbChatConversation, VbChatMcpServer } from './chat-types'
import { VbChatConversationEntity, VbChatMcpServerEntity } from './chat.entity'
import { vbChatService } from './chat.service'

export const vbChatController: FastifyPluginAsyncZod = async (app) => {
    app.get('/conversations', ListConversationsRequest, async (req) => {
        return vbChatService(req.log).list({ projectId: req.query.projectId, userId: req.principal.id })
    })

    app.post('/conversations', CreateConversationRequest, async (req, reply) => {
        const conversation = await vbChatService(req.log).create({ projectId: req.body.projectId, userId: req.principal.id })
        return reply.status(StatusCodes.CREATED).send(conversation)
    })

    app.get('/conversations/:id', GetConversationRequest, async (req) => {
        return vbChatService(req.log).getOrThrow({ id: req.params.id, projectId: req.projectId, userId: req.principal.id })
    })

    app.post('/conversations/:id/messages', SendMessageRequest, async (req) => {
        return vbChatService(req.log).send({ id: req.params.id, projectId: req.projectId, userId: req.principal.id, text: req.body.text })
    })

    app.delete('/conversations/:id', DeleteConversationRequest, async (req, reply) => {
        await vbChatService(req.log).delete({ id: req.params.id, projectId: req.projectId, userId: req.principal.id })
        return reply.status(StatusCodes.NO_CONTENT).send()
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

const MESSAGE_MAX_LENGTH = 20000
const USER = [PrincipalType.USER] as const
const conversationTable = { type: ProjectResourceType.TABLE, tableName: VbChatConversationEntity } as const
const mcpServerTable = { type: ProjectResourceType.TABLE, tableName: VbChatMcpServerEntity } as const
const IdParams = z.object({ id: z.string() })
const ProjectQuery = z.object({ projectId: z.string() })

const ListConversationsRequest = {
    config: { security: securityAccess.project(USER, Permission.WRITE_FLOW, { type: ProjectResourceType.QUERY }) },
    schema: { querystring: ProjectQuery, response: { [StatusCodes.OK]: z.array(ChatConversationSummary) } },
}

const CreateConversationRequest = {
    config: { security: securityAccess.project(USER, Permission.WRITE_FLOW, { type: ProjectResourceType.BODY }) },
    schema: { body: ProjectQuery, response: { [StatusCodes.CREATED]: VbChatConversation } },
}

const GetConversationRequest = {
    config: { security: securityAccess.project(USER, Permission.WRITE_FLOW, conversationTable) },
    schema: { params: IdParams, response: { [StatusCodes.OK]: VbChatConversation } },
}

const SendMessageRequest = {
    config: { security: securityAccess.project(USER, Permission.WRITE_FLOW, conversationTable) },
    schema: {
        params: IdParams,
        body: z.object({ text: z.string().trim().min(1).max(MESSAGE_MAX_LENGTH) }),
        response: { [StatusCodes.OK]: VbChatConversation },
    },
}

const DeleteConversationRequest = {
    config: { security: securityAccess.project(USER, Permission.WRITE_FLOW, conversationTable) },
    schema: { params: IdParams },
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
