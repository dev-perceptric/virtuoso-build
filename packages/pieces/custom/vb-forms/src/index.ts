import { createPiece, PieceAuth, PieceCategory } from '@activepieces/pieces-framework'
import { vbLogo } from '@activepieces/vb-pieces-common'
import { formSubmitted } from './lib/triggers/form-submitted'

export const vbForms = createPiece({
  displayName: 'Site Forms',
  description: 'Form entries from your VirtuosoBuild sites.',
  logoUrl: vbLogo('F'),
  categories: [PieceCategory.FORMS_AND_SURVEYS],
  minimumSupportedRelease: '0.88.2',
  maximumSupportedRelease: '99999.99999.9999',
  authors: ['virtuosobuild'],
  auth: PieceAuth.None(),
  actions: [],
  triggers: [formSubmitted],
})
