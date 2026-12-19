import { afterEach, describe, expect, test, vi } from 'vitest'
import { vbSignature } from '@activepieces/vb-pieces-common'
import { API, fakeVb, hookContext, memoryStore, signedPayload } from '../../vb-common/test/harness'
import { formSubmitted } from '../src/lib/triggers/form-submitted'

afterEach(() => vi.unstubAllGlobals())

describe('form_submitted', () => {
  test('registers for one form on one site and yields the entry', async () => {
    const seen = fakeVb({ [`POST ${API}/triggers`]: { id: 'sub_3', secret: 'whsec_3' } })
    const store = memoryStore()
    await formSubmitted.onEnable(hookContext({ store, propsValue: { project: 'site_1', form: 'contact' } }))
    expect(seen[0].body).toMatchObject({ kind: 'form.submitted', projectId: 'site_1', form: 'contact' })
    const entry = { id: 'sub_1', fields: { email: 'a@b.co' } }
    const good = signedPayload({ secret: 'whsec_3', event: { kind: 'form.submitted', data: entry }, sign: vbSignature.sign })
    const bad = signedPayload({ secret: 'nope', event: { kind: 'form.submitted', data: entry }, sign: vbSignature.sign })
    expect(await formSubmitted.run(hookContext({ store, payload: good }))).toEqual([entry])
    expect(await formSubmitted.run(hookContext({ store, payload: bad }))).toEqual([])
  })

  test('the form dropdown waits for a site', async () => {
    const options = await formSubmitted.props.form.options({ project: undefined }, hookContext({ store: memoryStore() }))
    expect(options).toMatchObject({ disabled: true, options: [] })
  })
})
