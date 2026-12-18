import { ActivepiecesError, ErrorCode } from '@activepieces/core-utils'
import { Project } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { projectService } from '../../project/project-service'
import { userService } from '../../user/user-service'

const agentsUnavailable = async (_input?: unknown): Promise<never> => {
    throw new ActivepiecesError({
        code: ErrorCode.FEATURE_DISABLED,
        params: { message: 'Agents run through VirtuosoBuild and are not available here yet' },
    })
}

export const agentHelpers = {
    async getUserProjects({ platformId, userId, log }: { platformId: string, userId: string, log: FastifyBaseLogger }): Promise<Project[]> {
        const user = await userService(log).getOneOrFail({ id: userId })
        const isPrivileged = userService(log).isUserPrivileged(user)
        return projectService(log).getAllForUser({ platformId, userId, isPrivileged })
    },
    async handLockToRedelivery(_params: { conversationId: string, runId: string }): Promise<void> {
        return
    },
    async recoverAllStaleStreamingConversations(_params: { log: FastifyBaseLogger }): Promise<void> {
        return
    },
}

export const agentRetention = (_log: FastifyBaseLogger) => ({
    async deleteStaleFlowStepConversations(): Promise<void> {
        return
    },
})

export const agentRpcHandlers = (_log: FastifyBaseLogger) => ({
    getAgentConfig: agentsUnavailable,
    saveAgentMessages: agentsUnavailable,
    beginAgentTask: agentsUnavailable,
    finishAgentTask: agentsUnavailable,
    saveAgentFile: agentsUnavailable,
    readAgentFile: agentsUnavailable,
    updateAgentProgress: agentsUnavailable,
    heartbeatAgentConversation: agentsUnavailable,
    agentCreditsLeft: agentsUnavailable,
    updateProjectContext: agentsUnavailable,
    executeAgentTool: agentsUnavailable,
    executePieceTool: agentsUnavailable,
    executeKnowledgeBaseTool: agentsUnavailable,
    executeFlowTool: agentsUnavailable,
    updateFlowStepProgress: agentsUnavailable,
    resumeFlowStep: agentsUnavailable,
    sendAgentEmail: agentsUnavailable,
})

export const chatPersonalizationService = (_log: FastifyBaseLogger) => ({
    getConfigForWorker: agentsUnavailable,
    getPrefillConfigForWorker: agentsUnavailable,
    saveResult: agentsUnavailable,
    savePrefill: agentsUnavailable,
    sendProgress: agentsUnavailable,
})

export const chatVisibilityHelper = {
    resolveChatEnabledForUser(_params: { platform: unknown, isEmbedded: boolean }): boolean {
        return false
    },
}

export const agentRunController: FastifyPluginAsyncZod = async () => {
    return
}

export const CONVERSATION_ID_HEADER = 'x-vb-conversation-id'
