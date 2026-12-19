import { ExecutionType } from '@activepieces/pieces-framework'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { FakeReply, fakeVb, hookContext, memoryStore } from '../../vb-common/test/harness'
import { vbAi } from '../src'
import { runAgent } from '../src/lib/actions/run-agent'

const AGENTS = '/api/v1/vb/agents'

afterEach(() => vi.unstubAllGlobals())

describe('run_agent', () => {
  test('is listed on the piece', () => {
    expect(Object.keys(vbAi.actions())).toContain('run_agent')
  })

  test('starts the agent run, then pauses on a waitpoint', async () => {
    const seen = fakeVb({ [`POST ${AGENTS}/engine/runs`]: new FakeReply({ status: 201, body: { id: 'run_1', status: 'running' } }) })
    const waitForWaitpoint = vi.fn()
    const createWaitpoint = vi.fn().mockResolvedValue({ id: 'wp_9', resumeUrl: 'x', buildResumeUrl: () => 'x' })
    const ctx = Object.assign(hookContext({ store: memoryStore(), propsValue: { agent: 'agt_1', prompt: 'Sort this ticket' } }), {
      executionType: ExecutionType.BEGIN,
      run: { id: 'fr_1', createWaitpoint, waitForWaitpoint },
    })
    const result = await runAgent.run(ctx)
    expect(createWaitpoint).toHaveBeenCalledWith({ type: 'WEBHOOK' })
    expect(seen[0].body).toEqual({ agentId: 'agt_1', prompt: 'Sort this ticket', flowRunId: 'fr_1', waitpointId: 'wp_9' })
    expect(waitForWaitpoint).toHaveBeenCalledWith('wp_9')
    expect(result).toEqual({ status: 'running' })
  })

  test('on resume returns the agent output', async () => {
    const ctx = Object.assign(hookContext({ store: memoryStore(), propsValue: { agent: 'agt_1', prompt: 'x' } }), {
      executionType: ExecutionType.RESUME,
      resumePayload: { body: { status: 'succeeded', output: { priority: 'high' } }, headers: {}, queryParams: {} },
    })
    expect(await runAgent.run(ctx)).toEqual({ status: 'succeeded', output: { priority: 'high' } })
  })

  test('the agent dropdown lists the project agents', async () => {
    fakeVb({ [`GET ${AGENTS}/engine/agents`]: [{ id: 'agt_1', name: 'Triage', outputFields: ['priority'] }] })
    const options = await runAgent.props.agent.options({}, hookContext({ store: memoryStore() }))
    expect(options).toEqual({ disabled: false, options: [{ label: 'Triage', value: 'agt_1' }] })
  })
})
