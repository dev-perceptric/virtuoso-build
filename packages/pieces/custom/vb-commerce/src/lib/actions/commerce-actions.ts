import { createAction, PieceAuth, Property } from '@activepieces/pieces-framework'
import { vbClient } from '@activepieces/vb-pieces-common'

export const getOrder = createAction({
  auth: PieceAuth.None(),
  requireAuth: false,
  name: 'get_order',
  displayName: 'Get order',
  description: 'Gets an order from your store.',
  props: {
    orderId: Property.ShortText({ displayName: 'Order ID', required: true }),
  },
  async run(ctx) {
    return vbClient(ctx).getOrder(ctx.propsValue.orderId)
  },
})

export const getBooking = createAction({
  auth: PieceAuth.None(),
  requireAuth: false,
  name: 'get_booking',
  displayName: 'Get booking',
  description: 'Gets a booking from your calendar.',
  props: {
    bookingId: Property.ShortText({ displayName: 'Booking ID', required: true }),
  },
  async run(ctx) {
    return vbClient(ctx).getBooking(ctx.propsValue.bookingId)
  },
})
