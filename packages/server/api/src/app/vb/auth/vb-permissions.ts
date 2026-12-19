import { ActivepiecesError, ErrorCode, isNil, Permission } from '@activepieces/core-utils'
import { FlowOperationType, Principal, PrincipalType, VbPrincipalScope } from '@activepieces/shared'

export const vbPermissions = {
    scopeOf(principal: Principal): VbPrincipalScope | undefined {
        return principal.type === PrincipalType.USER ? principal.vb : undefined
    },
    requiredFor(permission: Permission): VbPermission {
        return PERMISSION_MAP[permission]
    },
    has({ scope, permission }: { scope: VbPrincipalScope, permission: VbPermission }): boolean {
        return scope.permissions.includes(permission)
    },
    assertProject({ scope, projectId }: { scope: VbPrincipalScope, projectId: string }): void {
        if (scope.projectId !== projectId) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'project', entityId: projectId },
            })
        }
    },
    assert({ scope, permission }: { scope: VbPrincipalScope, permission: VbPermission }): void {
        if (!scope.permissions.includes(permission)) {
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: { message: `Missing permission ${permission}` },
            })
        }
    },
    assertAccess({ scope, projectId, permission }: { scope: VbPrincipalScope, projectId: string, permission: Permission | undefined }): void {
        vbPermissions.assertProject({ scope, projectId })
        vbPermissions.assert({ scope, permission: isNil(permission) ? VbPermission.READ : PERMISSION_MAP[permission] })
    },
    forFlowOperation(operationType: FlowOperationType): VbPermission {
        return PUBLISH_OPERATIONS.includes(operationType) ? VbPermission.PUBLISH : VbPermission.WRITE
    },
}

export enum VbPermission {
    READ = 'automations:read',
    WRITE = 'automations:write',
    PUBLISH = 'automations:publish',
    ADMIN = 'workspace:admin',
}

const PUBLISH_OPERATIONS: FlowOperationType[] = [FlowOperationType.LOCK_AND_PUBLISH, FlowOperationType.CHANGE_STATUS]

const PERMISSION_MAP: Record<Permission, VbPermission> = {
    [Permission.READ_APP_CONNECTION]: VbPermission.READ,
    [Permission.READ_FLOW]: VbPermission.READ,
    [Permission.READ_RUN]: VbPermission.READ,
    [Permission.READ_FOLDER]: VbPermission.READ,
    [Permission.READ_TABLE]: VbPermission.READ,
    [Permission.READ_MCP]: VbPermission.READ,
    [Permission.READ_KNOWLEDGE_BASE]: VbPermission.READ,
    [Permission.READ_VARIABLE]: VbPermission.READ,
    [Permission.READ_AGENT]: VbPermission.READ,
    [Permission.READ_PROJECT]: VbPermission.READ,
    [Permission.READ_ALERT]: VbPermission.READ,
    [Permission.READ_PROJECT_MEMBER]: VbPermission.READ,
    [Permission.READ_INVITATION]: VbPermission.READ,
    [Permission.READ_PROJECT_RELEASE]: VbPermission.READ,
    [Permission.WRITE_APP_CONNECTION]: VbPermission.WRITE,
    [Permission.REPLACE_APP_CONNECTION]: VbPermission.WRITE,
    [Permission.WRITE_FLOW]: VbPermission.WRITE,
    [Permission.WRITE_RUN]: VbPermission.WRITE,
    [Permission.WRITE_FOLDER]: VbPermission.WRITE,
    [Permission.WRITE_TABLE]: VbPermission.WRITE,
    [Permission.WRITE_MCP]: VbPermission.WRITE,
    [Permission.WRITE_KNOWLEDGE_BASE]: VbPermission.WRITE,
    [Permission.WRITE_VARIABLE]: VbPermission.WRITE,
    [Permission.WRITE_AGENT]: VbPermission.WRITE,
    [Permission.UPDATE_FLOW_STATUS]: VbPermission.PUBLISH,
    [Permission.PUBLISH_SENSITIVE_FLOW_ACCESS]: VbPermission.PUBLISH,
    [Permission.WRITE_PROJECT_RELEASE]: VbPermission.PUBLISH,
    [Permission.WRITE_PROJECT]: VbPermission.ADMIN,
    [Permission.WRITE_ALERT]: VbPermission.ADMIN,
    [Permission.WRITE_INVITATION]: VbPermission.ADMIN,
    [Permission.WRITE_PROJECT_MEMBER]: VbPermission.ADMIN,
}
