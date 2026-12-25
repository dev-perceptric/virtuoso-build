import { isNil, tryCatch } from '@activepieces/core-utils'
import { FastifyBaseLogger } from 'fastify'
import { rejectedPromiseHandler } from '../../helper/promise-handler'
import { projectRepo } from '../../project/project-service'
import { vbActingUser } from '../access/acting-user'
import { agentTools } from '../agents/agent-tools'
import { ToolCallResult } from '../agents/agent-types'
import { vbAgentRuntime, vbAgentService } from '../agents/agent.service'
import { vbChatTools } from '../chat/chat-tools'
import { vbChatService } from '../chat/chat.service'
import { vbSlackQueue } from '../slack/slack-queue'
import { ApprovalView, VbApproval } from './approval-types'
import { approvalPayload, vbApprovalService } from './approval.service'

export const vbApprovalDecisions = (log: FastifyBaseLogger) => ({
    async approve({ id, projectId, userId }: Decision): Promise<ApprovalView> {
        const service = vbApprovalService(log)
        const approval = await service.getForUserOrThrow({ id, projectId, userId })
        const claimed = await service.claim({ id, projectId, userId })
        if (claimed) {
            const { data: result, error } = await tryCatch(() => vbActingUser.run({ userId: approval.userId, fn: () => execute({ approval, log }) }))
            if (!isNil(error)) {
                log.warn({ error, approval: { id } }, '[vbApprovalDecisions#approve] The approved action failed')
            }
            await service.saveResult({ id, projectId, ok: result?.ok ?? false, output: result?.output ?? { error: 'action_failed' } })
            rejectedPromiseHandler(this.carryOn(approval), log)
        }
        return service.view(await service.getForUserOrThrow({ id, projectId, userId }))
    },
    async decline({ id, projectId, userId }: Decision): Promise<ApprovalView> {
        const service = vbApprovalService(log)
        const approval = await service.getForUserOrThrow({ id, projectId, userId })
        const declined = await service.decline({ id, projectId, userId })
        if (declined) {
            rejectedPromiseHandler(this.carryOn(approval), log)
        }
        return service.view(await service.getForUserOrThrow({ id, projectId, userId }))
    },
    async carryOn({ id, projectId, turnId, agentRunId, slackThreadId }: VbApproval): Promise<void> {
        if (!isNil(slackThreadId)) {
            await vbSlackQueue(log).tell({ type: 'card', approvalId: id, projectId })
        }
        if (!isNil(turnId)) {
            const messageId = await vbChatService(log).followUp({ projectId, turnId })
            if (!isNil(messageId) && !isNil(slackThreadId)) {
                await vbSlackQueue(log).tell({ type: 'say', threadId: slackThreadId, projectId, messageId })
            }
        }
        if (!isNil(agentRunId)) {
            await vbAgentService(log).resumeWhenAnswered({ runId: agentRunId, projectId })
        }
    },
})

async function execute({ approval, log }: { approval: VbApproval, log: FastifyBaseLogger }): Promise<ToolCallResult> {
    const { projectId, userId } = approval
    const payload = approvalPayload.parse(approval)
    switch (payload.type) {
        case 'piece': {
            const project = await projectRepo().findOneByOrFail({ id: projectId })
            const result = await vbAgentRuntime.runAction({ log, projectId, platformId: project.platformId, step: payload.step })
            return { ok: result.ok, output: agentTools.censor(result.output) }
        }
        case 'chat_tool':
            return isNil(userId)
                ? { ok: false, output: { error: 'tool_is_off' } }
                : vbChatTools.runBuiltIn({ projectId, userId, tool: payload.tool, input: payload.input, log })
        case 'outside_tool':
            return vbChatTools.runOutside({ projectId, serverId: payload.serverId, tool: payload.tool, input: payload.input, log })
    }
}

type Decision = {
    id: string
    projectId: string
    userId: string
}
