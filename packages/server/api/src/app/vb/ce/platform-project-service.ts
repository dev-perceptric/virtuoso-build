import { ActivepiecesError, ErrorCode, isNil } from '@activepieces/core-utils'
import { FlowStatus, PiecesFilterType, Project, ProjectType, ProjectWithLimits } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { flowRepo } from '../../flows/flow/flow.repo'
import { projectRepo } from '../../project/project-repo'
import { projectMemberRepo } from './project-members'

export const platformProjectService = (log: FastifyBaseLogger) => ({
    async deletePersonalProjectForUser({ userId, platformId }: { userId: string, platformId: string }): Promise<void> {
        const project = await projectRepo().findOneBy({ ownerId: userId, platformId, type: ProjectType.PERSONAL })
        if (isNil(project)) {
            return
        }
        await projectRepo().delete({ id: project.id, platformId })
        log.info({ project: { id: project.id }, user: { id: userId } }, 'Deleted personal project')
    },
    async getWithPlanAndUsageOrThrow(projectId: string): Promise<ProjectWithLimits> {
        const project = await projectRepo().findOneBy({ id: projectId })
        if (isNil(project)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityId: projectId, entityType: 'project' } })
        }
        return enrichProject(project)
    },
    async deleteProject({ projectId, platformId }: { projectId: string, platformId: string }): Promise<void> {
        await projectRepo().delete({ id: projectId, platformId })
        log.info({ project: { id: projectId } }, 'Deleted project')
    },
    enrichProject,
})

async function enrichProject(project: Project): Promise<ProjectWithLimits> {
    const [totalFlows, activeFlows, totalUsers, lastFlow] = await Promise.all([
        flowRepo().countBy({ projectId: project.id }),
        flowRepo().countBy({ projectId: project.id, status: FlowStatus.ENABLED }),
        projectMemberRepo().countBy({ projectId: project.id }),
        flowRepo().findOne({ where: { projectId: project.id }, order: { updated: 'DESC' } }),
    ])
    const { deleted: _deleted, ...rest } = project
    return {
        ...rest,
        plan: {
            id: project.id,
            created: project.created,
            updated: project.updated,
            projectId: project.id,
            locked: false,
            name: 'open-source',
            piecesFilterType: PiecesFilterType.NONE,
            pieces: [],
            activeFlowsLimit: null,
        },
        analytics: {
            totalUsers: totalUsers + 1,
            activeUsers: totalUsers + 1,
            totalFlows,
            activeFlows,
            lastFlowUpdated: lastFlow?.updated ?? null,
        },
    }
}
