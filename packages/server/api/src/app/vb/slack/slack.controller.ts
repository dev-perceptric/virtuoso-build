import { Permission, tryCatch } from '@activepieces/core-utils'
import { PrincipalType } from '@activepieces/shared'
import { FastifyInstance, FastifyRequest } from 'fastify'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { ProjectResourceType } from '../../core/security/authorization/common'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { companySpaces } from '../companies/company-spaces'
import { vbSlackEvents } from './slack-events'
import { vbSlackLogins } from './slack-logins'
import { vbSlackMembers } from './slack-members'
import { vbSlackSetup } from './slack-setup'
import { SlackSetup, SlackSignInKind, SlackStatus } from './slack-types'

export const vbSlackController: FastifyPluginAsyncZod = async (app) => {
    app.post('/events', FromSlackRequest, async (req, reply) => {
        const received = await vbSlackEvents(req.log).receiveEvent(signedRequest(req))
        if (received.type === 'hello') {
            return reply.status(StatusCodes.OK).send({ challenge: received.challenge })
        }
        if (received.type === 'pass_on') {
            await passToFlows({ app, req })
        }
        return reply.status(received.type === 'refused' ? StatusCodes.UNAUTHORIZED : StatusCodes.OK).send({})
    })

    app.post('/buttons', FromSlackRequest, async (req, reply) => {
        const received = await vbSlackEvents(req.log).receiveButton(signedRequest(req))
        if (received.type === 'pass_on') {
            await passToFlows({ app, req })
        }
        return reply.status(received.type === 'refused' ? StatusCodes.UNAUTHORIZED : StatusCodes.OK).send({})
    })

    app.get('/status', StatusRequest, async (req) => {
        const who = { projectId: req.query.projectId, userId: req.principal.id }
        const canManage = await vbSlackMembers(req.log).may({ ...who, permission: Permission.WRITE_PROJECT })
        return vbSlackLogins(req.log).status({ ...who, platformId: req.principal.platform.id, canManage })
    })

    app.post('/sign-in/me', SignInRequest(Permission.WRITE_FLOW), async (req) => {
        return { url: await vbSlackLogins(req.log).startSignIn({ platformId: req.principal.platform.id, projectId: req.body.projectId, userId: req.principal.id, kind: 'me' }) }
    })

    app.post('/sign-in/workspace', SignInRequest(Permission.WRITE_PROJECT), async (req) => {
        return { url: await vbSlackLogins(req.log).startSignIn({ platformId: req.principal.platform.id, projectId: req.body.projectId, userId: req.principal.id, kind: 'workspace' }) }
    })

    app.post('/connect', ConnectRequest, async (req) => {
        return vbSlackLogins(req.log).finishSignIn({ platformId: req.principal.platform.id, userId: req.principal.id, ...req.body })
    })

    app.delete('/me', LeaveRequest, async (req, reply) => {
        await vbSlackLogins(req.log).disconnectMe({ userId: req.principal.id })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })

    app.delete('/workspace', DisconnectRequest, async (req, reply) => {
        await vbSlackLogins(req.log).disconnectWorkspace({ projectId: req.query.projectId })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })

    app.get('/setup', SetupRequest, async (req) => {
        await companySpaces.assertServerOperator({ platformId: req.principal.platform.id })
        return vbSlackSetup.get()
    })

    app.post('/setup', SaveSetupRequest, async (req) => {
        await companySpaces.assertServerOperator({ platformId: req.principal.platform.id })
        await vbSlackSetup.saveSigningSecret(req.body)
        return vbSlackSetup.get()
    })
}

async function passToFlows({ app, req }: { app: FastifyInstance, req: FastifyRequest }): Promise<void> {
    const { rawBody } = signedRequest(req)
    const { error } = await tryCatch(() => app.inject({
        method: 'POST',
        url: FLOW_EVENTS_URL,
        headers: { 'content-type': req.headers['content-type'] ?? 'application/json', ...slackHeaders(req) },
        payload: rawBody,
    }))
    if (error) {
        req.log.warn({ error }, '[vbSlackController#passToFlows] Flows did not hear about a Slack message')
    }
}

function signedRequest(req: FastifyRequest): { rawBody: string, timestamp: string, signature: string } {
    const headers = slackHeaders(req)
    return {
        rawBody: typeof req.rawBody === 'string' ? req.rawBody : req.rawBody?.toString('utf8') ?? '',
        timestamp: headers['x-slack-request-timestamp'] ?? '',
        signature: headers['x-slack-signature'] ?? '',
    }
}

function slackHeaders(req: FastifyRequest): Record<string, string> {
    return Object.fromEntries(Object.entries(req.headers).flatMap(([name, value]) => name.startsWith('x-slack-') && typeof value === 'string' ? [[name, value]] : []))
}

const FLOW_EVENTS_URL = '/api/v1/app-events/slack'
const USER = [PrincipalType.USER] as const
const ProjectQuery = z.object({ projectId: z.string() })
const FromSlackRequest = { config: { rawBody: true, security: securityAccess.public() } }

const StatusRequest = {
    config: { security: securityAccess.project(USER, Permission.READ_PROJECT, { type: ProjectResourceType.QUERY }) },
    schema: { querystring: ProjectQuery, response: { [StatusCodes.OK]: SlackStatus } },
}

const SignInRequest = (permission: Permission) => ({
    config: { security: securityAccess.project(USER, permission, { type: ProjectResourceType.BODY }) },
    schema: { body: ProjectQuery, response: { [StatusCodes.OK]: z.object({ url: z.string() }) } },
})

const ConnectRequest = {
    config: { security: securityAccess.publicPlatform(USER) },
    schema: {
        body: z.object({ code: z.string().min(1).max(1000), state: z.string().min(1).max(200) }),
        response: { [StatusCodes.OK]: z.object({ kind: SlackSignInKind, teamName: z.string(), projectId: z.string() }) },
    },
}

const LeaveRequest = {
    config: { security: securityAccess.publicPlatform(USER) },
}

const DisconnectRequest = {
    config: { security: securityAccess.project(USER, Permission.WRITE_PROJECT, { type: ProjectResourceType.QUERY }) },
    schema: { querystring: ProjectQuery },
}

const SetupRequest = {
    config: { security: securityAccess.platformAdminOnly([PrincipalType.USER]) },
    schema: { response: { [StatusCodes.OK]: SlackSetup } },
}

const SaveSetupRequest = {
    config: { security: securityAccess.platformAdminOnly([PrincipalType.USER]) },
    schema: {
        body: z.object({ signingSecret: z.string().trim().min(1).max(500) }),
        response: { [StatusCodes.OK]: SlackSetup },
    },
}
