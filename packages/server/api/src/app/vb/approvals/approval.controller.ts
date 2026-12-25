import { Permission } from '@activepieces/core-utils'
import { PrincipalType } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { ProjectResourceType } from '../../core/security/authorization/common'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { vbApprovalDecisions } from './approval-decisions'
import { ApprovalView } from './approval-types'
import { VbApprovalEntity } from './approval.entity'
import { vbApprovalService } from './approval.service'
import { vbSafeActions } from './safe-actions'

export const vbApprovalController: FastifyPluginAsyncZod = async (app) => {
    app.get('/', ListApprovalsRequest, async (req) => {
        return vbApprovalService(req.log).list({ projectId: req.query.projectId, userId: req.principal.id })
    })

    app.get('/status', ApprovalStatusRequest, async (req) => {
        const pending = await vbApprovalService(req.log).countPending({ projectId: req.query.projectId, userId: req.principal.id })
        return { enabled: vbSafeActions.enabledFor(req.principal.platform.id), pending }
    })

    app.get('/:id', GetApprovalRequest, async (req) => {
        const service = vbApprovalService(req.log)
        return service.view(await service.getForUserOrThrow({ id: req.params.id, projectId: req.projectId, userId: req.principal.id }))
    })

    app.post('/:id/approve', DecideRequest, async (req) => {
        return vbApprovalDecisions(req.log).approve({ id: req.params.id, projectId: req.projectId, userId: req.principal.id })
    })

    app.post('/:id/decline', DecideRequest, async (req) => {
        return vbApprovalDecisions(req.log).decline({ id: req.params.id, projectId: req.projectId, userId: req.principal.id })
    })
}

const USER = [PrincipalType.USER] as const
const approvalTable = { type: ProjectResourceType.TABLE, tableName: VbApprovalEntity } as const
const IdParams = z.object({ id: z.string() })
const ProjectQuery = z.object({ projectId: z.string() })

const ListApprovalsRequest = {
    config: { security: securityAccess.project(USER, Permission.WRITE_RUN, { type: ProjectResourceType.QUERY }) },
    schema: { querystring: ProjectQuery, response: { [StatusCodes.OK]: z.array(ApprovalView) } },
}

const ApprovalStatusRequest = {
    config: { security: securityAccess.project(USER, Permission.READ_RUN, { type: ProjectResourceType.QUERY }) },
    schema: { querystring: ProjectQuery, response: { [StatusCodes.OK]: z.object({ enabled: z.boolean(), pending: z.number() }) } },
}

const GetApprovalRequest = {
    config: { security: securityAccess.project(USER, Permission.WRITE_RUN, approvalTable) },
    schema: { params: IdParams, response: { [StatusCodes.OK]: ApprovalView } },
}

const DecideRequest = {
    config: { security: securityAccess.project(USER, Permission.WRITE_RUN, approvalTable) },
    schema: { params: IdParams, response: { [StatusCodes.OK]: ApprovalView } },
}
