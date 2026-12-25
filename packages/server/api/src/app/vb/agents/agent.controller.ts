import { isNil, Permission } from '@activepieces/core-utils'
import { PrincipalType } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { ProjectResourceType } from '../../core/security/authorization/common'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { flowRunRepo } from '../../flows/flow-run/flow-run-service'
import { AgentInput, AgentSummary, ToolCallRequest, VbAgent, VbAgentRun } from './agent-types'
import { VbAgentEntity, VbAgentRunEntity } from './agent.entity'
import { vbAgentCallback, vbAgentService } from './agent.service'
import { callbackSignature } from './callback-signature'

export const vbAgentController: FastifyPluginAsyncZod = async (app) => {
    app.get('/', ListAgentsRequest, async (req) => {
        return vbAgentService(req.log).list({ projectId: req.query.projectId })
    })

    app.post('/', CreateAgentRequest, async (req, reply) => {
        const { projectId, ...input } = req.body
        const agent = await vbAgentService(req.log).create({ projectId, input })
        return reply.status(StatusCodes.CREATED).send(agent)
    })

    app.get('/engine/agents', EngineListRequest, async (req) => {
        const agents = await vbAgentService(req.log).list({ projectId: req.principal.projectId })
        return agents.map((agent) => ({ id: agent.id, name: agent.name, outputFields: agent.outputFields.map((field) => field.name) }))
    })

    app.post('/engine/runs', EngineRunRequest, async (req, reply) => {
        const service = vbAgentService(req.log)
        if (!service.enabled()) {
            return reply.status(StatusCodes.SERVICE_UNAVAILABLE).send({ code: 'vb_agents_not_connected' })
        }
        const projectId = req.principal.projectId
        const ownsRun = await flowRunRepo().existsBy({ id: req.body.flowRunId, projectId })
        if (!ownsRun) {
            return reply.status(StatusCodes.FORBIDDEN).send({ code: 'vb_flow_run_not_in_project' })
        }
        const run = await service.startRun({ ...req.body, projectId, source: 'flow', userId: null })
        return reply.status(StatusCodes.CREATED).send({ id: run.id, status: run.status })
    })

    app.post('/tool-call', ToolCallRouteRequest, async (req, reply) => {
        const secret = vbAgentCallback.secret()
        const body = typeof req.rawBody === 'string' ? req.rawBody : req.rawBody?.toString('utf8') ?? ''
        const valid = !isNil(secret) && callbackSignature.verify({ secret, body, headers: req.headers, now: dayjs().unix() })
        if (!valid) {
            return reply.status(StatusCodes.UNAUTHORIZED).send({ code: 'invalid_signature' })
        }
        const parsed = ToolCallRequest.safeParse(req.body)
        if (!parsed.success) {
            return reply.status(StatusCodes.BAD_REQUEST).send({ code: 'invalid_tool_call' })
        }
        const { ok, output } = await vbAgentService(req.log).callTool(parsed.data)
        return { ok, output }
    })

    app.get('/runs/:id', GetRunRequest, async (req) => {
        return vbAgentService(req.log).getRunForUserOrThrow({ id: req.params.id, projectId: req.projectId, userId: req.principal.id })
    })

    app.get('/:id', GetAgentRequest, async (req) => {
        return vbAgentService(req.log).getOrThrow({ id: req.params.id, projectId: req.projectId })
    })

    app.post('/:id', UpdateAgentRequest, async (req) => {
        return vbAgentService(req.log).update({ id: req.params.id, projectId: req.projectId, input: req.body })
    })

    app.delete('/:id', DeleteAgentRequest, async (req, reply) => {
        await vbAgentService(req.log).delete({ id: req.params.id, projectId: req.projectId })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })

    app.get('/:id/runs', ListRunsRequest, async (req) => {
        return vbAgentService(req.log).listRuns({ agentId: req.params.id, projectId: req.projectId, userId: req.principal.id })
    })

    app.post('/:id/runs', StartChatRunRequest, async (req, reply) => {
        const service = vbAgentService(req.log)
        if (!service.enabled()) {
            return reply.status(StatusCodes.SERVICE_UNAVAILABLE).send({ code: 'vb_agents_not_connected' })
        }
        const run = await service.startRun({ agentId: req.params.id, projectId: req.projectId, prompt: req.body.prompt, source: 'chat', userId: req.principal.id })
        return reply.status(StatusCodes.CREATED).send(run)
    })
}

const PROMPT_MAX_LENGTH = 20000
const USER = [PrincipalType.USER] as const
const agentTable = { type: ProjectResourceType.TABLE, tableName: VbAgentEntity } as const
const IdParams = z.object({ id: z.string() })
const ErrorBody = z.object({ code: z.string() })

const ListAgentsRequest = {
    config: { security: securityAccess.project(USER, Permission.READ_AGENT, { type: ProjectResourceType.QUERY }) },
    schema: {
        querystring: z.object({ projectId: z.string() }),
        response: { [StatusCodes.OK]: z.array(AgentSummary) },
    },
}

const CreateAgentRequest = {
    config: { security: securityAccess.project(USER, Permission.WRITE_AGENT, { type: ProjectResourceType.BODY }) },
    schema: {
        body: AgentInput.extend({ projectId: z.string() }),
        response: { [StatusCodes.CREATED]: VbAgent },
    },
}

const GetAgentRequest = {
    config: { security: securityAccess.project(USER, Permission.READ_AGENT, agentTable) },
    schema: { params: IdParams, response: { [StatusCodes.OK]: VbAgent } },
}

const UpdateAgentRequest = {
    config: { security: securityAccess.project(USER, Permission.WRITE_AGENT, agentTable) },
    schema: { params: IdParams, body: AgentInput, response: { [StatusCodes.OK]: VbAgent } },
}

const DeleteAgentRequest = {
    config: { security: securityAccess.project(USER, Permission.WRITE_AGENT, agentTable) },
    schema: { params: IdParams },
}

const ListRunsRequest = {
    config: { security: securityAccess.project(USER, Permission.READ_AGENT, agentTable) },
    schema: { params: IdParams, response: { [StatusCodes.OK]: z.array(VbAgentRun) } },
}

const StartChatRunRequest = {
    config: { security: securityAccess.project(USER, Permission.WRITE_AGENT, agentTable) },
    schema: {
        params: IdParams,
        body: z.object({ prompt: z.string().min(1).max(PROMPT_MAX_LENGTH) }),
        response: { [StatusCodes.CREATED]: VbAgentRun, [StatusCodes.SERVICE_UNAVAILABLE]: ErrorBody },
    },
}

const GetRunRequest = {
    config: { security: securityAccess.project(USER, Permission.READ_AGENT, { type: ProjectResourceType.TABLE, tableName: VbAgentRunEntity }) },
    schema: { params: IdParams, response: { [StatusCodes.OK]: VbAgentRun } },
}

const EngineListRequest = {
    config: { security: securityAccess.engine() },
    schema: {
        response: { [StatusCodes.OK]: z.array(z.object({ id: z.string(), name: z.string(), outputFields: z.array(z.string()) })) },
    },
}

const EngineRunRequest = {
    config: { security: securityAccess.engine() },
    schema: {
        body: z.object({
            agentId: z.string(),
            prompt: z.string().min(1).max(PROMPT_MAX_LENGTH),
            flowRunId: z.string(),
            waitpointId: z.string(),
        }),
    },
}

const ToolCallRouteRequest = {
    config: { rawBody: true, security: securityAccess.public() },
}

