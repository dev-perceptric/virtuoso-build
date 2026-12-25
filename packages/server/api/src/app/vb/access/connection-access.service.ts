import { ActivepiecesError, ErrorCode } from '@activepieces/core-utils'
import { AppConnectionScope, AppConnectionWithoutSensitiveData } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { ArrayContains } from 'typeorm'
import { appConnectionService } from '../../app-connection/app-connection-service/app-connection-service'
import { AppConnectionEntity } from '../../app-connection/app-connection.entity'
import { repoFactory } from '../../core/db/repo-factory'
import { ConnectionAccess, vbConnectionAccess } from './connection-access'

const connectionRepo = repoFactory(AppConnectionEntity)

export const vbConnectionAccessService = (log: FastifyBaseLogger) => ({
    async change({ id, projectId, platformId, userId, access }: ChangeParams): Promise<AppConnectionWithoutSensitiveData> {
        const service = appConnectionService(log)
        const connection = await service.getOnePublicOrThrow({ id, projectId, platformId })
        if (access === 'private') {
            assertCanBecomePrivate({ connection, userId })
        }
        await connectionRepo().update(
            { id, platformId, projectIds: ArrayContains([projectId]), privateToUserId: vbConnectionAccess.usableByCurrentUser() },
            { privateToUserId: access === 'private' ? userId : null },
        )
        return service.getOneOrThrowWithoutValue({ id, projectId, platformId })
    },
})

function assertCanBecomePrivate({ connection, userId }: { connection: AppConnectionWithoutSensitiveData, userId: string }): void {
    if (connection.scope !== AppConnectionScope.PROJECT || connection.projectIds.length > 1) {
        throw refused('A connection shared across projects cannot be made private')
    }
    if (connection.ownerId !== userId) {
        throw refused('Only the person who added this connection can make it private')
    }
    if ((connection.flowIds ?? []).length > 0) {
        throw refused('A flow uses this connection, so it must stay shared with the team')
    }
}

function refused(message: string): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message } })
}

type ChangeParams = {
    id: string
    projectId: string
    platformId: string
    userId: string
    access: ConnectionAccess
}
