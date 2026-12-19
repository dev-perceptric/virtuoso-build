import { createAction, ExecutionType, PieceAuth, Property } from '@activepieces/pieces-framework'
import { vbClient } from '@activepieces/vb-pieces-common'

export const runAgent = createAction({
  name: 'run_agent',
  displayName: 'Run Agent',
  description: 'Hands a task to one of your agents and waits for its answer.',
  requireAuth: false,
  props: {
    agent: Property.Dropdown({
      auth: PieceAuth.None(),
      displayName: 'Agent',
      required: true,
      refreshers: [],
      options: async (_props, ctx) => {
        const agents = await vbClient(ctx).listAgents()
        if (agents.length === 0) {
          return { disabled: true, placeholder: 'Create an agent first', options: [] }
        }
        return { disabled: false, options: agents.map((agent) => ({ label: agent.name, value: agent.id })) }
      },
    }),
    prompt: Property.LongText({ displayName: 'Task', description: 'What the agent should do. You can use data from earlier steps.', required: true }),
  },
  async run(ctx) {
    if (ctx.executionType === ExecutionType.RESUME) {
      return ctx.resumePayload.body
    }
    const waitpoint = await ctx.run.createWaitpoint({ type: 'WEBHOOK' })
    await vbClient(ctx).startAgentRun({
      agentId: ctx.propsValue.agent,
      prompt: ctx.propsValue.prompt,
      flowRunId: ctx.run.id,
      waitpointId: waitpoint.id,
    })
    ctx.run.waitForWaitpoint(waitpoint.id)
    return { status: 'running' }
  },
})
