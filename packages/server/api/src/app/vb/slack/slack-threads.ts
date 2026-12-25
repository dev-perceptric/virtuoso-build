import { apId, isNil } from '@activepieces/core-utils'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../../core/db/repo-factory'
import { vbChatService } from '../chat/chat.service'
import { VbSlackThread, VbSlackWorkspace } from './slack-types'
import { VbSlackThreadEntity } from './slack.entity'

const threadRepo = repoFactory(VbSlackThreadEntity)

export const vbSlackThreads = (log: FastifyBaseLogger) => ({
    async getOrStart({ workspace, userId, channelId, threadTs, isPrivate }: StartParams): Promise<VbSlackThread> {
        const place = { workspaceId: workspace.id, channelId, threadTs, userId }
        const known = await threadRepo().findOneBy(place)
        if (!isNil(known)) {
            return known
        }
        const conversation = await vbChatService(log).create({ projectId: workspace.projectId, userId })
        await threadRepo().createQueryBuilder().insert().values({ id: apId(), ...place, conversationId: conversation.id, isPrivate }).orIgnore().execute()
        const thread = await threadRepo().findOneByOrFail(place)
        if (thread.conversationId !== conversation.id) {
            await vbChatService(log).delete({ id: conversation.id, projectId: workspace.projectId, userId })
        }
        return thread
    },
    async getOne({ id }: { id: string }): Promise<VbSlackThread | null> {
        return threadRepo().findOneBy({ id })
    },
})

type StartParams = {
    workspace: VbSlackWorkspace
    userId: string
    channelId: string
    threadTs: string
    isPrivate: boolean
}
