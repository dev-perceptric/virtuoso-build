import { createAction, PieceAuth, Property } from '@activepieces/pieces-framework'
import { vbClient, vbProps } from '@activepieces/vb-pieces-common'

const DEFAULT_LIMIT = 10
const MAX_LIMIT = 100

export const createRecord = createAction({
  auth: PieceAuth.None(),
  requireAuth: false,
  name: 'create_record',
  displayName: 'Create record',
  description: 'Adds a record to your app.',
  props: {
    project: appProp(),
    entity: vbProps.entity(),
    data: Property.Json({ displayName: 'Fields', description: 'Field names and values for the new record.', required: true }),
  },
  async run(ctx) {
    return vbClient(ctx).createRecord({
      projectId: ctx.propsValue.project,
      entity: ctx.propsValue.entity,
      data: ctx.propsValue.data,
      causedByFlowId: ctx.flows.current.id,
    })
  },
})

export const updateRecord = createAction({
  auth: PieceAuth.None(),
  requireAuth: false,
  name: 'update_record',
  displayName: 'Update record',
  description: 'Changes fields on a record in your app.',
  props: {
    project: appProp(),
    entity: vbProps.entity(),
    recordId: Property.ShortText({ displayName: 'Record ID', required: true }),
    data: Property.Json({ displayName: 'Fields', description: 'Field names and the new values.', required: true }),
  },
  async run(ctx) {
    return vbClient(ctx).updateRecord({
      projectId: ctx.propsValue.project,
      entity: ctx.propsValue.entity,
      recordId: ctx.propsValue.recordId,
      data: ctx.propsValue.data,
      causedByFlowId: ctx.flows.current.id,
    })
  },
})

export const findRecords = createAction({
  auth: PieceAuth.None(),
  requireAuth: false,
  name: 'find_records',
  displayName: 'Find records',
  description: 'Looks up records in your app, by one field if you give one.',
  props: {
    project: appProp(),
    entity: vbProps.entity(),
    field: Property.ShortText({ displayName: 'Field', required: false }),
    value: Property.ShortText({ displayName: 'Value', required: false }),
    limit: Property.Number({ displayName: 'Most records', required: false, defaultValue: DEFAULT_LIMIT }),
  },
  async run(ctx) {
    return vbClient(ctx).findRecords({
      projectId: ctx.propsValue.project,
      entity: ctx.propsValue.entity,
      field: ctx.propsValue.field ?? undefined,
      value: ctx.propsValue.value ?? undefined,
      limit: Math.min(Math.max(ctx.propsValue.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT),
    })
  },
})

export const getRecord = createAction({
  auth: PieceAuth.None(),
  requireAuth: false,
  name: 'get_record',
  displayName: 'Get record',
  description: 'Gets one record from your app.',
  props: {
    project: appProp(),
    entity: vbProps.entity(),
    recordId: Property.ShortText({ displayName: 'Record ID', required: true }),
  },
  async run(ctx) {
    return vbClient(ctx).getRecord({ projectId: ctx.propsValue.project, entity: ctx.propsValue.entity, recordId: ctx.propsValue.recordId })
  },
})

export const deleteRecord = createAction({
  auth: PieceAuth.None(),
  requireAuth: false,
  name: 'delete_record',
  displayName: 'Delete record',
  description: 'Deletes a record from your app.',
  props: {
    project: appProp(),
    entity: vbProps.entity(),
    recordId: Property.ShortText({ displayName: 'Record ID', required: true }),
  },
  async run(ctx) {
    return vbClient(ctx).deleteRecord({
      projectId: ctx.propsValue.project,
      entity: ctx.propsValue.entity,
      recordId: ctx.propsValue.recordId,
      causedByFlowId: ctx.flows.current.id,
    })
  },
})

function appProp() {
  return vbProps.project({ kind: 'app', displayName: 'App' })
}
