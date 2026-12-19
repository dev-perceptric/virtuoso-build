import { createPiece, PieceAuth, PieceCategory } from '@activepieces/pieces-framework'
import { vbLogo } from '@activepieces/vb-pieces-common'
import { draftPost } from './lib/actions/draft-post'

export const vbSocial = createPiece({
  displayName: 'Social Drafts',
  description: 'Draft social posts for your brand in VirtuosoBuild.',
  logoUrl: vbLogo('P'),
  categories: [PieceCategory.MARKETING],
  minimumSupportedRelease: '0.88.2',
  maximumSupportedRelease: '99999.99999.9999',
  authors: ['virtuosobuild'],
  auth: PieceAuth.None(),
  actions: [draftPost],
  triggers: [],
})
