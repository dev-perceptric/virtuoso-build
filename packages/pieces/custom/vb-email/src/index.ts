import { createPiece, PieceAuth, PieceCategory } from '@activepieces/pieces-framework'
import { vbLogo } from '@activepieces/vb-pieces-common'
import { sendEmail } from './lib/actions/send-email'

export const vbEmail = createPiece({
  displayName: 'Workspace Email',
  description: 'Send email from your VirtuosoBuild workspace.',
  logoUrl: vbLogo('E'),
  categories: [PieceCategory.COMMUNICATION],
  minimumSupportedRelease: '0.88.2',
  maximumSupportedRelease: '99999.99999.9999',
  authors: ['virtuosobuild'],
  auth: PieceAuth.None(),
  actions: [sendEmail],
  triggers: [],
})
