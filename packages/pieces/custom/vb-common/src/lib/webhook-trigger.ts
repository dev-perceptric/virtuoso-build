import { createTrigger, InputPropertyMap, PieceAuth, StaticPropsValue, TriggerStrategy } from '@activepieces/pieces-framework'
import { vbClient, VbTriggerKind, VbTriggerScope, VbTriggerSubscription } from './client'
import { vbSignature } from './verify'

export function vbWebhookTrigger<P extends InputPropertyMap>({ name, displayName, description, kind, props, sampleData, scope }: VbWebhookTriggerParams<P>) {
  return createTrigger({
    auth: PieceAuth.None(),
    requireAuth: false,
    name,
    displayName,
    description,
    classification: 'READ',
    type: TriggerStrategy.WEBHOOK,
    props,
    sampleData,
    async onEnable(ctx) {
      const subscription = await vbClient(ctx).registerTrigger({
        kind,
        ...scope(ctx.propsValue),
        flowId: ctx.flows.current.id,
        webhookUrl: ctx.webhookUrl,
      })
      await ctx.store.put(SUBSCRIPTION_KEY, subscription)
    },
    async onDisable(ctx) {
      const subscription = await ctx.store.get<VbTriggerSubscription>(SUBSCRIPTION_KEY)
      if (subscription === null || subscription === undefined) {
        return
      }
      await vbClient(ctx).unregisterTrigger(subscription.id)
      await ctx.store.delete(SUBSCRIPTION_KEY)
    },
    async run(ctx) {
      const subscription = await ctx.store.get<VbTriggerSubscription>(SUBSCRIPTION_KEY)
      if (subscription === null || subscription === undefined || !vbSignature.verify({ secret: subscription.secret, payload: ctx.payload })) {
        return []
      }
      const data = eventData({ body: ctx.payload.body, kind })
      return data === undefined ? [] : [data]
    },
    async test(ctx) {
      return vbClient(ctx).samples({ kind, scope: scope(ctx.propsValue), limit: SAMPLE_LIMIT })
    },
  })
}

function eventData({ body, kind }: { body: unknown, kind: VbTriggerKind }): unknown {
  const event = fieldOf({ value: body, key: 'event' })
  if (fieldOf({ value: event, key: 'kind' }) !== kind) {
    return undefined
  }
  return fieldOf({ value: event, key: 'data' })
}

function fieldOf({ value, key }: { value: unknown, key: string }): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined
  }
  return Object.fromEntries(Object.entries(value))[key]
}

const SUBSCRIPTION_KEY = 'vb_subscription'
const SAMPLE_LIMIT = 3

type VbWebhookTriggerParams<P extends InputPropertyMap> = {
  name: string
  displayName: string
  description: string
  kind: VbTriggerKind
  props: P
  sampleData: unknown
  scope: (values: StaticPropsValue<P>) => VbTriggerScope
}
