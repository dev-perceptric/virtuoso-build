import { ActivepiecesError, ApId, ErrorCode, isNil, Permission, ProjectRole, SeekPage } from '@activepieces/core-utils'
import { CreatePlatformProjectRequest, GetCurrentProjectMemberRoleQuery, ListProjectMembersRequestQuery, ListProjectRequestForPlatformQueryParams, PrincipalType, ProjectMember, ProjectMemberWithUser, ProjectType, ProjectWithLimits, UpdateProjectMemberRoleRequestBody, UpdateProjectPlatformRequest } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { ProjectResourceType } from '../../core/security/authorization/common'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { projectService } from '../../project/project-service'
import { userService } from '../../user/user-service'
import { vbPermissions } from '../auth/vb-permissions'
import { personalProjectsService } from './personal-projects'
import { platformProjectService } from './platform-project-service'
import { projectMemberService, projectRoleService } from './project-members'
import { ProjectMemberEntity } from './project-members.entity'

export const platformProjectModule: FastifyPluginAsyncZod = async (app) => {
    await app.register(projectController, { prefix: '/v1/projects' })
    await app.register(projectMemberRoleController, { prefix: '/v1/project-members' })
    await app.register(projectRolesController, { prefix: '/v1/project-roles' })
    await app.register(personalProjectsController, { prefix: '/v1/personal-projects' })
}

const projectController: FastifyPluginAsyncZod = async (app) => {
    app.get('/', ListRequest, async (req) => {
        const platformId = req.principal.platform.id
        const user = await userService(req.log).getOneOrFail({ id: req.principal.id })
        const projects = await projectService(req.log).getAllForUser({
            platformId,
            userId: user.id,
            isPrivileged: userService(req.log).isUserPrivileged(user),
            displayName: req.query.displayName,
        })
        const vbScope = vbPermissions.scopeOf(req.principal)
        const filtered = projects.filter((project) =>
            (isNil(vbScope) || project.id === vbScope.projectId)
            && (isNil(req.query.externalId) || project.externalId === req.query.externalId)
            && (isNil(req.query.types) || req.query.types.includes(project.type)))
        const data = await Promise.all(filtered.map((project) => platformProjectService(req.log).enrichProject(project)))
        return { data, next: null, previous: null }
    })

    app.get('/:id', ProjectIdRequest, async (req) => {
        return platformProjectService(req.log).getWithPlanAndUsageOrThrow(req.params.id)
    })

    app.post('/', CreateRequest, async (req, reply) => {
        const project = await projectService(req.log).create({
            ownerId: req.principal.id,
            platformId: req.principal.platform.id,
            displayName: req.body.displayName,
            type: ProjectType.TEAM,
            externalId: req.body.externalId ?? undefined,
            metadata: req.body.metadata ?? undefined,
            maxConcurrentJobs: req.body.maxConcurrentJobs ?? undefined,
            sensitive: req.body.sensitive,
        })
        const enriched = await platformProjectService(req.log).enrichProject(project)
        return reply.status(StatusCodes.CREATED).send(enriched)
    })

    app.post('/:id', UpdateRequest, async (req) => {
        const project = await projectService(req.log).getOneOrThrow(req.params.id)
        await projectService(req.log).update(project.id, {
            type: project.type,
            displayName: req.body.displayName,
            externalId: req.body.externalId,
            metadata: req.body.metadata,
            icon: req.body.icon,
            releasesEnabled: req.body.releasesEnabled,
            notifyFlowOwnerOnFailure: req.body.notifyFlowOwnerOnFailure,
            maxConcurrentJobs: req.body.maxConcurrentJobs,
            executionDataRetentionDays: req.body.executionDataRetentionDays,
            sensitive: req.body.sensitive,
            isDefault: req.body.isDefault,
        })
        return platformProjectService(req.log).getWithPlanAndUsageOrThrow(project.id)
    })

    app.delete('/:id', DeleteRequest, async (req, reply) => {
        const project = await projectService(req.log).getOneOrThrow(req.params.id)
        if (project.platformId !== req.principal.platform.id || project.type === ProjectType.PERSONAL) {
            throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'This project cannot be deleted' } })
        }
        await platformProjectService(req.log).deleteProject({ projectId: project.id, platformId: project.platformId })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })
}

const projectMemberRoleController: FastifyPluginAsyncZod = async (app) => {
    app.get('/', ListMembersRequest, async (req) => {
        return projectMemberService(req.log).list({
            platformId: req.principal.platform.id,
            projectId: req.query.projectId,
            projectRoleId: req.query.projectRoleId,
            cursorRequest: null,
            limit: Math.min(req.query.limit ?? MAX_MEMBERS_PAGE, MAX_MEMBERS_PAGE),
        })
    })

    app.get('/role', RoleRequest, async (req) => {
        return projectMemberService(req.log).getRole({ projectId: req.query.projectId, userId: req.principal.id })
    })

    app.post('/:id', UpdateMemberRequest, async (req) => {
        return projectMemberService(req.log).updateRole({ id: req.params.id, platformId: req.principal.platform.id, roleName: req.body.role })
    })

    app.delete('/:id', DeleteMemberRequest, async (req, reply) => {
        await projectMemberService(req.log).delete({ id: req.params.id, platformId: req.principal.platform.id })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })
}

const projectRolesController: FastifyPluginAsyncZod = async (app) => {
    app.get('/', ListRolesRequest, async (req) => {
        return projectRoleService.list({ platformId: req.principal.platform.id })
    })
}

const personalProjectsController: FastifyPluginAsyncZod = async (app) => {
    app.get('/summary', AdminRequest, async (req) => {
        return personalProjectsService(req.log).summary({ platformId: req.principal.platform.id })
    })
    app.post('/create-missing', AdminRequest, async (req, reply) => {
        await personalProjectsService(req.log).createMissingHandler({ platformId: req.principal.platform.id, runId: req.id })
        return reply.status(StatusCodes.NO_CONTENT).send()
    })
}

const ListRequest = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER, PrincipalType.SERVICE]),
    },
    schema: {
        querystring: ListProjectRequestForPlatformQueryParams,
        response: {
            [StatusCodes.OK]: SeekPage(ProjectWithLimits),
        },
    },
}

const ProjectIdRequest = {
    config: {
        security: securityAccess.project([PrincipalType.USER, PrincipalType.SERVICE], undefined, {
            type: ProjectResourceType.PARAM,
            paramKey: 'id',
        }),
    },
    schema: {
        params: z.object({ id: ApId }),
        response: {
            [StatusCodes.OK]: ProjectWithLimits,
        },
    },
}

const CreateRequest = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
    },
    schema: {
        body: CreatePlatformProjectRequest,
        response: {
            [StatusCodes.CREATED]: ProjectWithLimits,
        },
    },
}

const UpdateRequest = {
    config: {
        security: securityAccess.project([PrincipalType.USER, PrincipalType.SERVICE], Permission.WRITE_PROJECT, {
            type: ProjectResourceType.PARAM,
            paramKey: 'id',
        }),
    },
    schema: {
        params: z.object({ id: ApId }),
        body: UpdateProjectPlatformRequest,
        response: {
            [StatusCodes.OK]: ProjectWithLimits,
        },
    },
}

const DeleteRequest = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
    },
    schema: {
        params: z.object({ id: ApId }),
    },
}

const MAX_MEMBERS_PAGE = 100

const ListMembersRequest = {
    config: {
        security: securityAccess.project([PrincipalType.USER, PrincipalType.SERVICE], Permission.READ_PROJECT_MEMBER, {
            type: ProjectResourceType.QUERY,
        }),
    },
    schema: {
        querystring: ListProjectMembersRequestQuery,
        response: {
            [StatusCodes.OK]: SeekPage(ProjectMemberWithUser),
        },
    },
}

const RoleRequest = {
    config: {
        security: securityAccess.project([PrincipalType.USER], undefined, {
            type: ProjectResourceType.QUERY,
        }),
    },
    schema: {
        querystring: GetCurrentProjectMemberRoleQuery,
        response: {
            [StatusCodes.OK]: z.nullable(ProjectRole),
        },
    },
}

const memberSecurity = securityAccess.project([PrincipalType.USER, PrincipalType.SERVICE], Permission.WRITE_PROJECT_MEMBER, {
    type: ProjectResourceType.TABLE,
    tableName: ProjectMemberEntity,
})

const UpdateMemberRequest = {
    config: {
        security: memberSecurity,
    },
    schema: {
        params: z.object({ id: ApId }),
        body: UpdateProjectMemberRoleRequestBody,
        response: {
            [StatusCodes.OK]: ProjectMember,
        },
    },
}

const DeleteMemberRequest = {
    config: {
        security: memberSecurity,
    },
    schema: {
        params: z.object({ id: ApId }),
    },
}

const ListRolesRequest = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER, PrincipalType.SERVICE]),
    },
    schema: {
        response: {
            [StatusCodes.OK]: SeekPage(ProjectRole),
        },
    },
}

const AdminRequest = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
}
