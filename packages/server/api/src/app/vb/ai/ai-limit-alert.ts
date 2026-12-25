import { PlatformRole, UserStatus } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../../core/db/repo-factory'
import { rejectedPromiseHandler } from '../../helper/promise-handler'
import { userService } from '../../user/user-service'
import { emailService } from '../ce/email'
import { returnedRows } from '../db/returned-rows'
import { VbAiLimitEntity } from './ai-usage.entity'

const limitRepo = repoFactory(VbAiLimitEntity)

export const vbAiLimitAlert = (log: FastifyBaseLogger) => ({
    async send({ kind, platformId, month, usedUsd, limitUsd }: SendParams): Promise<void> {
        if (!await claim({ kind, platformId, month })) {
            return
        }
        log.info({ platform: { id: platformId }, alert: { kind } }, '[vbAiLimitAlert#send] Telling admins about the AI limit')
        rejectedPromiseHandler(emailAdmins({ kind, platformId, usedUsd, limitUsd, log }), log)
    },
})

async function emailAdmins({ kind, platformId, usedUsd, limitUsd, log }: EmailAdminsParams): Promise<void> {
    const admins = await userService(log).getByPlatformRole(platformId, PlatformRole.ADMIN)
    const active = admins.filter((admin) => admin.status === UserStatus.ACTIVE)
    await Promise.allSettled(active.map((admin) => emailService(log).sendAiLimit({ email: admin.identity.email, kind, usedUsd, limitUsd })))
}

async function claim({ kind, platformId, month }: ClaimParams): Promise<boolean> {
    const result: unknown = await limitRepo().query(CLAIM_SQL[kind], [platformId, month])
    return returnedRows.count(result) === 1
}

const CLAIM_SQL = {
    near: 'UPDATE "vb_ai_limit" SET "warnedMonth" = $2 WHERE "platformId" = $1 AND "warnedMonth" IS DISTINCT FROM $2 AND "stoppedMonth" IS DISTINCT FROM $2 RETURNING "id"',
    stopped: 'UPDATE "vb_ai_limit" SET "stoppedMonth" = $2 WHERE "platformId" = $1 AND "stoppedMonth" IS DISTINCT FROM $2 RETURNING "id"',
}

type ClaimParams = {
    kind: 'near' | 'stopped'
    platformId: string
    month: string
}

type SendParams = ClaimParams & {
    usedUsd: number
    limitUsd: number
}

type EmailAdminsParams = Omit<SendParams, 'month'> & {
    log: FastifyBaseLogger
}
