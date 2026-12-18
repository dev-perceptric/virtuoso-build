import { ActivepiecesError, ErrorCode, isNil } from '@activepieces/core-utils'
import { PlatformRole, PlatformWithoutSensitiveData, PrincipalType, ProjectType } from '@activepieces/shared'
import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { platformService } from '../../platform/platform.service'
import { projectService } from '../../project/project-service'
import { userService } from '../../user/user-service'

type Hook = (this: FastifyInstance, request: FastifyRequest, reply: FastifyReply) => Promise<void>

export const platformMustHaveFeatureEnabled = (isEnabled: (platform: Omit<PlatformWithoutSensitiveData, 'usage'>) => boolean): Hook => {
    return async function (request) {
        const platformId = principalPlatformId(request)
        if (isNil(platformId)) {
            throw featureDisabled()
        }
        const platform = await platformService(request.log).getOneWithPlanOrThrow(platformId)
        if (!isEnabled(platform)) {
            throw featureDisabled()
        }
    }
}

export const platformMustBeOwnedByCurrentUser: Hook = async function (request) {
    const principal = request.principal
    if (principal.type !== PrincipalType.USER) {
        throw notAdmin()
    }
    const user = await userService(request.log).getOneOrFail({ id: principal.id })
    if (user.platformId !== principal.platform.id || user.platformRole !== PlatformRole.ADMIN) {
        throw notAdmin()
    }
}

export const platformToEditMustBeOwnedByCurrentUser: Hook = async function (request, reply) {
    const params = request.params as { id?: string } | undefined
    const principal = request.principal
    if (principal.type !== PrincipalType.USER || (!isNil(params?.id) && params.id !== principal.platform.id)) {
        throw notAdmin()
    }
    await platformMustBeOwnedByCurrentUser.call(this, request, reply)
}

export const projectMustBeTeamType: Hook = async function (request) {
    const body = request.body as { projectId?: string } | undefined
    const query = request.query as { projectId?: string } | undefined
    const projectId = body?.projectId ?? query?.projectId
    if (isNil(projectId)) {
        return
    }
    const project = await projectService(request.log).getOneOrThrow(projectId)
    if (project.type !== ProjectType.TEAM) {
        throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'Only team projects can have members' } })
    }
}

function principalPlatformId(request: FastifyRequest): string | null {
    const principal = request.principal
    return 'platform' in principal ? principal.platform.id : null
}

function featureDisabled(): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.FEATURE_DISABLED, params: { message: 'This feature is not on your plan' } })
}

function notAdmin(): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.AUTHORIZATION, params: { message: 'User is not an admin of the platform' } })
}
