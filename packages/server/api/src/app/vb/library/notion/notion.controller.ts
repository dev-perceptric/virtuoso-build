import { PrincipalType } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { securityAccess } from '../../../core/security/authorization/fastify-security'
import { companySpaces } from '../../companies/company-spaces'
import { NotionEventsSetup, vbNotionEvents } from './notion-events'

export const vbNotionController: FastifyPluginAsyncZod = async (app) => {
    app.post('/events/:id', EventRequest, async (req, reply) => {
        const rawBody = typeof req.rawBody === 'string' ? req.rawBody : req.rawBody?.toString('utf8') ?? ''
        const answer = await vbNotionEvents(req.log).receive({ appLoginId: req.params.id, rawBody, signature: req.headers['x-notion-signature'] ?? '' })
        return reply.status(answer === 'accepted' ? StatusCodes.OK : StatusCodes.UNAUTHORIZED).send({ ok: answer === 'accepted' })
    })

    app.get('/events-setup', SetupRequest, async (req) => {
        await companySpaces.assertServerOperator({ platformId: req.principal.platform.id })
        return { setup: await vbNotionEvents(req.log).setup() }
    })

    app.post('/events-setup/start-over', SetupRequest, async (req) => {
        await companySpaces.assertServerOperator({ platformId: req.principal.platform.id })
        await vbNotionEvents(req.log).startOver()
        return { setup: await vbNotionEvents(req.log).setup() }
    })
}

const EventRequest = {
    config: { rawBody: true, security: securityAccess.public() },
    schema: {
        params: z.object({ id: z.string() }),
        headers: z.object({ 'x-notion-signature': z.string().optional() }),
    },
}

const SetupRequest = {
    config: { security: securityAccess.platformAdminOnly([PrincipalType.USER]) },
    schema: { response: { [StatusCodes.OK]: z.object({ setup: NotionEventsSetup.nullable() }) } },
}
