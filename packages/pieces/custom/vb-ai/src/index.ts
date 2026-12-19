import { createPiece, PieceAuth, PieceCategory } from '@activepieces/pieces-framework'
import { vbLogo } from '@activepieces/vb-pieces-common'
import { classify, extractFields, generateText } from './lib/actions/ai-actions'

export const vbAi = createPiece({
  displayName: 'VirtuosoBuild AI',
  description: 'Write, read and sort text with AI. Each use takes 1 AI credit from your workspace.',
  logoUrl: vbLogo('AI'),
  categories: [PieceCategory.ARTIFICIAL_INTELLIGENCE],
  minimumSupportedRelease: '0.88.2',
  maximumSupportedRelease: '99999.99999.9999',
  authors: ['virtuosobuild'],
  auth: PieceAuth.None(),
  actions: [generateText, extractFields, classify],
  triggers: [],
})
