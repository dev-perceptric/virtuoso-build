import { PlatformRole, PrincipalType } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { securityAccess } from '../../../core/security/authorization/fastify-security'
import { userService } from '../../../user/user-service'
import { billingProblems } from './billing-problems'
import { vbCompanyPlans } from './company-plan.service'
import { CompanyPlanView, PlanStatus } from './plan-types'
import { vbStripeEvents } from './stripe-events'

export const vbPlanController: FastifyPluginAsyncZod = async (app) => {
    app.post('/stripe/events', EventRequest, async (req, reply) => {
        const rawBody = typeof req.rawBody === 'string' ? req.rawBody : req.rawBody?.toString('utf8') ?? ''
        const answer = await vbStripeEvents(req.log).receive({ rawBody, signature: req.headers['stripe-signature'] ?? '' })
        return reply.status(answer === 'accepted' ? StatusCodes.OK : StatusCodes.UNAUTHORIZED).send({ ok: answer === 'accepted' })
    })

    app.get('/status', StatusRequest, async (req) => {
        const status = await vbCompanyPlans(req.log).status({ platformId: req.principal.platform.id })
        if (status.problem === null) {
            return status
        }
        const { platformRole } = await userService(req.log).getOneOrFail({ id: req.principal.id })
        return platformRole === PlatformRole.ADMIN ? status : { ...status, problem: null, graceEndsAt: null }
    })

    app.get('/', ViewRequest, async (req) => {
        return vbCompanyPlans(req.log).view({ platformId: req.principal.platform.id })
    })

    app.post('/refresh', ViewRequest, async (req) => {
        const platformId = req.principal.platform.id
        await billingProblems.explain({ fn: () => vbCompanyPlans(req.log).refresh({ platformId }), isOperator: false, log: req.log })
        return vbCompanyPlans(req.log).view({ platformId })
    })

    app.post('/choose', ChooseRequest, async (req) => {
        const params = { platformId: req.principal.platform.id, planId: req.body.planId, userId: req.principal.id }
        return { url: await billingProblems.explain({ fn: () => vbCompanyPlans(req.log).choose(params), isOperator: false, log: req.log }) }
    })

    app.post('/payments-page', PageRequest, async (req) => {
        return { url: await billingProblems.explain({ fn: () => vbCompanyPlans(req.log).openPortal({ platformId: req.principal.platform.id }), isOperator: false, log: req.log }) }
    })

    app.post('/cancel', PageRequest, async (req) => {
        return { url: await billingProblems.explain({ fn: () => vbCompanyPlans(req.log).cancel({ platformId: req.principal.platform.id }), isOperator: false, log: req.log }) }
    })
}

const adminOnly = { security: securityAccess.platformAdminOnly([PrincipalType.USER]) }

const EventRequest = {
    config: { rawBody: true, security: securityAccess.public() },
    schema: { headers: z.object({ 'stripe-signature': z.string().optional() }) },
}

const StatusRequest = {
    config: { security: securityAccess.publicPlatform([PrincipalType.USER]) },
    schema: { response: { [StatusCodes.OK]: PlanStatus } },
}

const ViewRequest = {
    config: adminOnly,
    schema: { response: { [StatusCodes.OK]: CompanyPlanView } },
}

const ChooseRequest = {
    config: adminOnly,
    schema: { body: z.object({ planId: z.string() }), response: { [StatusCodes.OK]: z.object({ url: z.string().nullable() }) } },
}

const PageRequest = {
    config: adminOnly,
    schema: { response: { [StatusCodes.OK]: z.object({ url: z.string() }) } },
}
