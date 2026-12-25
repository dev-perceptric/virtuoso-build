import { isNil } from '@activepieces/core-utils'
import { Principal, PrincipalType } from '@activepieces/shared'
import { FastifyRequest } from 'fastify'
import { vbPlanRules } from './plan-rules'

export const vbReadOnlyHook = async (request: FastifyRequest): Promise<void> => {
    const principal: Principal | undefined = request.principal
    if (isNil(principal) || NEVER_CHANGES.includes(request.method) || (principal.type !== PrincipalType.USER && principal.type !== PrincipalType.SERVICE)) {
        return
    }
    const path = (request.routeOptions.url ?? '').replace(/^\/api/, '')
    if (STILL_ALLOWED.some((allowed) => path === allowed || path.startsWith(`${allowed}/`))) {
        return
    }
    await vbPlanRules.assertCanWrite({ platformId: principal.platform.id })
}

const NEVER_CHANGES = ['GET', 'HEAD', 'OPTIONS', 'DELETE']
const STILL_ALLOWED = [
    '/v1/vb/plan',
    '/v1/vb/auth',
    '/v1/vb/library/find',
    '/v1/vb/chat/conversations/:id/messages/:messageId/stop',
    '/v1/authentication',
    '/v1/authn',
    '/v1/otp',
    '/v1/users',
    '/v1/user-invitations/accept',
    '/v1/mcp-oauth',
    '/v1/flow-runs/cancel',
    '/v1/pieces/options',
    '/v1/logs',
    '/v1/templates-telemetry',
]
