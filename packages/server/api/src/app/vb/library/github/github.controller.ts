import { PrincipalType } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { securityAccess } from '../../../core/security/authorization/fastify-security'
import { AppSystemProp } from '../../../helper/system/system-props'
import { companySpaces } from '../../companies/company-spaces'
import { vbSwitches } from '../../switches'
import { GithubAppForm, GithubAppView, vbGithubApps } from './github-app.service'
import { vbGithubEvents } from './github-events'

export const vbGithubController: FastifyPluginAsyncZod = async (app) => {
    app.post('/events', EventRequest, async (req, reply) => {
        const rawBody = typeof req.rawBody === 'string' ? req.rawBody : req.rawBody?.toString('utf8') ?? ''
        const answer = await vbGithubEvents(req.log).receive({
            rawBody,
            signature: req.headers['x-hub-signature-256'] ?? '',
            name: req.headers['x-github-event'] ?? '',
            deliveryId: req.headers['x-github-delivery'] ?? '',
        })
        return reply.status(answer === 'accepted' ? StatusCodes.OK : StatusCodes.UNAUTHORIZED).send({ ok: answer === 'accepted' })
    })

    app.get('/app', ViewRequest, async (req) => {
        await companySpaces.assertServerOperator({ platformId: req.principal.platform.id })
        return { isOn: vbSwitches.isOn(AppSystemProp.VB_GITHUB), app: await vbGithubApps(req.log).view() }
    })

    app.post('/app/form', FormRequest, async (req) => {
        const platformId = req.principal.platform.id
        await companySpaces.assertServerOperator({ platformId })
        return vbGithubApps(req.log).startSetup({ platformId, organization: req.body.organization ?? null })
    })

    app.post('/app', FinishRequest, async (req) => {
        await companySpaces.assertServerOperator({ platformId: req.principal.platform.id })
        await vbGithubApps(req.log).finishSetup({ code: req.body.code })
        return { isOn: vbSwitches.isOn(AppSystemProp.VB_GITHUB), app: await vbGithubApps(req.log).view() }
    })

    app.delete('/app', RetireRequest, async (req, reply) => {
        await companySpaces.assertServerOperator({ platformId: req.principal.platform.id })
        await vbGithubApps(req.log).retire()
        return reply.status(StatusCodes.NO_CONTENT).send()
    })
}

const adminOnly = { security: securityAccess.platformAdminOnly([PrincipalType.USER]) }
const AppAnswer = { [StatusCodes.OK]: z.object({ isOn: z.boolean(), app: GithubAppView.nullable() }) }

const EventRequest = {
    config: { rawBody: true, security: securityAccess.public() },
    schema: {
        headers: z.object({
            'x-hub-signature-256': z.string().optional(),
            'x-github-event': z.string().optional(),
            'x-github-delivery': z.string().optional(),
        }),
    },
}

const ViewRequest = {
    config: adminOnly,
    schema: { response: AppAnswer },
}

const FormRequest = {
    config: adminOnly,
    schema: {
        body: z.object({ organization: z.string().trim().regex(/^[a-z\d](?:[a-z\d-]{0,38})$/i).optional() }),
        response: { [StatusCodes.OK]: GithubAppForm },
    },
}

const FinishRequest = {
    config: adminOnly,
    schema: { body: z.object({ code: z.string().min(1).max(500) }), response: AppAnswer },
}

const RetireRequest = {
    config: adminOnly,
}
