import { ProjectType } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { projectRepo } from '../../project/project-repo'
import { projectService } from '../../project/project-service'
import { userRepo } from '../../user/user-service'

export const personalProjectsService = (log: FastifyBaseLogger) => ({
    async createMissingHandler({ platformId, onlyUserIds }: CreateMissingParams): Promise<void> {
        const users = await userRepo().findBy({ platformId })
        const targets = users.filter((user) => onlyUserIds === undefined || onlyUserIds.includes(user.id))
        for (const user of targets) {
            const existing = await projectRepo().findOneBy({ ownerId: user.id, platformId, type: ProjectType.PERSONAL })
            if (existing === null) {
                await projectService(log).create({
                    ownerId: user.id,
                    platformId,
                    displayName: 'Personal',
                    type: ProjectType.PERSONAL,
                })
            }
        }
    },
    async summary({ platformId }: { platformId: string }): Promise<{ personalProjectCount: number }> {
        const personalProjectCount = await projectRepo().countBy({ platformId, type: ProjectType.PERSONAL })
        return { personalProjectCount }
    },
})

type CreateMissingParams = {
    platformId: string
    runId: string
    afterUserId?: string
    onlyUserIds?: string[]
    failedUserIds?: string[]
}
