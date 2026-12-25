import { PrincipalType } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { companySpaces } from '../companies/company-spaces'
import { AppLoginService, vbAppLoginService } from './app-login.service'

export const vbAppLoginController: FastifyPluginAsyncZod = async (app) => {
    app.get('/', ListRequest, async (req) => {
        const platformId = req.principal.platform.id
        await companySpaces.assertServerOperator({ platformId })
        return vbAppLoginService(req.log).listServices({ platformId })
    })

    app.get('/clients', ClientsRequest, async (req) => {
        return vbAppLoginService(req.log).clients({ platformId: req.principal.platform.id })
    })

    app.post('/', SaveRequest, async (req, reply) => {
        const platformId = req.principal.platform.id
        await companySpaces.assertServerOperator({ platformId })
        await vbAppLoginService(req.log).save({ platformId, ...req.body })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })

    app.delete('/:host', RetireRequest, async (req, reply) => {
        await companySpaces.assertServerOperator({ platformId: req.principal.platform.id })
        await vbAppLoginService(req.log).retire({ host: req.params.host })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })
}

const adminOnly = { security: securityAccess.platformAdminOnly([PrincipalType.USER]) }

const ListRequest = {
    config: adminOnly,
    schema: { response: { [StatusCodes.OK]: z.array(AppLoginService) } },
}

const ClientsRequest = {
    config: { security: securityAccess.publicPlatform([PrincipalType.USER]) },
    schema: { response: { [StatusCodes.OK]: z.record(z.string(), z.object({ clientId: z.string() })) } },
}

const SaveRequest = {
    config: adminOnly,
    schema: {
        body: z.object({ host: z.string().min(1), clientId: z.string().trim().min(1), clientSecret: z.string().trim().min(1) }),
        response: { [StatusCodes.NO_CONTENT]: z.never() },
    },
}

const RetireRequest = {
    config: adminOnly,
    schema: { params: z.object({ host: z.string() }), response: { [StatusCodes.NO_CONTENT]: z.never() } },
}
