import { afterEach, describe, expect, test, vi } from 'vitest'
import { API, FakeReply, fakeVb, hookContext, memoryStore } from '../../vb-common/test/harness'
import { sendEmail } from '../src/lib/actions/send-email'

afterEach(() => vi.unstubAllGlobals())

describe('send_email', () => {
  test('sends through the fork with causedByFlowId', async () => {
    const seen = fakeVb({ [`POST ${API}/email/send`]: { id: 'em_1' } })
    const result = await sendEmail.run(hookContext({ store: memoryStore(), propsValue: { to: ' owner@acme.test ', subject: 'Hi', html: '<p>Hi</p>' } }))
    expect(result).toEqual({ id: 'em_1' })
    expect(seen[0].body).toEqual({ to: 'owner@acme.test', subject: 'Hi', html: '<p>Hi</p>', causedByFlowId: 'flow_1' })
  })

  test('an email to a stranger is refused with recipient_not_allowed', async () => {
    fakeVb({ [`POST ${API}/email/send`]: new FakeReply({ status: 403, body: { code: 'recipient_not_allowed', message: 'You can only send to workspace members, the owner, or your email list.' } }) })
    await expect(sendEmail.run(hookContext({ store: memoryStore(), propsValue: { to: 'stranger@else.test', subject: 'Hi', html: 'x' } }))).rejects.toMatchObject({ name: 'VbError', code: 'recipient_not_allowed', status: 403 })
  })
})
