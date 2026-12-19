import { createPiece, PieceAuth, PieceCategory } from '@activepieces/pieces-framework'
import { vbLogo } from '@activepieces/vb-pieces-common'
import { createRecord, deleteRecord, findRecords, getRecord, updateRecord } from './lib/actions/record-actions'
import { recordCreated, recordDeleted, recordUpdated } from './lib/triggers/record-triggers'

export const vbAppData = createPiece({
  displayName: 'App Data',
  description: 'Records in the apps you build with VirtuosoBuild.',
  logoUrl: vbLogo('A'),
  categories: [PieceCategory.CORE],
  minimumSupportedRelease: '0.88.2',
  maximumSupportedRelease: '99999.99999.9999',
  authors: ['virtuosobuild'],
  auth: PieceAuth.None(),
  actions: [createRecord, updateRecord, findRecords, getRecord, deleteRecord],
  triggers: [recordCreated, recordUpdated, recordDeleted],
})
