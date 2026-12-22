import { ApId } from '@activepieces/core-utils'
import { PrincipalType, UpdateMeResponse, UpdateMyNameRequestBody, UserIdentity, UserWithMetaInformation } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { userIdentityRepository, userIdentityService } from '../../authentication/user-identity/user-identity-service'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { userService } from '../../user/user-service'

export const userModule: FastifyPluginAsyncZod = async (app) => {
    await app.register(vbUserController, { prefix: '/v1/users' })
}

const vbUserController: FastifyPluginAsyncZod = async (app) => {
    app.post('/me', MeRequest, async (req) => {
        const identity = await identityForUser({ userId: req.principal.id, log: req.log })
        return toResponse(identity)
    })

    app.post('/me/name', NameRequest, async (req) => {
        const identity = await identityForUser({ userId: req.principal.id, log: req.log })
        const updated = await userIdentityService(req.log).updateNames({ id: identity.id, firstName: req.body.firstName, lastName: req.body.lastName })
        return toResponse(updated)
    })

    app.delete('/me/profile-picture', MeRequest, async (req) => {
        const identity = await identityForUser({ userId: req.principal.id, log: req.log })
        await userIdentityRepository().update(identity.id, { imageUrl: null })
        return { success: true }
    })

    app.get('/:id', GetUserRequest, async (req) => {
        const user = await userService(req.log).getOneByIdAndPlatformIdOrThrow({ id: req.params.id, platformId: req.principal.platform.id })
        return userService(req.log).getMetaInformation({ id: user.id })
    })
}

async function identityForUser({ userId, log }: { userId: string, log: Parameters<typeof userService>[0] }): Promise<UserIdentity> {
    const user = await userService(log).getOneOrFail({ id: userId })
    return userIdentityService(log).getOneOrFail({ id: user.identityId })
}

function toResponse(identity: UserIdentity): UpdateMeResponse {
    return {
        email: identity.email,
        firstName: identity.firstName,
        lastName: identity.lastName,
        trackEvents: identity.trackEvents,
        newsLetter: identity.newsLetter,
        imageUrl: identity.imageUrl ?? null,
    }
}

const MeRequest = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER]),
    },
}

const NameRequest = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER]),
    },
    schema: {
        body: UpdateMyNameRequestBody,
        response: {
            [StatusCodes.OK]: UpdateMeResponse,
        },
    },
}

const GetUserRequest = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER]),
    },
    schema: {
        params: z.object({ id: ApId }),
        response: {
            [StatusCodes.OK]: UserWithMetaInformation,
        },
    },
}
