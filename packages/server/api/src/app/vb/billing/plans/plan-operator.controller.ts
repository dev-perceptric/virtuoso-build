import { PrincipalType } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { securityAccess } from '../../../core/security/authorization/fastify-security'
import { companySpaces } from '../../companies/company-spaces'
import { vbBillingSetup } from './billing-setup.service'
import { vbCompanyPlans } from './company-plan.service'
import { vbPlanCatalog } from './plan-catalog.service'
import { BillingSetupView, CompanyWithPlan, OwnPlanView, PlanChange } from './plan-types'

export const vbPlanOperatorController: FastifyPluginAsyncZod = async (app) => {
    app.addHook('preHandler', async (req) => {
        const principal = req.principal
        if (principal.type === PrincipalType.USER) {
            await companySpaces.assertServerOperator({ platformId: principal.platform.id })
        }
    })

    app.get('/setup', SetupRequest, async (req) => vbBillingSetup(req.log).view())

    app.post('/setup', ConnectRequest, async (req) => {
        await vbBillingSetup(req.log).connect({ secretKey: req.body.secretKey })
        await vbPlanCatalog(req.log).saveAllToStripe()
        return vbBillingSetup(req.log).view()
    })

    app.delete('/setup', RemoveRequest, async (req, reply) => {
        await vbBillingSetup(req.log).disconnect()
        return reply.status(StatusCodes.NO_CONTENT).send()
    })

    app.get('/', ListRequest, async (req) => vbPlanCatalog(req.log).list())

    app.post('/', CreateRequest, async (req) => {
        await vbPlanCatalog(req.log).create({ change: req.body })
        return vbPlanCatalog(req.log).list()
    })

    app.post('/:id', UpdateRequest, async (req) => {
        const { id } = req.params
        const { hasMoreAi } = await vbPlanCatalog(req.log).update({ id, change: req.body })
        if (hasMoreAi) {
            await vbCompanyPlans(req.log).restartAiOn({ planId: id })
        }
        return vbPlanCatalog(req.log).list()
    })

    app.delete('/:id', RemovePlanRequest, async (req, reply) => {
        await vbPlanCatalog(req.log).remove({ id: req.params.id })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })

    app.get('/companies', CompaniesRequest, async (req) => vbCompanyPlans(req.log).companies())

    app.post('/companies/:platformId', GiveRequest, async (req) => {
        await vbCompanyPlans(req.log).give({ platformId: req.params.platformId, planId: req.body.planId })
        return vbCompanyPlans(req.log).companies()
    })
}

const adminOnly = { security: securityAccess.platformAdminOnly([PrincipalType.USER]) }
const SetupAnswer = { [StatusCodes.OK]: BillingSetupView }
const PlansAnswer = { [StatusCodes.OK]: z.array(OwnPlanView) }
const CompaniesAnswer = { [StatusCodes.OK]: z.array(CompanyWithPlan) }

const SetupRequest = { config: adminOnly, schema: { response: SetupAnswer } }

const ConnectRequest = {
    config: adminOnly,
    schema: { body: z.object({ secretKey: z.string().trim().max(300).regex(/^(sk|rk)_(test|live)_\w+$/) }), response: SetupAnswer },
}

const RemoveRequest = { config: adminOnly }

const ListRequest = { config: adminOnly, schema: { response: PlansAnswer } }

const CreateRequest = { config: adminOnly, schema: { body: PlanChange, response: PlansAnswer } }

const UpdateRequest = { config: adminOnly, schema: { params: z.object({ id: z.string() }), body: PlanChange, response: PlansAnswer } }

const RemovePlanRequest = { config: adminOnly, schema: { params: z.object({ id: z.string() }) } }

const CompaniesRequest = { config: adminOnly, schema: { response: CompaniesAnswer } }

const GiveRequest = {
    config: adminOnly,
    schema: { params: z.object({ platformId: z.string() }), body: z.object({ planId: z.string().nullable() }), response: CompaniesAnswer },
}
