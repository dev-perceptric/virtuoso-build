import { vbProps, vbWebhookTrigger } from '@activepieces/vb-pieces-common'

const SAMPLE_RECORD = {
  id: 'rec_1',
  entity: 'customers',
  data: { name: 'Ada Lovelace', email: 'ada@example.com' },
  createdAt: '2026-12-18T10:00:00Z',
  updatedAt: '2026-12-18T10:00:00Z',
}

export const recordCreated = recordTrigger({
  name: 'record_created',
  displayName: 'New record',
  description: 'Starts when a record is created in your app.',
  kind: 'record.created',
})

export const recordUpdated = recordTrigger({
  name: 'record_updated',
  displayName: 'Updated record',
  description: 'Starts when a record is changed in your app.',
  kind: 'record.updated',
})

export const recordDeleted = recordTrigger({
  name: 'record_deleted',
  displayName: 'Deleted record',
  description: 'Starts when a record is deleted from your app.',
  kind: 'record.deleted',
})

function recordTrigger({ name, displayName, description, kind }: { name: string, displayName: string, description: string, kind: 'record.created' | 'record.updated' | 'record.deleted' }) {
  return vbWebhookTrigger({
    name,
    displayName,
    description,
    kind,
    props: {
      project: vbProps.project({ kind: 'app', displayName: 'App' }),
      entity: vbProps.entity(),
    },
    sampleData: SAMPLE_RECORD,
    scope: (values) => ({ projectId: values.project, entity: values.entity }),
  })
}
