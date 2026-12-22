import { ActivepiecesError, apId, Cursor, ErrorCode, isNil, ProjectRole, SeekPage } from '@activepieces/core-utils'
import { DefaultProjectRole, Permission, ProjectMember, ProjectMemberWithUser } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { In, IsNull } from 'typeorm'
import { userIdentityRepository } from '../../authentication/user-identity/user-identity-service'
import { repoFactory } from '../../core/db/repo-factory'
import { mcpGrantRevocation } from '../../mcp/oauth/token/mcp-grant-revocation'
import { projectService } from '../../project/project-service'
import { userRepo, userService } from '../../user/user-service'
import { ProjectMemberEntity, ProjectRoleEntity } from './project-members.entity'

export const projectMemberRepo = repoFactory(ProjectMemberEntity)
export const projectRoleRepo = repoFactory(ProjectRoleEntity)

export const projectRoleService = {
    async getOneOrThrow({ name, platformId }: { name: string, platformId: string }): Promise<ProjectRole> {
        const role = await projectRoleRepo().findOne({
            where: [
                { name, platformId },
                { name, platformId: IsNull() },
            ],
        })
        if (isNil(role)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { message: `project_role_not_found name=${name}` } })
        }
        return role
    },
    async getOneOrThrowById({ id }: { id: string }): Promise<ProjectRole> {
        const role = await projectRoleRepo().findOneBy({ id })
        if (isNil(role)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { message: `project_role_not_found id=${id}` } })
        }
        return role
    },
    async list({ platformId }: { platformId: string }): Promise<SeekPage<ProjectRole>> {
        const roles = await projectRoleRepo().find({
            where: [{ platformId }, { platformId: IsNull() }],
            order: { name: 'ASC' },
        })
        return { data: roles, next: null, previous: null }
    },
}

export const projectMemberService = (log: FastifyBaseLogger) => ({
    async upsert({ projectId, userId, projectRoleName }: { projectId: string, userId: string, projectRoleName: string }): Promise<ProjectMember> {
        const platformId = await projectService(log).getPlatformId(projectId)
        const role = await projectRoleService.getOneOrThrow({ name: projectRoleName, platformId })
        const existing = await projectMemberRepo().findOneBy({ projectId, userId })
        const member = {
            id: existing?.id ?? apId(),
            platformId,
            projectId,
            userId,
            projectRoleId: role.id,
        }
        await projectMemberRepo().upsert(member, ['projectId', 'userId'])
        return projectMemberRepo().findOneByOrFail({ projectId, userId })
    },
    async updateRole({ id, platformId, roleName }: { id: string, platformId: string, roleName: string }): Promise<ProjectMember> {
        const member = await getMemberOrThrow({ id, platformId })
        const updated = await this.upsert({ projectId: member.projectId, userId: member.userId, projectRoleName: roleName })
        await mcpGrantRevocation.revokeActiveGrants({ scope: { userId: member.userId, platformId }, log })
        return updated
    },
    async delete({ id, platformId }: { id: string, platformId: string }): Promise<void> {
        const member = await getMemberOrThrow({ id, platformId })
        await projectMemberRepo().delete({ id: member.id, platformId })
        await mcpGrantRevocation.revokeActiveGrants({ scope: { userId: member.userId, platformId }, log })
    },
    async getRole({ projectId, userId }: { projectId: string, userId: string }): Promise<ProjectRole | null> {
        const project = await projectService(log).getOne(projectId)
        if (isNil(project)) {
            return null
        }
        const user = await userService(log).getOneOrFail({ id: userId })
        if (user.platformId !== project.platformId) {
            return null
        }
        if (project.ownerId === userId || userService(log).isUserPrivileged(user)) {
            return projectRoleService.getOneOrThrow({ name: DefaultProjectRole.ADMIN, platformId: project.platformId })
        }
        const member = await projectMemberRepo().findOneBy({ projectId, userId })
        if (isNil(member)) {
            return null
        }
        return projectRoleService.getOneOrThrowById({ id: member.projectRoleId })
    },
    async hasPermissionOnAnyProject({ userId, platformId, permission }: { userId: string, platformId: string, permission: Permission }): Promise<boolean> {
        const projectIds = await this.listProjectIdsWithPermission({ userId, platformId, permission })
        return projectIds.length > 0
    },
    async listProjectIdsWithPermission({ userId, platformId, permission }: { userId: string, platformId: string, permission: Permission }): Promise<string[]> {
        const members = await projectMemberRepo().find({ where: { userId, platformId } })
        if (members.length === 0) {
            return []
        }
        const roles = await projectRoleRepo().findBy({ id: In(members.map((member) => member.projectRoleId)) })
        const allowedRoleIds = new Set(roles.filter((role) => role.permissions.includes(permission)).map((role) => role.id))
        return members.filter((member) => allowedRoleIds.has(member.projectRoleId)).map((member) => member.projectId)
    },
    async list({ platformId, projectId, projectRoleId, limit }: { platformId: string, projectId: string, cursorRequest: Cursor | null, limit: number, projectRoleId: string | undefined }): Promise<SeekPage<ProjectMemberWithUser>> {
        const members = await projectMemberRepo().find({
            where: { platformId, projectId, ...(isNil(projectRoleId) ? {} : { projectRoleId }) },
            take: limit,
            order: { created: 'ASC' },
        })
        if (members.length === 0) {
            return { data: [], next: null, previous: null }
        }
        const project = await projectService(log).getOneOrThrow(projectId)
        const users = await userRepo().findBy({ platformId, id: In(members.map((member) => member.userId)) })
        const identities = await userIdentityRepository().findBy({ id: In(users.map((user) => user.identityId)) })
        const roles = await projectRoleRepo().findBy({ id: In(members.map((member) => member.projectRoleId)) })
        const usersById = new Map(users.map((user) => [user.id, user]))
        const identitiesById = new Map(identities.map((identity) => [identity.id, identity]))
        const rolesById = new Map(roles.map((role) => [role.id, role]))
        const data = members.flatMap((member) => {
            const user = usersById.get(member.userId)
            const identity = isNil(user) ? undefined : identitiesById.get(user.identityId)
            const projectRole = rolesById.get(member.projectRoleId)
            if (isNil(user) || isNil(identity) || isNil(projectRole)) {
                return []
            }
            return [{
                ...member,
                user: {
                    id: user.id,
                    email: identity.email,
                    firstName: identity.firstName,
                    lastName: identity.lastName,
                    platformId: user.platformId,
                    platformRole: user.platformRole,
                    status: user.status,
                    externalId: user.externalId,
                    created: user.created,
                    updated: user.updated,
                    lastActiveDate: user.lastActiveDate,
                    imageUrl: identity.imageUrl,
                },
                projectRole,
                project: { id: project.id, displayName: project.displayName },
            }]
        })
        return { data, next: null, previous: null }
    },
})

async function getMemberOrThrow({ id, platformId }: { id: string, platformId: string }): Promise<ProjectMember> {
    const member = await projectMemberRepo().findOneBy({ id, platformId })
    if (isNil(member)) {
        throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'project_member', entityId: id } })
    }
    return member
}
