import { randomUUID } from 'node:crypto'
import { isNil, tryCatch } from '@activepieces/core-utils'
import { safeHttp } from '@activepieces/server-utils'
import { z } from 'zod'

export const stripeHttp = {
    async send({ method, path, headers, form }: StripeRequest): Promise<StripeAnswer> {
        const isRead = method === 'GET'
        const response = await safeHttp.axios.request<unknown>({
            url: `${STRIPE_API}${path}${isRead && form.length > 0 ? `?${form}` : ''}`,
            method,
            headers,
            data: isRead ? undefined : form,
            maxRedirects: 0,
            timeout: TIMEOUT_MS,
            signal: AbortSignal.timeout(TIMEOUT_MS),
            validateStatus: () => true,
        })
        return { status: response.status, body: response.data }
    },
}

export const stripeClient = ({ secretKey }: { secretKey: string }) => {
    async function call<T>({ method, path, params = {}, schema }: CallParams<T>): Promise<T> {
        const request: StripeRequest = {
            method,
            path,
            form: formOf(params),
            headers: {
                Authorization: `Bearer ${secretKey}`,
                'Stripe-Version': STRIPE_VERSION,
                'Content-Type': 'application/x-www-form-urlencoded',
                ...(method === 'POST' ? { 'Idempotency-Key': randomUUID() } : {}),
            },
        }
        const answer = await patiently({ request, triesLeft: RETRIES })
        if (answer.status >= 300) {
            const refusal = Refusal.safeParse(answer.body).data?.error
            throw new StripeProblem({ status: answer.status, code: refusal?.code ?? null, detail: refusal?.message ?? '' })
        }
        const parsed = schema.safeParse(answer.body)
        if (!parsed.success) {
            throw new StripeProblem({ status: answer.status, code: 'not_understood', detail: z.prettifyError(parsed.error).slice(0, MAX_DETAIL) })
        }
        return parsed.data
    }

    return {
        async account(): Promise<StripeAccount> {
            return call({ method: 'GET', path: '/v1/account', schema: StripeAccount })
        },
        async createWebhook({ url }: { url: string }): Promise<{ id: string, secret: string }> {
            const { data: known } = await call({ method: 'GET', path: '/v1/webhook_endpoints', params: { limit: MOST_ROWS }, schema: listOf(z.object({ id: z.string(), url: z.string() })) })
            for (const old of known.filter((endpoint) => endpoint.url === url)) {
                await this.deleteWebhook({ id: old.id })
            }
            return call({
                method: 'POST',
                path: '/v1/webhook_endpoints',
                params: { url, enabled_events: EVENTS, api_version: STRIPE_VERSION, description: 'Plans and payments' },
                schema: z.object({ id: z.string(), secret: z.string().min(1) }),
            })
        },
        async deleteWebhook({ id }: { id: string }): Promise<void> {
            await call({ method: 'DELETE', path: `/v1/webhook_endpoints/${encodeURIComponent(id)}`, schema: z.unknown() })
        },
        async saveProduct({ id, name, about, planId }: SaveProductParams): Promise<string> {
            const path = isNil(id) ? '/v1/products' : `/v1/products/${encodeURIComponent(id)}`
            const product = await call({ method: 'POST', path, params: { name, active: true, ...(about.length > 0 ? { description: about } : {}), metadata: { planId } }, schema: WithId })
            return product.id
        },
        async retireProduct({ id }: { id: string }): Promise<void> {
            await call({ method: 'POST', path: `/v1/products/${encodeURIComponent(id)}`, params: { active: false }, schema: WithId })
        },
        async createPrice({ productId, priceCents }: { productId: string, priceCents: number }): Promise<string> {
            const price = await call({ method: 'POST', path: '/v1/prices', params: { product: productId, currency: 'usd', unit_amount: priceCents, recurring: { interval: 'month' } }, schema: WithId })
            return price.id
        },
        async savePortal({ id, offers, returnUrl }: { id: string | null, offers: PortalOffer[], returnUrl: string }): Promise<string> {
            const path = isNil(id) ? '/v1/billing_portal/configurations' : `/v1/billing_portal/configurations/${encodeURIComponent(id)}`
            const portal = await call({
                method: 'POST',
                path,
                params: {
                    default_return_url: returnUrl,
                    features: {
                        customer_update: { enabled: true, allowed_updates: ['email', 'name', 'address', 'tax_id'] },
                        invoice_history: { enabled: true },
                        payment_method_update: { enabled: true },
                        subscription_cancel: { enabled: true, mode: 'at_period_end' },
                        subscription_update: offers.length === 0 ? { enabled: false } : {
                            enabled: true,
                            default_allowed_updates: ['price'],
                            products: offers.map(({ productId, priceId }) => ({ product: productId, prices: [priceId] })),
                            proration_behavior: 'always_invoice',
                            schedule_at_period_end: { conditions: [{ type: 'decreasing_item_amount' }] },
                        },
                    },
                },
                schema: WithId,
            })
            return portal.id
        },
        async createCustomer({ email, name, platformId }: { email: string, name: string, platformId: string }): Promise<string> {
            const customer = await call({ method: 'POST', path: '/v1/customers', params: { email, name, metadata: { companyId: platformId } }, schema: WithId })
            return customer.id
        },
        async subscriptionsOf({ customerId }: { customerId: string }): Promise<StripeSubscription[]> {
            const { data } = await call({ method: 'GET', path: '/v1/subscriptions', params: { customer: customerId, status: 'all', limit: MOST_ROWS, expand: ['data.schedule'] }, schema: listOf(StripeSubscription) })
            return data
        },
        async createCheckout({ customerId, priceId, platformId, successUrl, cancelUrl }: CreateCheckoutParams): Promise<{ id: string, url: string }> {
            return call({
                method: 'POST',
                path: '/v1/checkout/sessions',
                params: {
                    mode: 'subscription',
                    customer: customerId,
                    client_reference_id: platformId,
                    line_items: [{ price: priceId, quantity: 1 }],
                    success_url: successUrl,
                    cancel_url: cancelUrl,
                    customer_update: { name: 'auto', address: 'auto' },
                    tax_id_collection: { enabled: true },
                    subscription_data: { metadata: { companyId: platformId } },
                },
                schema: z.object({ id: z.string(), url: z.string() }),
            })
        },
        async closeCheckout({ id }: { id: string }): Promise<void> {
            await call({ method: 'POST', path: `/v1/checkout/sessions/${encodeURIComponent(id)}/expire`, schema: WithId })
        },
        async openPortal({ customerId, portalId, returnUrl, flow }: OpenPortalParams): Promise<string> {
            const { url } = await call({
                method: 'POST',
                path: '/v1/billing_portal/sessions',
                params: {
                    customer: customerId,
                    return_url: returnUrl,
                    ...(isNil(portalId) ? {} : { configuration: portalId }),
                    ...(isNil(flow) ? {} : { flow_data: { ...flowOf(flow), after_completion: { type: 'redirect', redirect: { return_url: returnUrl } } } }),
                },
                schema: z.object({ url: z.string() }),
            })
            return url
        },
    }
}

export class StripeProblem extends Error {
    readonly status: number | null
    readonly code: string | null
    readonly detail: string

    constructor({ status, code, detail }: { status: number | null, code: string | null, detail: string }) {
        super(`stripe_${status ?? 'unreachable'}`)
        this.name = 'StripeProblem'
        this.status = status
        this.code = code
        this.detail = detail
    }
}

async function patiently({ request, triesLeft }: { request: StripeRequest, triesLeft: number }): Promise<StripeAnswer> {
    const { data: answer, error } = await tryCatch(() => stripeHttp.send(request))
    const isBusy = isNil(answer) || answer.status === 429 || answer.status >= 500
    if (!isBusy) {
        return answer
    }
    if (triesLeft === 0) {
        throw new StripeProblem({ status: answer?.status ?? null, code: 'unreachable', detail: error?.message ?? '' })
    }
    await new Promise((resolve) => setTimeout(resolve, STRIPE_RULES.pauseMs * (RETRIES - triesLeft + 1)))
    return patiently({ request, triesLeft: triesLeft - 1 })
}

function flowOf(flow: PortalFlow): FormValues {
    switch (flow.type) {
        case 'cancel':
            return { type: 'subscription_cancel', subscription_cancel: { subscription: flow.subscriptionId } }
        case 'change':
            return {
                type: 'subscription_update_confirm',
                subscription_update_confirm: { subscription: flow.subscriptionId, items: [{ id: flow.itemId, price: flow.priceId, quantity: 1 }] },
            }
    }
}

function formOf(params: FormValues): string {
    const form = new URLSearchParams()
    const add = ({ name, value }: { name: string, value: FormValue }): void => {
        if (isNil(value)) {
            return
        }
        if (Array.isArray(value)) {
            value.forEach((entry, position) => add({ name: `${name}[${position}]`, value: entry }))
            return
        }
        if (typeof value === 'object') {
            Object.entries(value).forEach(([key, entry]) => add({ name: `${name}[${key}]`, value: entry }))
            return
        }
        form.append(name, String(value))
    }
    Object.entries(params).forEach(([name, value]) => add({ name, value }))
    return form.toString()
}

function listOf<T extends z.ZodType>(row: T) {
    return z.object({ data: z.array(row) })
}

const STRIPE_API = 'https://api.stripe.com'
const STRIPE_VERSION = '2026-12-16.endive'
const TIMEOUT_MS = 15_000
const RETRIES = 2
const MOST_ROWS = 100
const MAX_DETAIL = 300
const EVENTS = [
    'checkout.session.completed',
    'customer.subscription.created',
    'customer.subscription.updated',
    'customer.subscription.deleted',
    'customer.subscription.paused',
    'customer.subscription.resumed',
    'invoice.paid',
    'invoice.payment_failed',
    'subscription_schedule.created',
    'subscription_schedule.updated',
    'subscription_schedule.released',
    'subscription_schedule.canceled',
]

export const STRIPE_RULES = { pauseMs: 500 }

const WithId = z.object({ id: z.string() })
const Refusal = z.object({ error: z.object({ code: z.string().optional(), message: z.string().optional() }) })

const StripeAccount = z.object({
    id: z.string(),
    charges_enabled: z.boolean().optional(),
    email: z.string().nullish(),
    business_profile: z.object({ name: z.string().nullish() }).nullish(),
    settings: z.object({ dashboard: z.object({ display_name: z.string().nullish() }).nullish() }).nullish(),
})
export type StripeAccount = z.infer<typeof StripeAccount>

const StripePriceRef = z.union([z.string(), WithId]).transform((price) => typeof price === 'string' ? price : price.id)

const StripeSchedule = z.object({
    current_phase: z.object({ end_date: z.number() }).nullable(),
    phases: z.array(z.object({ start_date: z.number(), items: z.array(z.object({ price: StripePriceRef })) })),
})

const StripeSubscription = z.object({
    id: z.string(),
    status: z.string(),
    created: z.number(),
    cancel_at: z.number().nullish(),
    cancel_at_period_end: z.boolean().nullish(),
    cancellation_details: z.object({ reason: z.string().nullish() }).nullish(),
    schedule: z.union([z.string().transform(() => null), StripeSchedule]).nullish(),
    items: z.object({
        data: z.array(z.object({
            id: z.string(),
            current_period_end: z.number(),
            price: z.object({ id: z.string(), unit_amount: z.number().nullable(), product: StripePriceRef }),
        })).min(1),
    }),
})
export type StripeSubscription = z.infer<typeof StripeSubscription>

export type StripeRequest = {
    method: 'GET' | 'POST' | 'DELETE'
    path: string
    headers: Record<string, string>
    form: string
}

export type StripeAnswer = {
    status: number
    body: unknown
}

export type PortalOffer = { productId: string, priceId: string }

export type PortalFlow =
    | { type: 'cancel', subscriptionId: string }
    | { type: 'change', subscriptionId: string, itemId: string, priceId: string }

type FormValue = string | number | boolean | null | undefined | FormValue[] | { [name: string]: FormValue }
type FormValues = { [name: string]: FormValue }

type CallParams<T> = {
    method: StripeRequest['method']
    path: string
    params?: FormValues
    schema: z.ZodType<T>
}

type SaveProductParams = {
    id: string | null
    name: string
    about: string
    planId: string
}

type CreateCheckoutParams = {
    customerId: string
    priceId: string
    platformId: string
    successUrl: string
    cancelUrl: string
}

type OpenPortalParams = {
    customerId: string
    portalId: string | null
    returnUrl: string
    flow?: PortalFlow
}
