import { afterEach, describe, expect, test, vi } from 'vitest'
import { API, FakeReply, fakeVb, hookContext, memoryStore } from '../../vb-common/test/harness'
import { vbAi } from '../src'
import { classify, extractFields, generateText } from '../src/lib/actions/ai-actions'

afterEach(() => vi.unstubAllGlobals())

describe('VirtuosoBuild AI', () => {
  test('the piece has four actions', () => {
    expect(Object.keys(vbAi.actions()).sort()).toEqual(['classify', 'extract_fields', 'generate_text', 'run_agent'])
  })

  test('generate_text sends the prompt and returns the text', async () => {
    const seen = fakeVb({ [`POST ${API}/ai/generate`]: { text: 'Hello there', creditsUsed: 1 } })
    const result = await generateText.run(hookContext({ store: memoryStore(), propsValue: { prompt: 'Say hello', tier: 'fast' } }))
    expect(result).toEqual({ text: 'Hello there', creditsUsed: 1 })
    expect(seen[0].body).toEqual({ prompt: 'Say hello', tier: 'fast', causedByFlowId: 'flow_1' })
  })

  test('out of credits is a clear error', async () => {
    fakeVb({ [`POST ${API}/ai/generate`]: new FakeReply({ status: 402, body: { code: 'insufficient_credits', message: 'Your workspace is out of AI credits.' } }) })
    await expect(generateText.run(hookContext({ store: memoryStore(), propsValue: { prompt: 'x' } }))).rejects.toThrow('Your workspace is out of AI credits.')
  })

  test('extract_fields drops blank field names', async () => {
    const seen = fakeVb({ [`POST ${API}/ai/extract`]: { fields: { email: 'a@b.co' }, creditsUsed: 1 } })
    await extractFields.run(hookContext({ store: memoryStore(), propsValue: { text: 'email: a@b.co', fields: [{ name: 'email', description: 'Their email' }, { name: ' ' }] } }))
    expect(seen[0].body).toEqual({ text: 'email: a@b.co', fields: [{ name: 'email', description: 'Their email' }], tier: 'fast', causedByFlowId: 'flow_1' })
  })

  test('classify trims categories', async () => {
    const seen = fakeVb({ [`POST ${API}/ai/classify`]: { category: 'sales', creditsUsed: 1 } })
    await classify.run(hookContext({ store: memoryStore(), propsValue: { text: 'I want to buy', categories: [{ name: ' sales ' }, { name: 'support' }, { name: '' }] } }))
    expect(seen[0].body).toMatchObject({ categories: ['sales', 'support'] })
  })
})
