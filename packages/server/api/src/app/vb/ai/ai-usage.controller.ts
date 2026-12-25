import { PrincipalType } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { companySpaces } from '../companies/company-spaces'
import { vbAiLimits } from './ai-limits'
import { AiLimitState, AiUsageSummary, CompanyAiUsage } from './ai-usage-types'
import { vbAiUsageService } from './ai-usage.service'

export const vbAiUsageController: FastifyPluginAsyncZod = async (app) => {
    app.get('/', SummaryRequest, async (req) => {
        return vbAiUsageService(req.log).summary({ platformId: req.principal.platform.id })
    })

    app.get('/status', StatusRequest, async (req) => {
        const platformId = req.principal.platform.id
        const enabled = vbAiLimits.enabledFor(platformId)
        return { enabled, state: enabled ? await vbAiUsageService(req.log).state({ platformId }) : 'ok' }
    })

    app.post('/limit', SetLimitRequest, async (req) => {
        const platformId = req.principal.platform.id
        await vbAiUsageService(req.log).setLimit({ platformId, limitUsd: req.body.limitUsd })
        return vbAiUsageService(req.log).summary({ platformId })
    })

    app.get('/companies', CompaniesRequest, async (req) => {
        await companySpaces.assertServerOperator({ platformId: req.principal.platform.id })
        return vbAiUsageService(req.log).companies()
    })

    app.post('/companies/:platformId/ceiling', SetCeilingRequest, async (req, reply) => {
        await companySpaces.assertServerOperator({ platformId: req.principal.platform.id })
        await vbAiUsageService(req.log).setCeiling({ platformId: req.params.platformId, ceilingUsd: req.body.ceilingUsd })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })
}

const MAX_USD = 100_000
const Usd = z.number().min(0).max(MAX_USD)
const adminOnly = { security: securityAccess.platformAdminOnly([PrincipalType.USER]) }

const SummaryRequest = {
    config: adminOnly,
    schema: { response: { [StatusCodes.OK]: AiUsageSummary } },
}

const StatusRequest = {
    config: { security: securityAccess.publicPlatform([PrincipalType.USER]) },
    schema: { response: { [StatusCodes.OK]: z.object({ enabled: z.boolean(), state: AiLimitState }) } },
}

const SetLimitRequest = {
    config: adminOnly,
    schema: { body: z.object({ limitUsd: Usd }), response: { [StatusCodes.OK]: AiUsageSummary } },
}

const CompaniesRequest = {
    config: adminOnly,
    schema: { response: { [StatusCodes.OK]: z.array(CompanyAiUsage) } },
}

const SetCeilingRequest = {
    config: adminOnly,
    schema: {
        params: z.object({ platformId: z.string() }),
        body: z.object({ ceilingUsd: Usd.nullable() }),
        response: { [StatusCodes.NO_CONTENT]: z.never() },
    },
}
