import { ActivepiecesError, ErrorCode, isNil } from '@activepieces/core-utils'
import { JobData, OPEN_SOURCE_PLAN, PlatformPlanLimits } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../../core/db/repo-factory'
import { system } from '../../helper/system/system'
import { AppSystemProp } from '../../helper/system/system-props'
import { PlatformEntity } from '../../platform/platform.entity'
import { ProjectEntity } from '../../project/project-entity'

const platformRepo = repoFactory(PlatformEntity)
const projectRepo = repoFactory(ProjectEntity)

export const companySpaces = {
    isEnabled(): boolean {
        return system.getBoolean(AppSystemProp.VB_COMPANY_SPACES) === true
    },
    async isServerOperator({ platformId }: CompanyParams): Promise<boolean> {
        return !companySpaces.isEnabled() || await companySpaces.operatorId() === platformId
    },
    async operatorId(): Promise<string | null> {
        const [oldest] = await platformRepo().find({ select: { id: true }, order: { created: 'ASC' }, take: 1 })
        return oldest?.id ?? null
    },
    async hasNoCompanies(): Promise<boolean> {
        return !(await platformRepo().exists())
    },
    async assertServerOperator({ platformId }: CompanyParams): Promise<void> {
        if (await companySpaces.isServerOperator({ platformId })) {
            return
        }
        throw new ActivepiecesError({
            code: ErrorCode.AUTHORIZATION,
            params: { message: 'Only the server operator can do this' },
        })
    },
    async planFor({ platformId }: CompanyParams): Promise<PlatformPlanLimits> {
        if (!companySpaces.isEnabled()) {
            return { ...OPEN_SOURCE_PLAN }
        }
        return {
            ...OPEN_SOURCE_PLAN,
            projectRolesEnabled: true,
            billedTeamProjectsLimit: null,
            customPiecesEnabled: await companySpaces.isServerOperator({ platformId }),
        }
    },
    async withCurrentCompany({ jobData, log }: { jobData: JobData, log: FastifyBaseLogger }): Promise<JobData> {
        if (!companySpaces.isEnabled() || !('projectId' in jobData) || isNil(jobData.projectId)) {
            return jobData
        }
        const project = await projectRepo().findOne({ select: { id: true, platformId: true }, where: { id: jobData.projectId }, withDeleted: true })
        if (isNil(project) || project.platformId === jobData.platformId) {
            return jobData
        }
        log.info({ project: { id: project.id }, platform: { id: project.platformId } }, '[companySpaces] Job was queued before its project moved to another company')
        return { ...jobData, platformId: project.platformId }
    },
}

type CompanyParams = {
    platformId: string
}
