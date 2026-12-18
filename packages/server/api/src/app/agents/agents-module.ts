import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { agentRunController } from '../vb/ce/agents'
import { agentToolsController } from './agent-tools-controller'

export const agentsModule: FastifyPluginAsyncZod = async (app) => {
    await app.register(agentToolsController, { prefix: '/v1/projects/:projectId/agent-tools' })
    await app.register(agentRunController, { prefix: '/v1/agents' })
}
