import { createHmac } from 'node:crypto'
import { StripeAnswer, StripeRequest } from '../../src/app/vb/billing/plans/stripe-client'

export function fakeStripe() {
    const prices = new Map<string, { product: string, unit_amount: number }>()
    const checkouts = new Map<string, Checkout>()
    const subscriptions = new Map<string, Subscription>()
    const webhooks = new Map<string, { url: string, secret: string }>()
    const calls: StripeCall[] = []
    const planned: StripeAnswer[] = []
    const state = { next: 1, account: 'acct_1', secret: 'whsec_none', isDown: false }

    const newId = (prefix: string): string => `${prefix}_${state.next++}`
    const priceView = (id: string) => ({ id, ...(prices.get(id) ?? { product: 'prod_unknown', unit_amount: 0 }) })
    const view = ({ price, schedule, ...rest }: Subscription) => ({
        ...rest,
        schedule: schedule === null ? null : {
            current_phase: { end_date: PERIOD_END },
            phases: [{ start_date: PERIOD_END - MONTH, items: [{ price }] }, { start_date: PERIOD_END, items: [{ price: schedule }] }],
        },
        items: { data: [{ id: `si_${rest.id}`, current_period_end: PERIOD_END, price: priceView(price) }] },
    })

    function answerFor(call: StripeCall): StripeAnswer {
        const { method, path, params } = call
        const id = path.split('/').at(3) ?? ''
        if (path === '/v1/account') {
            return ok({ id: state.account, charges_enabled: true, settings: { dashboard: { display_name: 'VirtuosoBuild Ltd' } } })
        }
        if (path === '/v1/webhook_endpoints' && method === 'GET') {
            return ok({ data: [...webhooks].map(([known, { url }]) => ({ id: known, url })) })
        }
        if (path === '/v1/webhook_endpoints') {
            const created = newId('we')
            state.secret = `whsec_${created}`
            webhooks.set(created, { url: params.get('url') ?? '', secret: state.secret })
            return ok({ id: created, secret: state.secret })
        }
        if (method === 'DELETE') {
            return webhooks.delete(id) ? ok({ id, deleted: true }) : no(404, 'No such webhook endpoint')
        }
        if (path === '/v1/prices') {
            const created = newId('price')
            prices.set(created, { product: params.get('product') ?? '', unit_amount: Number(params.get('unit_amount')) })
            return ok({ id: created })
        }
        if (path === '/v1/subscriptions') {
            return ok({ data: [...subscriptions.values()].filter((one) => one.customer === params.get('customer')).reverse().map(view) })
        }
        if (path === '/v1/checkout/sessions') {
            const created = newId('cs')
            checkouts.set(created, { status: 'open', customer: params.get('customer') ?? '', price: params.get('line_items[0][price]') ?? '' })
            return ok({ id: created, url: `https://checkout.stripe.com/${created}` })
        }
        if (path.endsWith('/expire')) {
            const checkout = checkouts.get(path.split('/').at(4) ?? '')
            if (checkout?.status !== 'open') {
                return no(400, 'Only Checkout Sessions with a status of open can be expired')
            }
            checkout.status = 'expired'
            return ok({ id })
        }
        if (path === '/v1/billing_portal/sessions') {
            return ok({ url: `https://billing.stripe.com/${params.get('flow_data[type]') ?? 'home'}` })
        }
        const prefix = CREATED[path]
        return ok({ id: prefix === undefined ? path.split('/').at(-1) : newId(prefix) })
    }

    return {
        state,
        calls,
        planned,
        checkouts,
        subscriptions,
        webhooks,
        answer(request: StripeRequest): Promise<StripeAnswer> {
            const call = { method: request.method, path: request.path, params: new URLSearchParams(request.form), onceKey: request.headers['Idempotency-Key'] ?? null }
            calls.push(call)
            if (state.isDown) {
                return Promise.reject(new Error('socket hang up'))
            }
            if (!request.headers.Authorization?.startsWith('Bearer sk_')) {
                return Promise.resolve(no(401, 'Invalid API Key provided'))
            }
            return Promise.resolve(planned.shift() ?? answerFor(call))
        },
        madeTo(path: string): StripeCall[] {
            return calls.filter((call) => call.path === path && call.method === 'POST')
        },
        pay(url: string): Subscription {
            const checkout = checkouts.get(url.split('/').at(-1) ?? '')
            if (checkout?.status !== 'open') {
                throw new Error('This payment page is closed')
            }
            checkout.status = 'complete'
            return this.subscribe({ customer: checkout.customer, price: checkout.price })
        },
        subscribe({ customer, price }: { customer: string, price: string }): Subscription {
            const created: Subscription = { id: newId('sub'), customer, price, status: 'active', created: state.next, cancel_at: null, cancellation_details: null, schedule: null }
            subscriptions.set(created.id, created)
            return created
        },
        news({ customer, type = 'customer.subscription.updated', sentAt = Math.floor(Date.now() / 1000), secret = state.secret }: News): { rawBody: string, signature: string } {
            const rawBody = JSON.stringify({ id: newId('evt'), type, data: { object: { object: 'subscription', customer, status: 'active', items: { data: [{ price: { id: 'price_lie' } }] } } } })
            return { rawBody, signature: `t=${sentAt},v1=${createHmac('sha256', secret).update(`${sentAt}.${rawBody}`).digest('hex')}` }
        },
    }
}

function ok(body: unknown): StripeAnswer {
    return { status: 200, body }
}

function no(status: number, message: string): StripeAnswer {
    return { status, body: { error: { type: 'invalid_request_error', message } } }
}

const MONTH = 30 * 24 * 60 * 60
export const PERIOD_END = Math.floor(Date.parse('2027-01-15T12:00:00Z') / 1000)
const CREATED: Record<string, string> = { '/v1/products': 'prod', '/v1/customers': 'cus', '/v1/billing_portal/configurations': 'bpc' }

export type FakeStripe = ReturnType<typeof fakeStripe>
type StripeCall = { method: string, path: string, params: URLSearchParams, onceKey: string | null }
type Checkout = { status: 'open' | 'complete' | 'expired', customer: string, price: string }
type News = { customer: string, type?: string, sentAt?: number, secret?: string }
type Subscription = {
    id: string
    customer: string
    price: string
    status: string
    created: number
    cancel_at: number | null
    cancellation_details: { reason: string } | null
    schedule: string | null
}
