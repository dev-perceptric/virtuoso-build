import { afterEach, describe, expect, test, vi } from 'vitest'
import { vbSignature } from '@activepieces/vb-pieces-common'
import { API, fakeVb, hookContext, memoryStore, signedPayload } from '../../vb-common/test/harness'
import { vbAppData } from '../src'
import { createRecord, deleteRecord } from '../src/lib/actions/record-actions'
import { recordCreated } from '../src/lib/triggers/record-triggers'

afterEach(() => vi.unstubAllGlobals())

const PROPS = { project: 'app_1', entity: 'customers' }
const RECORD = { id: 'rec_9', entity: 'customers', data: { name: 'Grace' }, createdAt: '2026-12-19T00:00:00Z', updatedAt: '2026-12-19T00:00:00Z' }

describe('record triggers', () => {
  test('the piece has three triggers and five actions', () => {
    expect(Object.keys(vbAppData.triggers()).sort()).toEqual(['record_created', 'record_deleted', 'record_updated'])
    expect(Object.keys(vbAppData.actions()).sort()).toEqual(['create_record', 'delete_record', 'find_records', 'get_record', 'update_record'])
  })

  test('enabling registers a subscription through the fork server and stores the secret', async () => {
    const seen = fakeVb({ [`POST ${API}/triggers`]: { id: 'sub_1', secret: 'whsec_1' } })
    const store = memoryStore()
    await recordCreated.onEnable(hookContext({ store, propsValue: PROPS }))
    expect(seen).toEqual([{
      key: `POST ${API}/triggers`,
      query: {},
      authorization: 'Bearer engine-token',
      body: { kind: 'record.created', projectId: 'app_1', entity: 'customers', flowId: 'flow_1', webhookUrl: 'https://automations.example.com/v1/webhooks/flow_1' },
    }])
    expect(store.data.get('vb_subscription')).toEqual({ id: 'sub_1', secret: 'whsec_1' })
  })

  test('disabling removes the subscription', async () => {
    const seen = fakeVb({ [`DELETE ${API}/triggers/sub_1`]: {} })
    const store = memoryStore({ vb_subscription: { id: 'sub_1', secret: 'whsec_1' } })
    await recordCreated.onDisable(hookContext({ store, propsValue: PROPS }))
    expect(seen.map((call) => call.key)).toEqual([`DELETE ${API}/triggers/sub_1`])
    expect(store.data.has('vb_subscription')).toBe(false)
  })

  test('a payload with a bad signature yields no run', async () => {
    const store = memoryStore({ vb_subscription: { id: 'sub_1', secret: 'whsec_1' } })
    const payload = signedPayload({ secret: 'wrong', event: { kind: 'record.created', data: RECORD }, sign: vbSignature.sign })
    expect(await recordCreated.run(hookContext({ store, propsValue: PROPS, payload }))).toEqual([])
  })

  test('a signed payload yields the record', async () => {
    const store = memoryStore({ vb_subscription: { id: 'sub_1', secret: 'whsec_1' } })
    const payload = signedPayload({ secret: 'whsec_1', event: { kind: 'record.created', data: RECORD }, sign: vbSignature.sign })
    expect(await recordCreated.run(hookContext({ store, propsValue: PROPS, payload }))).toEqual([RECORD])
  })

  test('a signed payload for another event kind yields no run', async () => {
    const store = memoryStore({ vb_subscription: { id: 'sub_1', secret: 'whsec_1' } })
    const payload = signedPayload({ secret: 'whsec_1', event: { kind: 'record.deleted', data: RECORD }, sign: vbSignature.sign })
    expect(await recordCreated.run(hookContext({ store, propsValue: PROPS, payload }))).toEqual([])
  })

  test('test data comes from the sample endpoint', async () => {
    const seen = fakeVb({ [`GET ${API}/samples`]: { data: [RECORD] } })
    expect(await recordCreated.test(hookContext({ store: memoryStore(), propsValue: PROPS }))).toEqual([RECORD])
    expect(seen[0].query).toEqual({ kind: 'record.created', projectId: 'app_1', entity: 'customers', limit: '3' })
  })
})

describe('record actions', () => {
  test('create_record sends causedByFlowId', async () => {
    const seen = fakeVb({ [`POST ${API}/projects/app_1/entities/customers/records`]: RECORD })
    const result = await createRecord.run(hookContext({ store: memoryStore(), propsValue: { ...PROPS, data: { name: 'Grace' } } }))
    expect(result).toEqual(RECORD)
    expect(seen[0].body).toEqual({ data: { name: 'Grace' }, causedByFlowId: 'flow_1' })
  })

  test('delete_record sends causedByFlowId', async () => {
    const seen = fakeVb({ [`DELETE ${API}/projects/app_1/entities/customers/records/rec_9`]: { deleted: true } })
    await deleteRecord.run(hookContext({ store: memoryStore(), propsValue: { ...PROPS, recordId: 'rec_9' } }))
    expect(seen[0].query).toEqual({ causedByFlowId: 'flow_1' })
  })

  test('ids are encoded into one path segment', async () => {
    const seen = fakeVb({})
    await expect(deleteRecord.run(hookContext({ store: memoryStore(), propsValue: { ...PROPS, recordId: '../../orders/x' } }))).rejects.toThrow()
    expect(seen[0].key).toBe(`DELETE ${API}/projects/app_1/entities/customers/records/..%2F..%2Forders%2Fx`)
  })
})
