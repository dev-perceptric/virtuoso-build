import { AsyncLocalStorage } from 'async_hooks'
import { isNil } from '@activepieces/core-utils'
import { McpToolDefinition, Principal, PrincipalType, WorkerJobType } from '@activepieces/shared'
import { FastifyReply, FastifyRequest } from 'fastify'
import { distributedStore } from '../../database/redis-connections'

const storage = new AsyncLocalStorage<ActingUser>()

export const vbActingUser = {
    current(): string | null {
        return storage.getStore()?.userId ?? null
    },
    run<T>({ userId, fn }: { userId: string | null, fn: () => T }): T {
        return storage.run({ userId }, fn)
    },
    requestHook(request: FastifyRequest, _reply: FastifyReply, done: () => void): void {
        const principal: Principal | undefined = request.principal
        const userId = principal?.type === PrincipalType.USER ? principal.id : null
        storage.run({ userId }, done)
    },
    wrapTools({ userId, tools }: { userId: string | null | undefined, tools: McpToolDefinition[] }): McpToolDefinition[] {
        return tools.map((tool) => ({
            ...tool,
            execute: (args) => storage.run({ userId: userId ?? null }, () => tool.execute(args)),
        }))
    },
    async rememberJob({ jobId, jobType }: { jobId: string, jobType: WorkerJobType }): Promise<void> {
        const userId = vbActingUser.current()
        if (isNil(userId) || !JOBS_RUN_FOR_A_PERSON.includes(jobType)) {
            return
        }
        await distributedStore.put(jobKey(jobId), userId, JOB_TTL_SECONDS)
    },
    async ofJob(jobId: string): Promise<string | null> {
        return distributedStore.get<string>(jobKey(jobId))
    },
}

function jobKey(jobId: string): string {
    return `vb:acting-user:${jobId}`
}

const JOB_TTL_SECONDS = 60 * 60
const JOBS_RUN_FOR_A_PERSON: WorkerJobType[] = [WorkerJobType.EXECUTE_ACTION, WorkerJobType.EXECUTE_PROPERTY]

type ActingUser = {
    userId: string | null
}
