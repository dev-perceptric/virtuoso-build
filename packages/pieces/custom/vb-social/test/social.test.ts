import { afterEach, describe, expect, test, vi } from 'vitest'
import { API, fakeVb, hookContext, memoryStore } from '../../vb-common/test/harness'
import { draftPost } from '../src/lib/actions/draft-post'

afterEach(() => vi.unstubAllGlobals())

describe('draft_post', () => {
  test('always sends status draft', async () => {
    const seen = fakeVb({ [`POST ${API}/social/drafts`]: { id: 'dr_1', status: 'draft', channels: ['ch_1'], text: 'Hello' } })
    await draftPost.run(hookContext({ store: memoryStore(), propsValue: { text: 'Hello', channels: ['ch_1'], imageUrl: 'https://example.com/a.png', status: 'published' } }))
    expect(seen[0].body).toEqual({ text: 'Hello', channels: ['ch_1'], imageUrl: 'https://example.com/a.png', status: 'draft', causedByFlowId: 'flow_1' })
  })

  test('the channel list comes from the workspace', async () => {
    fakeVb({ [`GET ${API}/social/channels`]: { data: [{ id: 'ch_1', name: 'Acme', network: 'linkedin' }] } })
    const options = await draftPost.props.channels.options({}, hookContext({ store: memoryStore() }))
    expect(options).toEqual({ options: [{ label: 'Acme (linkedin)', value: 'ch_1' }] })
  })
})
