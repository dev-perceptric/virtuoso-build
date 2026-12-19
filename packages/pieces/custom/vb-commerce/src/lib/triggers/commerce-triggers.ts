import { vbWebhookTrigger, VbTriggerKind } from '@activepieces/vb-pieces-common'

const SAMPLE_ORDER = {
  id: 'ord_1',
  number: '1001',
  status: 'paid',
  currency: 'USD',
  totalCents: 4900,
  customer: { name: 'Ada Lovelace', email: 'ada@example.com' },
  items: [{ name: 'Starter kit', quantity: 1, priceCents: 4900 }],
  createdAt: '2026-12-18T10:00:00Z',
}

const SAMPLE_BOOKING = {
  id: 'bkg_1',
  status: 'confirmed',
  service: 'Intro call',
  startsAt: '2026-12-20T15:00:00Z',
  endsAt: '2026-12-20T15:30:00Z',
  customer: { name: 'Ada Lovelace', email: 'ada@example.com' },
}

export const orderPaid = commerceTrigger({ name: 'order_paid', displayName: 'Order paid', description: 'Starts when a customer pays for an order.', kind: 'order.paid', sampleData: SAMPLE_ORDER })
export const orderRefunded = commerceTrigger({ name: 'order_refunded', displayName: 'Order refunded', description: 'Starts when an order is refunded.', kind: 'order.refunded', sampleData: { ...SAMPLE_ORDER, status: 'refunded' } })
export const orderShipped = commerceTrigger({ name: 'order_shipped', displayName: 'Order shipped', description: 'Starts when an order is marked as shipped.', kind: 'order.shipped', sampleData: { ...SAMPLE_ORDER, status: 'shipped' } })
export const bookingCreated = commerceTrigger({ name: 'booking_created', displayName: 'New booking', description: 'Starts when a customer books a time.', kind: 'booking.created', sampleData: SAMPLE_BOOKING })
export const bookingCanceled = commerceTrigger({ name: 'booking_canceled', displayName: 'Booking canceled', description: 'Starts when a booking is canceled.', kind: 'booking.canceled', sampleData: { ...SAMPLE_BOOKING, status: 'canceled' } })

function commerceTrigger({ name, displayName, description, kind, sampleData }: { name: string, displayName: string, description: string, kind: VbTriggerKind, sampleData: unknown }) {
  return vbWebhookTrigger({ name, displayName, description, kind, props: {}, sampleData, scope: () => ({}) })
}
