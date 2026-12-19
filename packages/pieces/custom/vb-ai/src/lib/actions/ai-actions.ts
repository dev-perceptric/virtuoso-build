import { createAction, PieceAuth, Property } from '@activepieces/pieces-framework'
import { vbClient } from '@activepieces/vb-pieces-common'

const TIER_OPTIONS = [
  { label: 'Fast', value: 'fast' },
  { label: 'Smart (paid plans)', value: 'smart' },
]

export const generateText = createAction({
  auth: PieceAuth.None(),
  requireAuth: false,
  name: 'generate_text',
  displayName: 'Write text',
  description: 'Writes text from your instructions. Uses 1 AI credit.',
  props: {
    prompt: Property.LongText({ displayName: 'What to write', required: true }),
    instructions: Property.LongText({ displayName: 'Style and rules', required: false }),
    tier: tierProp(),
  },
  async run(ctx) {
    return vbClient(ctx).ai<{ text: string, creditsUsed: number }>({
      task: 'generate',
      input: { prompt: ctx.propsValue.prompt, instructions: ctx.propsValue.instructions ?? undefined, tier: ctx.propsValue.tier ?? 'fast' },
      causedByFlowId: ctx.flows.current.id,
    })
  },
})

export const extractFields = createAction({
  auth: PieceAuth.None(),
  requireAuth: false,
  name: 'extract_fields',
  displayName: 'Pull out fields',
  description: 'Reads text and pulls out the fields you list. Uses 1 AI credit.',
  props: {
    text: Property.LongText({ displayName: 'Text', required: true }),
    fields: Property.Array({
      displayName: 'Fields',
      required: true,
      properties: {
        name: Property.ShortText({ displayName: 'Name', required: true }),
        description: Property.ShortText({ displayName: 'What it is', required: false }),
      },
    }),
    tier: tierProp(),
  },
  async run(ctx) {
    const fields = (ctx.propsValue.fields ?? []).map(fieldOf).filter((field) => field.name.length > 0)
    return vbClient(ctx).ai<{ fields: Record<string, unknown>, creditsUsed: number }>({
      task: 'extract',
      input: { text: ctx.propsValue.text, fields, tier: ctx.propsValue.tier ?? 'fast' },
      causedByFlowId: ctx.flows.current.id,
    })
  },
})

export const classify = createAction({
  auth: PieceAuth.None(),
  requireAuth: false,
  name: 'classify',
  displayName: 'Sort into a category',
  description: 'Picks the best category for some text. Uses 1 AI credit.',
  props: {
    text: Property.LongText({ displayName: 'Text', required: true }),
    categories: Property.Array({
      displayName: 'Categories',
      required: true,
      properties: {
        name: Property.ShortText({ displayName: 'Category', required: true }),
      },
    }),
    tier: tierProp(),
  },
  async run(ctx) {
    const categories = (ctx.propsValue.categories ?? []).map(fieldOf).map((category) => category.name).filter((name) => name.length > 0)
    return vbClient(ctx).ai<{ category: string, creditsUsed: number }>({
      task: 'classify',
      input: { text: ctx.propsValue.text, categories, tier: ctx.propsValue.tier ?? 'fast' },
      causedByFlowId: ctx.flows.current.id,
    })
  },
})

function tierProp() {
  return Property.StaticDropdown({
    displayName: 'Model',
    required: false,
    defaultValue: 'fast',
    options: { disabled: false, options: TIER_OPTIONS },
  })
}

function fieldOf(value: unknown): { name: string, description?: string } {
  const record = typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : {}
  const name = typeof record['name'] === 'string' ? record['name'].trim() : ''
  const description = typeof record['description'] === 'string' && record['description'].length > 0 ? record['description'] : undefined
  return description === undefined ? { name } : { name, description }
}
