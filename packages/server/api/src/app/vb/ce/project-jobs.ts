import { FastifyBaseLogger } from 'fastify'
import { projectRepo } from '../../project/project-repo'
import { vbLibraryService } from '../library/library.service'

export const platformProjectBackgroundJobs = (log: FastifyBaseLogger) => ({
    async hardDeleteProjectHandler({ projectId, platformId }: { projectId: string, platformId: string }): Promise<void> {
        await vbLibraryService(log).removeProjectFiles({ projectId })
        await projectRepo().delete({ id: projectId, platformId })
        log.info({ project: { id: projectId } }, 'Hard deleted project')
    },
})
