import { isNil } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { flowRepo } from '../../flows/flow/flow.repo'
import { domainHelper } from '../../helper/domain-helper'
import { projectRepo } from '../../project/project-service'
import { VB_LOCAL_AI_TASKS, vbLocalAi } from '../ai/local-ai'
import { vbEntitlements } from '../billing/entitlements-client'
import { vbPieceAllowlist } from './allowlist'

export const vbAutomationsProxy: FastifyPluginAsyncZod = async (app) => {
    app.route({
        method: ['GET', 'POST', 'DELETE'],
        url: '/*',
        config: {
            security: securityAccess.engine(),
        },
        schema: {
            querystring: z.record(z.string(), z.string()),
        },
        handler: async (req, reply) => {
            const method = METHODS.find((allowed) => allowed === req.method)
            const segments = pathSegments(req.url)
            if (isNil(method) || isNil(segments) || !isAllowed({ method, segments })) {
                return reply.status(StatusCodes.NOT_FOUND).send({ code: 'vb_route_not_found' })
            }
            const result = await forward({
                log: req.log,
                projectId: req.principal.projectId,
                method,
                segments,
                query: req.query,
                body: req.body,
            })
            return reply.status(result.status).send(result.data)
        },
    })
}

async function forward({ log, projectId, method, segments, query, body }: ForwardRequest): Promise<{ status: number, data: unknown }> {
    const localTask = VB_LOCAL_AI_TASKS.find((task) => method === 'POST' && segments.length === 2 && segments[0] === 'ai' && segments[1] === task)
    if (!isNil(localTask) && !vbPieceAllowlist.appConnected()) {
        const project = await projectRepo().findOneByOrFail({ id: projectId })
        return vbLocalAi.run({ task: localTask, body, platformId: project.platformId, projectId, log })
    }
    const entitlements = vbEntitlements(log)
    const workspaceId = await entitlements.workspaceOf(projectId)
    if (isNil(workspaceId)) {
        return { status: StatusCodes.SERVICE_UNAVAILABLE, data: { code: 'vb_not_connected' } }
    }
    const flowIds = [fieldOf({ value: body, key: 'flowId' }), fieldOf({ value: body, key: 'causedByFlowId' }), query.causedByFlowId].filter((id): id is string => typeof id === 'string')
    const owned = await flowsBelongToProject({ projectId, flowIds })
    if (!owned) {
        return { status: StatusCodes.FORBIDDEN, data: { code: 'vb_flow_not_in_project' } }
    }
    const forwardedBody = await pinServerFields({ method, segments, body })
    return entitlements.forward({ workspaceId, method, segments, query, body: forwardedBody })
}

async function pinServerFields({ method, segments, body }: { method: ProxyMethod, segments: string[], body: unknown }): Promise<unknown> {
    const route = `${method} ${segments.join('/')}`
    const flowId = fieldOf({ value: body, key: 'flowId' })
    if (route === 'POST triggers' && typeof flowId === 'string') {
        return { ...objectOf(body), webhookUrl: await domainHelper.getPublicApiUrl({ path: `v1/webhooks/${flowId}` }) }
    }
    if (route === 'POST social/drafts') {
        return { ...objectOf(body), status: 'draft' }
    }
    return body
}

async function flowsBelongToProject({ projectId, flowIds }: { projectId: string, flowIds: string[] }): Promise<boolean> {
    const unique = [...new Set(flowIds)]
    if (unique.length === 0) {
        return true
    }
    const found = await Promise.all(unique.map((id) => flowRepo().existsBy({ id, projectId })))
    return found.every(Boolean)
}

function pathSegments(url: string): string[] | null {
    const path = url.split('?')[0]
    const start = path.indexOf(PREFIX)
    if (start < 0) {
        return null
    }
    const raw = path.slice(start + PREFIX.length).split('/')
    const decoded = raw.map(safeDecode)
    const valid = decoded.every((segment) => !isNil(segment) && segment.length > 0 && segment !== '.' && segment !== '..')
    return valid ? decoded.filter((segment): segment is string => !isNil(segment)) : null
}

function safeDecode(segment: string): string | null {
    try {
        return decodeURIComponent(segment)
    }
    catch {
        return null
    }
}

function isAllowed({ method, segments }: { method: ProxyMethod, segments: string[] }): boolean {
    return ALLOWED_ROUTES.some((route) => route.method === method && matches({ pattern: route.path.split('/'), segments }))
}

function matches({ pattern, segments }: { pattern: string[], segments: string[] }): boolean {
    return pattern.length === segments.length && pattern.every((part, index) => part.startsWith(':') || part === segments[index])
}

function objectOf(value: unknown): Record<string, unknown> {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return {}
    }
    return Object.fromEntries(Object.entries(value))
}

function fieldOf({ value, key }: { value: unknown, key: string }): unknown {
    return objectOf(value)[key]
}

const PREFIX = '/v1/vb/automations/'
const METHODS = ['GET', 'POST', 'DELETE'] as const

const ALLOWED_ROUTES: { method: ProxyMethod, path: string }[] = [
    { method: 'GET', path: 'projects' },
    { method: 'GET', path: 'projects/:project/entities' },
    { method: 'GET', path: 'projects/:project/forms' },
    { method: 'GET', path: 'samples' },
    { method: 'POST', path: 'triggers' },
    { method: 'DELETE', path: 'triggers/:id' },
    { method: 'GET', path: 'projects/:project/entities/:entity/records' },
    { method: 'POST', path: 'projects/:project/entities/:entity/records' },
    { method: 'GET', path: 'projects/:project/entities/:entity/records/:record' },
    { method: 'POST', path: 'projects/:project/entities/:entity/records/:record' },
    { method: 'DELETE', path: 'projects/:project/entities/:entity/records/:record' },
    { method: 'GET', path: 'orders/:id' },
    { method: 'GET', path: 'bookings/:id' },
    { method: 'GET', path: 'sites/:project/stats' },
    { method: 'POST', path: 'email/send' },
    { method: 'GET', path: 'social/channels' },
    { method: 'POST', path: 'social/drafts' },
    { method: 'POST', path: 'ai/generate' },
    { method: 'POST', path: 'ai/extract' },
    { method: 'POST', path: 'ai/classify' },
]

type ProxyMethod = typeof METHODS[number]

type ForwardRequest = {
    log: FastifyBaseLogger
    projectId: string
    method: ProxyMethod
    segments: string[]
    query: Record<string, string>
    body: unknown
}
