import { PrincipalType } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { setPlatformOAuthService } from '../app-connection/app-connection-service/oauth2'
import { securityAccess } from '../core/security/authorization/fastify-security'
import { vbConnectionAccessController } from './access/connection-access.controller'
import { vbAgentController } from './agents/agent.controller'
import { vbAiUsageController } from './ai/ai-usage.controller'
import { vbAppLoginOAuth2 } from './app-logins/app-login-oauth2'
import { vbAppLoginController } from './app-logins/app-login.controller'
import { vbApprovalController } from './approvals/approval.controller'
import { betterAuthController } from './auth/better-auth/better-auth.controller'
import { vbPasswordResetController } from './auth/password-reset'
import { vbPermissions } from './auth/vb-permissions'
import { vbPlanOperatorController } from './billing/plans/plan-operator.controller'
import { vbPlanController } from './billing/plans/plan.controller'
import { vbChatController } from './chat/chat.controller'
import { companyController } from './companies/company.controller'
import { vbLibraryRuntime } from './library/library-runtime'
import { vbLibraryController } from './library/library.controller'
import { vbAutomationsProxy } from './pieces/automations-proxy'
import { vbSlackWorker } from './slack/slack-worker'
import { vbSlackController } from './slack/slack.controller'

export const vbModule: FastifyPluginAsyncZod = async (app) => {
    app.log.info({ vb: { edition: 'virtuosobuild' } }, 'VirtuosoBuild module loaded')
    await app.register(betterAuthController, { prefix: '/v1/vb/auth' })
    await app.register(companyController, { prefix: '/v1/platforms' })
    await app.register(vbSessionController, { prefix: '/v1/vb' })
    await app.register(vbPasswordResetController, { prefix: '/v1/authn/local' })
    await app.register(vbAutomationsProxy, { prefix: '/v1/vb/automations' })
    await app.register(vbAgentController, { prefix: '/v1/vb/agents' })
    await app.register(vbChatController, { prefix: '/v1/vb/chat' })
    await app.register(vbConnectionAccessController, { prefix: '/v1/vb/connections' })
    await app.register(vbApprovalController, { prefix: '/v1/vb/approvals' })
    await app.register(vbAiUsageController, { prefix: '/v1/vb/ai-usage' })
    await app.register(vbAppLoginController, { prefix: '/v1/vb/app-logins' })
    await app.register(vbLibraryController, { prefix: '/v1/vb/library' })
    await app.register(vbSlackController, { prefix: '/v1/vb/slack' })
    await app.register(vbPlanController, { prefix: '/v1/vb/plan' })
    await app.register(vbPlanOperatorController, { prefix: '/v1/vb/plans' })
    await vbLibraryRuntime(app.log).startInApp()
    await vbSlackWorker(app.log).start()
    app.addHook('onClose', async () => {
        await vbSlackWorker(app.log).stop()
        await vbLibraryRuntime(app.log).stop()
    })
    setPlatformOAuthService(vbAppLoginOAuth2(app.log))
}

const vbSessionController: FastifyPluginAsyncZod = async (app) => {
    app.get('/session', SessionRequest, async (req) => {
        const scope = vbPermissions.scopeOf(req.principal)
        return {
            userId: req.principal.id,
            platformId: req.principal.platform.id,
            projectId: scope?.projectId ?? null,
            permissions: scope?.permissions ?? [],
        }
    })
}

const SessionRequest = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER]),
    },
    schema: {
        response: {
            [StatusCodes.OK]: z.object({
                userId: z.string(),
                platformId: z.string(),
                projectId: z.string().nullable(),
                permissions: z.array(z.string()),
            }),
        },
    },
}
