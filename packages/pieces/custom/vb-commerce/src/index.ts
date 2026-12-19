import { createPiece, PieceAuth, PieceCategory } from '@activepieces/pieces-framework'
import { vbLogo } from '@activepieces/vb-pieces-common'
import { getBooking, getOrder } from './lib/actions/commerce-actions'
import { bookingCanceled, bookingCreated, orderPaid, orderRefunded, orderShipped } from './lib/triggers/commerce-triggers'

export const vbCommerce = createPiece({
  displayName: 'Store & Bookings',
  description: 'Orders and bookings from your VirtuosoBuild sites.',
  logoUrl: vbLogo('S'),
  categories: [PieceCategory.COMMERCE],
  minimumSupportedRelease: '0.88.2',
  maximumSupportedRelease: '99999.99999.9999',
  authors: ['virtuosobuild'],
  auth: PieceAuth.None(),
  actions: [getOrder, getBooking],
  triggers: [orderPaid, orderRefunded, orderShipped, bookingCreated, bookingCanceled],
})
