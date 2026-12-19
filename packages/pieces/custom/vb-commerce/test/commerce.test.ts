import { afterEach, describe, expect, test, vi } from 'vitest'
import { vbSignature } from '@activepieces/vb-pieces-common'
import { API, fakeVb, hookContext, memoryStore, signedPayload } from '../../vb-common/test/harness'
import { vbCommerce } from '../src'
import { getOrder } from '../src/lib/actions/commerce-actions'
import { orderPaid } from '../src/lib/triggers/commerce-triggers'

afterEach(() => vi.unstubAllGlobals())

describe('store and bookings', () => {
  test('the piece has five triggers and two actions', () => {
    expect(Object.keys(vbCommerce.triggers()).sort()).toEqual(['booking_canceled', 'booking_created', 'order_paid', 'order_refunded', 'order_shipped'])
    expect(Object.keys(vbCommerce.actions()).sort()).toEqual(['get_booking', 'get_order'])
  })

  test('order_paid registers for the workspace and yields the order', async () => {
    const seen = fakeVb({ [`POST ${API}/triggers`]: { id: 'sub_2', secret: 'whsec_2' } })
    const store = memoryStore()
    await orderPaid.onEnable(hookContext({ store }))
    expect(seen[0].body).toEqual({ kind: 'order.paid', flowId: 'flow_1', webhookUrl: 'https://automations.example.com/v1/webhooks/flow_1' })
    const order = { id: 'ord_7', status: 'paid' }
    const payload = signedPayload({ secret: 'whsec_2', event: { kind: 'order.paid', data: order }, sign: vbSignature.sign })
    expect(await orderPaid.run(hookContext({ store, payload }))).toEqual([order])
  })

  test('get_order reads one order', async () => {
    fakeVb({ [`GET ${API}/orders/ord_7`]: { id: 'ord_7' } })
    expect(await getOrder.run(hookContext({ store: memoryStore(), propsValue: { orderId: 'ord_7' } }))).toEqual({ id: 'ord_7' })
  })
})
