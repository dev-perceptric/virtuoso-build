import { createPiece, PieceAuth, PieceCategory } from '@activepieces/pieces-framework'
import { vbLogo } from '@activepieces/vb-pieces-common'
import { classify, extractFields, generateText } from './lib/actions/ai-actions'
import { runAgent } from './lib/actions/run-agent'

export const vbAi = createPiece({
  displayName: 'VirtuosoBuild AI',
  description: 'Write, read and sort text with AI, or hand a task to one of your agents. AI steps use credits from your workspace.',
  logoUrl: vbLogo('AI'),
  categories: [PieceCategory.ARTIFICIAL_INTELLIGENCE],
  minimumSupportedRelease: '0.88.2',
  maximumSupportedRelease: '99999.99999.9999',
  authors: ['virtuosobuild'],
  auth: PieceAuth.None(),
  actions: [generateText, extractFields, classify, runAgent],
  triggers: [],
})
