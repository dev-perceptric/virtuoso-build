import { isNil, tryCatch } from '@activepieces/core-utils'
import { FastifyBaseLogger } from 'fastify'
import { vbLibraryQueue } from './library-queue'
import { vbLibrarySettings } from './library-settings'
import { vbLibraryVectors } from './library-vectors'

export const vbLibraryRuntime = (log: FastifyBaseLogger) => ({
    async startInApp(): Promise<void> {
        if (!vbLibrarySettings.isOn()) {
            return
        }
        if (vbLibrarySettings.hasOwnIndexer()) {
            await vbLibraryVectors.ensure(log)
            return
        }
        const { error } = await tryCatch(() => vbLibraryQueue(log).startIndexer())
        if (!isNil(error)) {
            log.error({ error }, '[vbLibraryRuntime] Could not start reading websites and files')
        }
    },
    async stop(): Promise<void> {
        await vbLibraryQueue(log).close()
    },
})
