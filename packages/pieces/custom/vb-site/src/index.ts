import { createPiece, PieceAuth, PieceCategory } from '@activepieces/pieces-framework'
import { vbLogo } from '@activepieces/vb-pieces-common'
import { getSiteStats } from './lib/actions/get-site-stats'
import { deployFailed, sitePublished } from './lib/triggers/site-triggers'

export const vbSite = createPiece({
  displayName: 'Sites',
  description: 'Publishing and traffic for your VirtuosoBuild sites.',
  logoUrl: vbLogo('W'),
  categories: [PieceCategory.CORE],
  minimumSupportedRelease: '0.88.2',
  maximumSupportedRelease: '99999.99999.9999',
  authors: ['virtuosobuild'],
  auth: PieceAuth.None(),
  actions: [getSiteStats],
  triggers: [sitePublished, deployFailed],
})
