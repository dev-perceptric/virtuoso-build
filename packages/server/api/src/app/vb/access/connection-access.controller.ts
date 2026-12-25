import { Permission } from '@activepieces/core-utils'
import { AppConnectionWithoutSensitiveData, PrincipalType } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { AppConnectionEntity } from '../../app-connection/app-connection.entity'
import { ProjectResourceType } from '../../core/security/authorization/common'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { vbConnectionAccessService } from './connection-access.service'

export const vbConnectionAccessController: FastifyPluginAsyncZod = async (app) => {
    app.post('/:id/access', ChangeAccessRequest, async (req) => {
        return vbConnectionAccessService(req.log).change({
            id: req.params.id,
            projectId: req.projectId,
            platformId: req.principal.platform.id,
            userId: req.principal.id,
            access: req.body.access,
        })
    })
}

const ChangeAccessRequest = {
    config: {
        security: securityAccess.project([PrincipalType.USER], Permission.WRITE_APP_CONNECTION, { type: ProjectResourceType.TABLE, tableName: AppConnectionEntity }),
    },
    schema: {
        params: z.object({ id: z.string() }),
        body: z.object({ access: z.enum(['private', 'team']) }),
        response: { [StatusCodes.OK]: AppConnectionWithoutSensitiveData },
    },
}
