import { ActivepiecesError, ErrorCode, isNil } from '@activepieces/core-utils'
import { AppConnectionWithoutSensitiveData } from '@activepieces/shared'
import { ArrayContains, Equal, FindOperator, IsNull, Or } from 'typeorm'
import { AppConnectionEntity, AppConnectionSchema } from '../../app-connection/app-connection.entity'
import { repoFactory } from '../../core/db/repo-factory'
import { vbActingUser } from './acting-user'

const connectionRepo = repoFactory(AppConnectionEntity)

export const vbConnectionAccess = {
    usableByCurrentUser(): FindOperator<string> {
        const userId = vbActingUser.current()
        return isNil(userId) ? IsNull() : Or(IsNull(), Equal(userId))
    },
    ownerOfNewLogin({ access }: { access: ConnectionAccess | undefined }): string | undefined {
        if (access !== 'private') {
            return undefined
        }
        const userId = vbActingUser.current()
        if (isNil(userId)) {
            throw invalid('Only a signed-in person can make a private connection')
        }
        return userId
    },
    async assertMayWrite({ externalId, platformId, projectIds }: { externalId: string, platformId: string, projectIds: string[] }): Promise<void> {
        const owners = await privateOwners({ externalId, platformId, projectIds })
        const userId = vbActingUser.current()
        if (owners.some((ownerId) => ownerId !== userId)) {
            throw new ActivepiecesError({ code: ErrorCode.AUTHORIZATION, params: { message: 'This connection belongs to someone else' } })
        }
    },
    async assertJobMayUse({ externalId, projectId, platformId, jobId }: { externalId: string, projectId: string, platformId: string, jobId: string }): Promise<void> {
        const owners = await privateOwners({ externalId, platformId, projectIds: [projectId] })
        if (owners.length === 0) {
            return
        }
        const userId = await vbActingUser.ofJob(jobId)
        if (owners.some((ownerId) => ownerId !== userId)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'AppConnection', entityId: `externalId=${externalId}` } })
        }
    },
    assertTeamLogin(connection: Pick<AppConnectionWithoutSensitiveData, 'privateToUserId'>): void {
        if (!isNil(connection.privateToUserId)) {
            throw invalid('Flows need a team connection. Share this connection with the team first')
        }
    },
    async describe({ externalId, projectId, platformId }: { externalId: string | null, projectId: string, platformId: string }): Promise<ConnectionSummary> {
        const connection = isNil(externalId) ? null : await connectionRepo().findOneBy({
            externalId,
            platformId,
            projectIds: ArrayContains([projectId]),
            privateToUserId: vbConnectionAccess.usableByCurrentUser(),
        })
        return { name: connection?.displayName ?? null, isPrivate: !isNil(connection?.privateToUserId), isMissing: !isNil(externalId) && isNil(connection) }
    },
}

async function privateOwners({ externalId, platformId, projectIds }: { externalId: string, platformId: string, projectIds: string[] }): Promise<string[]> {
    const connections: Pick<AppConnectionSchema, 'privateToUserId'>[] = await connectionRepo().find({
        select: ['id', 'privateToUserId'],
        where: { externalId, platformId, projectIds: ArrayContains(projectIds) },
    })
    return connections.flatMap((connection) => isNil(connection.privateToUserId) ? [] : [connection.privateToUserId])
}

function invalid(message: string): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message } })
}

export type ConnectionAccess = 'private' | 'team'

type ConnectionSummary = {
    name: string | null
    isPrivate: boolean
    isMissing: boolean
}
