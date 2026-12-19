import { ActivepiecesError, ErrorCode, isNil, Permission, ProjectRole } from '@activepieces/core-utils'
import { FlowOperationType, Principal, PrincipalType } from '@activepieces/shared'
import { FastifyBaseLogger, FastifyReply, FastifyRequest } from 'fastify'
import { projectService } from '../../project/project-service'
import { vbPermissions } from '../auth/vb-permissions'
import { projectMemberService } from './project-members'

export const rbacMiddleware = async (_request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    return
}

export const editionRequiresRbac = (): boolean => true

export async function getPrincipalRoleOrThrow(userId: string, projectId: string, log: FastifyBaseLogger): Promise<ProjectRole> {
    const role = await projectMemberService(log).getRole({ userId, projectId })
    if (isNil(role)) {
        throw new ActivepiecesError({ code: ErrorCode.AUTHORIZATION, params: { message: 'No role found for the user in this project' } })
    }
    return role
}

export async function assertRoleHasPermission(principal: Principal, projectId: string, permission: Permission | undefined, log: FastifyBaseLogger): Promise<void> {
    if (principal.type !== PrincipalType.USER) {
        return
    }
    const scope = vbPermissions.scopeOf(principal)
    if (!isNil(scope)) {
        vbPermissions.assertAccess({ scope, projectId, permission })
    }
    const role = await getPrincipalRoleOrThrow(principal.id, projectId, log)
    if (!isNil(permission) && !role.permissions.includes(permission)) {
        throw new ActivepiecesError({ code: ErrorCode.AUTHORIZATION, params: { message: `Missing permission ${permission}` } })
    }
}

export async function assertUserHasPermissionToFlow(principal: Principal, projectId: string, operationType: FlowOperationType, log: FastifyBaseLogger): Promise<void> {
    const scope = vbPermissions.scopeOf(principal)
    if (!isNil(scope)) {
        vbPermissions.assert({ scope, permission: vbPermissions.forFlowOperation(operationType) })
    }
    const permission = operationType === FlowOperationType.CHANGE_STATUS ? Permission.UPDATE_FLOW_STATUS : Permission.WRITE_FLOW
    await assertRoleHasPermission(principal, projectId, permission, log)
}

export const rbacService = (log: FastifyBaseLogger) => ({
    async assertPrinicpalAccessToProject({ principal, permission, projectId }: { principal: Principal, permission: Permission | undefined, projectId: string }): Promise<void> {
        switch (principal.type) {
            case PrincipalType.USER:
                await assertRoleHasPermission(principal, projectId, permission, log)
                return
            case PrincipalType.ENGINE:
                if (principal.projectId !== projectId) {
                    throw denied()
                }
                return
            case PrincipalType.SERVICE: {
                const platformId = await projectService(log).getPlatformId(projectId)
                if (platformId !== principal.platform.id) {
                    throw denied()
                }
                return
            }
            case PrincipalType.WORKER:
                return
            default:
                throw denied()
        }
    },
})

function denied(): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.AUTHORIZATION, params: { message: 'Not allowed to access this project' } })
}
