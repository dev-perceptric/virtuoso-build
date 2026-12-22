import { PrincipalType, ProjectWithLimitsWithPlatform } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { platformService } from '../../platform/platform.service'
import { userService } from '../../user/user-service'

export const companyController: FastifyPluginAsyncZod = async (app) => {
    app.get('/', ListCompaniesRequest, async (req) => {
        const user = await userService(req.log).getOneOrFail({ id: req.principal.id })
        const [companies, people] = await Promise.all([
            platformService(req.log).listPlatformsForIdentity({ identityId: user.identityId }),
            userService(req.log).getByIdentityId({ identityId: user.identityId }),
        ])
        const personIds = new Set(people.map((person) => person.id))
        return companies.map((company) => ({
            platformId: company.id,
            platformName: company.name,
            isOwner: personIds.has(company.ownerId),
            projects: [],
        }))
    })
}

const ListCompaniesRequest = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER]),
    },
    schema: {
        response: {
            [StatusCodes.OK]: z.array(ProjectWithLimitsWithPlatform),
        },
    },
}
