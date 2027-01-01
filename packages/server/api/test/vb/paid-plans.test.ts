import { aiUtils } from '@activepieces/server-utils'
import { MockLanguageModelV4 } from 'ai/test'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../src/app/database/database-connection'
import { distributedStore } from '../../src/app/database/redis-connections'
import { billingProvider } from '../../src/app/platform/billing-provider'
import { vbAiUsageService } from '../../src/app/vb/ai/ai-usage.service'
import { vbLocalAi } from '../../src/app/vb/ai/local-ai'
import { vbPlanSweep } from '../../src/app/vb/billing/plans/plan-sweep'
import { CompanyPlanView, CompanyWithPlan, OwnPlanView, PlanChange, PlanStatus } from '../../src/app/vb/billing/plans/plan-types'
import { STRIPE_RULES, stripeHttp } from '../../src/app/vb/billing/plans/stripe-client'
import { FakeSmtpServer, startFakeSmtpServer } from '../helpers/fake-smtp-server'
import { fakeStripe, FakeStripe, PERIOD_END } from '../helpers/fake-stripe'
import { Account, libraryCalls, LibraryCalls, WAIT } from '../helpers/library-calls'
import { setupTestEnvironment } from '../helpers/test-setup'

const SETUP_TIMEOUT_MS = 120_000
const PLAN = '/api/v1/vb/plan'
const PLANS = '/api/v1/vb/plans'
const EVENTS = `${PLAN}/stripe/events`
const SECRET_KEY = 'sk_test_51VirtuosoBuild'
const DAY_MS = 24 * 60 * 60 * 1000

let app: FastifyInstance
let smtp: FakeSmtpServer
let on: LibraryCalls
let stripe: FakeStripe
let operator: Account
let acme: Account
let oak: Account

beforeAll(async () => {
    smtp = await startFakeSmtpServer()
    Object.entries({
        AP_VB_WEB_URL: '',
        AP_ALLOW_OPEN_SIGN_UP: 'true',
        AP_VB_COMPANY_SPACES: 'true',
        AP_VB_LIBRARY: 'true',
        AP_VB_AI_LIMITS: 'true',
        AP_VB_AI_PROVIDER: 'openai',
        AP_VB_AI_API_KEY: 'sk-shared',
        AP_VB_AI_MODEL: 'big-model',
        AP_VB_AI_FAST_MODEL: 'small-model',
        AP_VB_AI_PRICES: 'big-model=1/10,small-model=1/10',
        AP_VB_AI_MONTHLY_CAP_USD: '1',
        AP_SMTP_HOST: '127.0.0.1',
        AP_SMTP_PORT: String(smtp.port),
        AP_SMTP_USERNAME: 'user',
        AP_SMTP_PASSWORD: 'pass',
        AP_SMTP_SENDER_EMAIL: 'hello@virtuosobuild.test',
        AP_SMTP_TLS_REJECT_UNAUTHORIZED: 'false',
    }).forEach(([name, value]) => vi.stubEnv(name, value))
    app = await setupTestEnvironment({ fresh: true })
    on = libraryCalls({ app, kind: 'github' })
    operator = await on.signUp('operator@vb.test')
    acme = await on.signUp('ada@acme.test')
    oak = await on.signUp('maya@oak.test')
    STRIPE_RULES.pauseMs = 1
}, SETUP_TIMEOUT_MS)

afterAll(async () => {
    vi.unstubAllEnvs()
    await new Promise((resolve) => smtp.server.close(resolve))
})

beforeEach(async () => {
    vi.stubEnv('AP_VB_PAID_PLANS', 'true')
    for (const table of ['vb_company_plan', 'vb_plan', 'vb_billing_setup', 'vb_source', 'vb_ai_usage', 'vb_ai_limit', 'user_invitation']) {
        await databaseConnection().query(`DELETE FROM "${table}"`)
    }
    await databaseConnection().query('UPDATE "user" SET "status" = \'INACTIVE\' WHERE "platformRole" <> \'ADMIN\'')
    await distributedStore.delete(['ada@acme.test', 'maya@oak.test'].flatMap((email) => [0, 1, 2, 3, 4].map((slot) => `vb-email-sent:plan-notice:${email}:${slot}`)))
    smtp.messages.length = 0
    stripe = fakeStripe()
    vi.spyOn(stripeHttp, 'send').mockImplementation((request) => stripe.answer(request))
})

afterEach(() => {
    vi.restoreAllMocks()
})

describe('Setting it up', () => {
    it('is only for the server operator, and never shows the key again', async () => {
        const refused = await Promise.all([
            on.call({ account: acme, method: 'GET', url: `${PLANS}/setup` }),
            on.call({ account: acme, method: 'POST', url: `${PLANS}/setup`, body: { secretKey: SECRET_KEY } }),
            on.call({ account: acme, method: 'DELETE', url: `${PLANS}/setup` }),
            on.call({ account: acme, method: 'GET', url: PLANS }),
            on.call({ account: acme, method: 'POST', url: PLANS, body: TEAM }),
            on.call({ account: acme, method: 'GET', url: `${PLANS}/companies` }),
            on.call({ account: acme, method: 'POST', url: `${PLANS}/companies/${acme.platformId}`, body: { planId: null } }),
        ])
        expect(refused.map((reply) => reply.statusCode)).toEqual(refused.map(() => StatusCodes.FORBIDDEN))
        const setUp = await connect()
        expect(setUp.json()).toEqual({ isOn: true, stripe: { accountName: 'VirtuosoBuild Ltd', isLive: false, canCharge: true, lastEventAt: null } })
        const [{ secrets }] = await databaseConnection().query('SELECT "secrets" FROM "vb_billing_setup"')
        expect(JSON.stringify(secrets)).not.toContain(SECRET_KEY)
        expect((await on.call({ account: operator, method: 'GET', url: `${PLANS}/setup` })).body).not.toContain(SECRET_KEY)
    })

    it('says so when Stripe does not know the key, and refuses the wrong kind of key', async () => {
        const wrongKind = await on.call({ account: operator, method: 'POST', url: `${PLANS}/setup`, body: { secretKey: 'pk_test_123' } })
        expect(wrongKind.statusCode).toBe(StatusCodes.BAD_REQUEST)
        const unknown = await on.call({ account: operator, method: 'POST', url: `${PLANS}/setup`, body: { secretKey: 'rk_test_123' } })
        expect(unknown.json()).toMatchObject({ params: { message: 'stripe_key_refused' } })
        expect(await on.countOf('"vb_billing_setup"')).toBe(0)
    })

    it('creates products and prices in Stripe, before or after the key', async () => {
        await addPlan(TEAM)
        expect(stripe.calls).toHaveLength(0)
        await connect()
        const plans = await addPlan(BUSINESS)
        expect(plans.map(({ name, isReady }) => ({ name, isReady }))).toEqual([{ name: 'Team', isReady: true }, { name: 'Business', isReady: true }])
        expect(stripe.madeTo('/v1/prices').map(({ params }) => [params.get('unit_amount'), params.get('currency'), params.get('recurring[interval]')])).toEqual([['4900', 'usd', 'month'], ['19900', 'usd', 'month']])
        const portal = stripe.calls.filter(({ path }) => path.startsWith('/v1/billing_portal/configurations')).at(-1)
        expect(portal?.params.get('features[subscription_update][products][1][product]')).toMatch(/^prod_/)
        expect(portal?.params.get('features[subscription_cancel][mode]')).toBe('at_period_end')
    })

    it('makes a new price only when the price changes', async () => {
        await connect()
        const [team] = await addPlan(TEAM)
        await savePlan({ id: team.id, change: { ...TEAM, name: 'Teams', people: 8 } })
        expect(stripe.madeTo('/v1/prices')).toHaveLength(1)
        await savePlan({ id: team.id, change: { ...TEAM, priceCents: 5900 } })
        expect(stripe.madeTo('/v1/prices')).toHaveLength(2)
        expect(stripe.madeTo('/v1/products')).toHaveLength(1)
    })

    it('has one start plan, which is free', async () => {
        const wrong = await on.call({ account: operator, method: 'POST', url: PLANS, body: { ...TEAM, isStart: true } })
        expect(wrong.json()).toMatchObject({ params: { message: 'start_plan_is_free' } })
        await addPlan(FREE)
        const plans = await addPlan({ ...FREE, name: 'Hello' })
        expect(plans.filter((plan) => plan.isStart).map((plan) => plan.name)).toEqual(['Hello'])
    })

    it('keeps a plan that somebody is on, and keeps Stripe while somebody pays', async () => {
        const { team } = await ready()
        await subscribe({ account: acme, planId: team.id })
        const removed = await on.call({ account: operator, method: 'DELETE', url: `${PLANS}/${team.id}` })
        expect(removed.json()).toMatchObject({ params: { message: 'plan_in_use' } })
        await databaseConnection().query('UPDATE "vb_billing_setup" SET "isLive" = true')
        const disconnected = await on.call({ account: operator, method: 'DELETE', url: `${PLANS}/setup` })
        expect(disconnected.json()).toMatchObject({ params: { message: 'companies_still_pay' } })
    })

    it('starts clean when the test key is swapped for the real one', async () => {
        const { team } = await ready()
        await subscribe({ account: acme, planId: team.id })
        const swapped = await on.call({ account: operator, method: 'POST', url: `${PLANS}/setup`, body: { secretKey: 'sk_live_51VirtuosoBuild' } })
        expect(swapped.json()).toMatchObject({ stripe: { isLive: true } })
        expect(await viewOf(acme)).toMatchObject({ source: 'start', plan: { name: 'Free' }, hasSubscription: false, isTest: false })
        expect(stripe.madeTo('/v1/products').length).toBeGreaterThan(2)
        expect(stripe.webhooks.size).toBe(1)
    })
})

describe('Paying', () => {
    it('opens a payment page, and the company is on the plan once Stripe says so', async () => {
        const { team } = await ready()
        const url = await choose({ account: acme, planId: team.id })
        expect((await viewOf(acme)).plan?.name).toBe('Free')
        const subscription = stripe.pay(url ?? '')
        expect((await tell({ customer: subscription.customer })).statusCode).toBe(StatusCodes.OK)
        expect(await viewOf(acme)).toMatchObject({
            isOn: true, isTest: true, canPay: true, source: 'stripe', plan: { name: 'Team' }, hasSubscription: true, priceCents: 4900,
            paidUntil: new Date(PERIOD_END * 1000).toISOString(), cancelAt: null, next: null, problem: null, isReadOnly: false,
        })
        expect((await viewOf(oak)).plan?.name).toBe('Free')
    })

    it('does nothing more when Stripe says the same thing many times', async () => {
        const { team } = await ready()
        const subscription = await subscribe({ account: acme, planId: team.id })
        const before = await rowOf(acme)
        const news = stripe.news({ customer: subscription.customer, type: 'checkout.session.completed' })
        const replies = await Promise.all([deliver(news), deliver(news), deliver(news)])
        expect(replies.map((reply) => reply.statusCode)).toEqual([StatusCodes.OK, StatusCodes.OK, StatusCodes.OK])
        expect(withoutTimes(await rowOf(acme))).toEqual(withoutTimes(before))
        expect(stripe.madeTo('/v1/checkout/sessions')).toHaveLength(1)
        expect(stripe.madeTo('/v1/customers')).toHaveLength(1)
        expect(stripe.subscriptions.size).toBe(1)
    })

    it('believes what Stripe says now, not what an old message says', async () => {
        const { team, business } = await ready()
        const subscription = await subscribe({ account: acme, planId: team.id })
        const old = stripe.news({ customer: subscription.customer, type: 'customer.subscription.created' })
        subscription.price = business.priceId
        await tell({ customer: subscription.customer })
        await deliver(old)
        expect((await viewOf(acme)).plan?.name).toBe('Business')
        Object.assign(subscription, { status: 'canceled', cancellation_details: { reason: 'cancellation_requested' } })
        await deliver(old)
        expect((await viewOf(acme)).plan?.name).toBe('Free')
    })

    it('refuses forged, changed and old messages', async () => {
        const { team } = await ready()
        const url = await choose({ account: acme, planId: team.id })
        const { customer } = stripe.pay(url ?? '')
        const good = stripe.news({ customer })
        const replies = await Promise.all([
            deliver(stripe.news({ customer, secret: 'whsec_guess' })),
            deliver({ ...good, rawBody: good.rawBody.replace('active', 'canceled') }),
            deliver(stripe.news({ customer, sentAt: Math.floor(Date.now() / 1000) - 600 })),
            deliver({ ...good, signature: '' }),
            deliver({ ...good, signature: 't=abc,v1=' }),
        ])
        expect(replies.map((reply) => reply.statusCode)).toEqual(replies.map(() => StatusCodes.UNAUTHORIZED))
        expect((await viewOf(acme)).plan?.name).toBe('Free')
    })

    it('asks Stripe to send a message again when we could not check it', async () => {
        const { team } = await ready()
        const { customer } = stripe.pay(await choose({ account: acme, planId: team.id }) ?? '')
        stripe.state.isDown = true
        expect((await tell({ customer })).statusCode).toBeGreaterThanOrEqual(500)
        stripe.state.isDown = false
        expect((await tell({ customer })).statusCode).toBe(StatusCodes.OK)
        expect((await viewOf(acme)).plan?.name).toBe('Team')
    })

    it('ignores messages about strangers', async () => {
        await ready()
        expect((await tell({ customer: 'cus_stranger' })).statusCode).toBe(StatusCodes.OK)
        expect(await on.countOf('"vb_company_plan"')).toBe(0)
    })

    it('never leaves two payment pages open, and never lets a company pay twice', async () => {
        const { team, business } = await ready()
        const urls = await Promise.all([choose({ account: acme, planId: team.id }), choose({ account: acme, planId: team.id }), choose({ account: acme, planId: business.id })])
        expect([...stripe.checkouts.values()].filter(({ status }) => status === 'open')).toHaveLength(1)
        expect(stripe.madeTo('/v1/customers')).toHaveLength(1)
        const open = urls.find((url) => stripe.checkouts.get(url?.split('/').at(-1) ?? '')?.status === 'open') ?? ''
        stripe.pay(open)
        const again = await on.call({ account: acme, method: 'POST', url: `${PLAN}/choose`, body: { planId: team.id } })
        expect(again.statusCode === StatusCodes.OK ? again.json<{ url: string }>().url : again.json<{ params: { message: string } }>().params.message).not.toContain('checkout')
        expect(stripe.madeTo('/v1/checkout/sessions')).toHaveLength(3)
    })

    it('shows the plan right after paying, even before Stripe sends its message', async () => {
        const { team } = await ready()
        stripe.pay(await choose({ account: acme, planId: team.id }) ?? '')
        const refreshed = await on.call({ account: acme, method: 'POST', url: `${PLAN}/refresh` })
        expect(refreshed.json<CompanyPlanView>()).toMatchObject({ plan: { name: 'Team' }, hasInvoices: true })
    })

    it('is for admins only', async () => {
        const { team } = await ready()
        const ben = await addPerson({ account: acme, email: 'ben@acme.test' })
        const replies = await Promise.all([
            on.call({ account: ben, method: 'GET', url: PLAN }),
            on.call({ account: ben, method: 'POST', url: `${PLAN}/choose`, body: { planId: team.id } }),
            on.call({ account: ben, method: 'POST', url: `${PLAN}/payments-page` }),
            on.call({ account: ben, method: 'POST', url: `${PLAN}/cancel` }),
        ])
        expect(replies.map((reply) => reply.statusCode)).toEqual(replies.map(() => StatusCodes.FORBIDDEN))
        expect(stripe.checkouts.size).toBe(0)
    })

    it('does not sell a hidden plan', async () => {
        await ready()
        const plans = await addPlan({ ...TEAM, name: 'Secret', isOffered: false })
        const secret = plans.find((plan) => plan.name === 'Secret')
        const reply = await on.call({ account: acme, method: 'POST', url: `${PLAN}/choose`, body: { planId: secret?.id } })
        expect(reply.statusCode).toBe(StatusCodes.NOT_FOUND)
        expect((await viewOf(acme)).offers.map((offer) => offer.name)).toEqual(['Free', 'Team', 'Business'])
    })
})

describe('The free trial', () => {
    it('gives every company 14 days, and says when they end', async () => {
        await trialReady()
        const status = await statusOf(acme)
        expect(status).toMatchObject({ isOn: true, isReadOnly: false, problem: 'trial' })
        expect(daysUntil(status.graceEndsAt)).toBe(14)
        expect((await makeTeam(acme)).statusCode).toBe(StatusCodes.CREATED)
        expect((await statusOf(acme)).graceEndsAt).toBe(status.graceEndsAt)
        expect(await viewOf(acme)).toMatchObject({ plan: { name: 'Free trial', trialDays: 14 }, source: 'start', hasSubscription: false })
        expect((await statusOf(operator)).isOn).toBe(false)
        expect(smtp.messages).toHaveLength(0)
    })

    it('starts the trial of a company that never opens the app, too', async () => {
        await trialReady()
        await vbPlanSweep(app.log).run()
        expect(await rowOf(oak)).toMatchObject({ problem: 'trial' })
        expect(await on.countOf(`"vb_company_plan" WHERE "platformId" = '${operator.platformId}'`)).toBe(0)
    })

    it('starts the trial when the Plan page is the first thing somebody opens', async () => {
        await trialReady()
        expect(await viewOf(acme)).toMatchObject({ problem: 'trial', isReadOnly: false })
    })

    it('starts one trial when many people open the app at once', async () => {
        await trialReady()
        const all = await Promise.all([statusOf(acme), statusOf(acme), statusOf(acme), statusOf(acme)])
        expect(new Set(all.map(({ graceEndsAt }) => graceEndsAt)).size).toBe(1)
    })

    it('reminds admins once before the end, then pauses changes, and starts again when they pay', async () => {
        const { team } = await trialReady()
        await statusOf(acme)
        await moveTrialEnd({ account: acme, to: '4 days' })
        await vbPlanSweep(app.log).run()
        expect(smtp.messages).toHaveLength(0)
        await moveTrialEnd({ account: acme, to: '2 days' })
        await vbPlanSweep(app.log).run()
        await vbPlanSweep(app.log).run()
        await vi.waitFor(() => expect(smtp.messages).toHaveLength(1), WAIT)
        expect(smtp.messages[0].raw).toContain('free trial ends soon')
        expect((await makeTeam(acme)).statusCode).toBe(StatusCodes.CREATED)

        await moveTrialEnd({ account: acme, to: '-1 minute' })
        expect(await statusOf(acme)).toMatchObject({ isReadOnly: true, problem: 'trial' })
        expect((await makeTeam(acme)).statusCode).toBe(StatusCodes.PAYMENT_REQUIRED)
        expect(await billingProvider.get(app.log).shouldBlockOnCredits({ platformId: acme.platformId, projectId: acme.projectId })).toBe(true)
        await vbPlanSweep(app.log).run()
        await vbPlanSweep(app.log).run()
        await vi.waitFor(() => expect(smtp.messages).toHaveLength(2), WAIT)
        expect(smtp.messages[1].raw).toContain('Pick a plan to keep going')

        await subscribe({ account: acme, planId: team.id })
        expect(await statusOf(acme)).toEqual({ isOn: true, isReadOnly: false, problem: null, graceEndsAt: null })
        expect((await makeTeam(acme)).statusCode).toBe(StatusCodes.CREATED)
    })

    it('does not give a second trial after a paid plan ends', async () => {
        const { team } = await trialReady()
        await statusOf(acme)
        const subscription = await subscribe({ account: acme, planId: team.id })
        await moveTrialEnd({ account: acme, to: '-1 day' })
        expect(await statusOf(acme)).toMatchObject({ problem: null, isReadOnly: false })
        Object.assign(subscription, { status: 'canceled', cancellation_details: { reason: 'cancellation_requested' } })
        await tell({ customer: subscription.customer, type: 'customer.subscription.deleted' })
        expect(await statusOf(acme)).toMatchObject({ problem: 'trial', isReadOnly: true })
        expect(await choose({ account: acme, planId: team.id })).toContain('checkout.stripe.com')
    })

    it('cannot be picked as a plan', async () => {
        const { trial } = await trialReady()
        const reply = await on.call({ account: acme, method: 'POST', url: `${PLAN}/choose`, body: { planId: trial.id } })
        expect(reply.statusCode).toBe(StatusCodes.NOT_FOUND)
    })

    it('ends for everyone when the start plan has no time limit any more', async () => {
        const { trial } = await trialReady()
        await statusOf(acme)
        await moveTrialEnd({ account: acme, to: '-1 day' })
        await savePlan({ id: trial.id, change: { ...TRIAL, trialDays: null } })
        expect(await statusOf(acme)).toEqual({ isOn: true, isReadOnly: false, problem: null, graceEndsAt: null })
    })

    it('leaves companies with a given plan alone', async () => {
        const { team } = await trialReady()
        await give({ account: acme, planId: team.id })
        await vbPlanSweep(app.log).run()
        expect(await statusOf(acme)).toMatchObject({ problem: null, isReadOnly: false })
    })

    it('never pauses a company that pays for something we do not know', async () => {
        const { team } = await trialReady()
        await statusOf(acme)
        await moveTrialEnd({ account: acme, to: '-1 day' })
        const subscription = stripe.pay(await choose({ account: acme, planId: team.id }) ?? '')
        await databaseConnection().query('UPDATE "vb_plan" SET "stripeProductId" = NULL WHERE "id" = $1', [team.id])
        await tell({ customer: subscription.customer })
        expect(await statusOf(acme)).toMatchObject({ problem: null, isReadOnly: false })
    })

    it('is only for the start plan', async () => {
        const plans = await addPlan({ ...TEAM, trialDays: 30 })
        expect(plans[0].trialDays).toBeNull()
    })
})

describe('Changing and cancelling', () => {
    it('sends a paying company to the change page of Stripe, with the one subscription it has', async () => {
        const { team, business } = await ready()
        const subscription = await subscribe({ account: acme, planId: team.id })
        expect(await choose({ account: acme, planId: business.id })).toBe('https://billing.stripe.com/subscription_update_confirm')
        const page = stripe.madeTo('/v1/billing_portal/sessions').at(-1)
        expect(Object.fromEntries(page?.params ?? [])).toMatchObject({
            'flow_data[subscription_update_confirm][subscription]': subscription.id,
            'flow_data[subscription_update_confirm][items][0][price]': business.priceId,
            'flow_data[subscription_update_confirm][items][0][id]': `si_${subscription.id}`,
        })
        expect(stripe.madeTo('/v1/checkout/sessions')).toHaveLength(1)
        subscription.price = business.priceId
        await tell({ customer: subscription.customer })
        expect(await viewOf(acme)).toMatchObject({ plan: { name: 'Business' }, priceCents: 19900 })
    })

    it('does not give a bigger plan before it is paid', async () => {
        const { team, business } = await ready()
        const subscription = await subscribe({ account: acme, planId: team.id })
        Object.assign(subscription, { price: business.priceId, status: 'past_due' })
        await tell({ customer: subscription.customer })
        expect(await viewOf(acme)).toMatchObject({ plan: { name: 'Team' }, problem: 'payment' })
        subscription.status = 'active'
        await tell({ customer: subscription.customer })
        expect(await viewOf(acme)).toMatchObject({ plan: { name: 'Business' }, problem: null })
    })

    it('shows a smaller plan that starts later, and keeps the bigger one until then', async () => {
        const { team, business } = await ready()
        const subscription = await subscribe({ account: acme, planId: business.id })
        subscription.schedule = team.priceId
        await tell({ customer: subscription.customer })
        expect(await viewOf(acme)).toMatchObject({ plan: { name: 'Business' }, next: { name: 'Team', at: new Date(PERIOD_END * 1000).toISOString() } })
        Object.assign(subscription, { schedule: null, price: team.priceId })
        await tell({ customer: subscription.customer })
        expect(await viewOf(acme)).toMatchObject({ plan: { name: 'Team' }, next: null })
    })

    it('keeps the plan until the paid month is over, then goes back to the start plan', async () => {
        const { team } = await ready()
        const subscription = await subscribe({ account: acme, planId: team.id })
        const page = await on.call({ account: acme, method: 'POST', url: `${PLAN}/cancel` })
        expect(page.json()).toEqual({ url: 'https://billing.stripe.com/subscription_cancel' })
        subscription.cancel_at = PERIOD_END
        await tell({ customer: subscription.customer })
        expect(await viewOf(acme)).toMatchObject({ plan: { name: 'Team' }, cancelAt: new Date(PERIOD_END * 1000).toISOString(), problem: null })
        Object.assign(subscription, { status: 'canceled', cancellation_details: { reason: 'cancellation_requested' } })
        await tell({ customer: subscription.customer, type: 'customer.subscription.deleted' })
        expect(await viewOf(acme)).toMatchObject({ plan: { name: 'Free' }, source: 'start', hasSubscription: false, cancelAt: null, isReadOnly: false })
        expect(await choose({ account: acme, planId: team.id })).toContain('checkout.stripe.com')
        expect(stripe.madeTo('/v1/customers')).toHaveLength(1)
    })
})

describe('A failed payment', () => {
    it('keeps working for a while, then only lets people look, and comes back when paid', async () => {
        const { team } = await ready()
        const subscription = await subscribe({ account: acme, planId: team.id })
        subscription.status = 'past_due'
        await tell({ customer: subscription.customer, type: 'invoice.payment_failed' })
        const failing = await statusOf(acme)
        expect(failing).toMatchObject({ problem: 'payment', isReadOnly: false })
        expect(daysUntil(failing.graceEndsAt)).toBe(14)
        expect((await makeTeam(acme)).statusCode).toBe(StatusCodes.CREATED)
        await vi.waitFor(() => expect(smtp.messages).toHaveLength(1), WAIT)
        expect(smtp.messages[0].raw).toContain('payment did not go through')

        await tell({ customer: subscription.customer, type: 'invoice.payment_failed' })
        expect((await statusOf(acme)).graceEndsAt).toBe(failing.graceEndsAt)

        await endGrace(acme)
        await vbPlanSweep(app.log).run()
        await vbPlanSweep(app.log).run()
        await vi.waitFor(() => expect(smtp.messages).toHaveLength(2), WAIT)
        expect(await statusOf(acme)).toMatchObject({ isReadOnly: true })
        const refused = await makeTeam(acme)
        expect(refused.statusCode).toBe(StatusCodes.PAYMENT_REQUIRED)
        expect(refused.json()).toMatchObject({ code: 'VB_PLAN_LIMIT', params: { limitCode: 'plan_read_only' } })
        expect((await makeTeam(oak)).statusCode).toBe(StatusCodes.CREATED)

        subscription.status = 'active'
        await tell({ customer: subscription.customer, type: 'invoice.paid' })
        expect(await statusOf(acme)).toEqual({ isOn: true, isReadOnly: false, problem: null, graceEndsAt: null })
        expect((await makeTeam(acme)).statusCode).toBe(StatusCodes.CREATED)
        expect(smtp.messages).toHaveLength(2)
    })

    it('stops runs, AI, agents and Knowledge, but still lets people look, sign in, pay and remove', async () => {
        const { team } = await ready()
        await lock({ account: acme, planId: team.id })
        const model = vi.spyOn(aiUtils, 'createModel')
        expect(await billingProvider.get(app.log).shouldBlockOnCredits({ platformId: acme.platformId, projectId: acme.projectId })).toBe(true)
        expect(await billingProvider.get(app.log).shouldBlockOnCredits({ platformId: oak.platformId, projectId: oak.projectId })).toBe(false)
        expect(await vbLocalAi.run({ task: 'generate', body: { prompt: 'Hi' }, platformId: acme.platformId, projectId: acme.projectId, log: app.log })).toMatchObject({ status: StatusCodes.PAYMENT_REQUIRED, data: { code: 'plan_read_only' } })
        expect(model).not.toHaveBeenCalled()
        const refused = await Promise.all([
            on.call({ account: acme, method: 'POST', url: '/api/v1/flows', body: { displayName: 'New', projectId: acme.projectId } }),
            on.call({ account: acme, method: 'POST', url: '/api/v1/vb/agents', body: { projectId: acme.projectId, name: 'New' } }),
            on.call({ account: acme, method: 'POST', url: '/api/v1/vb/library/sources/files', body: { projectId: acme.projectId, name: 'New', scope: 'team' } }),
        ])
        expect(refused.map((reply) => reply.statusCode)).toEqual(refused.map(() => StatusCodes.PAYMENT_REQUIRED))
        const allowed = await Promise.all([
            on.call({ account: acme, method: 'GET', url: `/api/v1/flows?projectId=${acme.projectId}` }),
            on.call({ account: acme, method: 'POST', url: '/api/v1/vb/library/find', body: { projectId: acme.projectId, query: 'returns' } }),
            on.call({ account: acme, method: 'POST', url: `${PLAN}/payments-page` }),
            app.inject({ method: 'POST', url: '/api/v1/authentication/sign-in', body: { email: 'ada@acme.test', password: 'Password1234!' } }),
        ])
        expect(allowed.map((reply) => reply.statusCode)).toEqual(allowed.map(() => StatusCodes.OK))
    })

    it('stays that way when Stripe gives up on the card, until the company pays or takes the start plan', async () => {
        const { free, team } = await ready()
        const subscription = await lock({ account: acme, planId: team.id })
        Object.assign(subscription, { status: 'canceled', cancellation_details: { reason: 'payment_failed' } })
        await tell({ customer: subscription.customer, type: 'customer.subscription.deleted' })
        expect(await viewOf(acme)).toMatchObject({ isReadOnly: true, problem: 'payment', hasSubscription: false, plan: { name: 'Team' } })
        const url = await choose({ account: acme, planId: team.id })
        expect(url).toContain('checkout.stripe.com')
        expect(await choose({ account: acme, planId: free.id })).toBeNull()
        expect(await viewOf(acme)).toMatchObject({ isReadOnly: false, problem: null, plan: { name: 'Free' }, source: 'start' })
        await tell({ customer: subscription.customer })
        expect(await viewOf(acme)).toMatchObject({ problem: null, plan: { name: 'Free' } })
        expect(() => stripe.pay(url ?? '')).toThrow('closed')
    })

    it('tells people who are not admins only what they need to know', async () => {
        const { team } = await ready()
        const ben = await addPerson({ account: acme, email: 'ben@acme.test' })
        await lock({ account: acme, planId: team.id })
        expect(await statusOf(ben)).toEqual({ isOn: true, isReadOnly: true, problem: null, graceEndsAt: null })
    })

    it('finds out within a day even if a message from Stripe got lost', async () => {
        const { team } = await ready()
        const subscription = await subscribe({ account: acme, planId: team.id })
        subscription.status = 'past_due'
        await vbPlanSweep(app.log).run()
        expect((await statusOf(acme)).problem).toBeNull()
        await databaseConnection().query('UPDATE "vb_company_plan" SET "checkedAt" = now() - interval \'25 hours\'')
        await vbPlanSweep(app.log).run()
        expect((await statusOf(acme)).problem).toBe('payment')
    })
})

describe('What a plan includes', () => {
    it('stops invitations when the plan is full, counting those still waiting', async () => {
        await ready()
        expect((await invite({ account: acme, email: 'ben@acme.test' })).statusCode).toBe(StatusCodes.CREATED)
        const full = await invite({ account: acme, email: 'cas@acme.test' })
        expect(full.statusCode).toBe(StatusCodes.PAYMENT_REQUIRED)
        expect(full.json()).toMatchObject({ params: { limitCode: 'plan_people_limit', limit: 2, usage: 2 } })
        expect((await invite({ account: acme, email: 'ben@acme.test' })).statusCode).toBe(StatusCodes.CREATED)
        expect((await viewOf(acme)).use).toMatchObject({ people: 1, invited: 1 })
        expect((await invite({ account: operator, email: 'x1@vb.test' })).statusCode).toBe(StatusCodes.CREATED)
        expect((await invite({ account: operator, email: 'x2@vb.test' })).statusCode).toBe(StatusCodes.CREATED)
    })

    it.runIf(process.env.AP_DB_TYPE === 'POSTGRES')('lets only as many people in as there is room for, even all at once', async () => {
        const { team } = await ready()
        await subscribe({ account: acme, planId: team.id })
        const replies = await Promise.all(['b', 'c', 'd', 'e', 'f', 'g', 'h'].map((name) => invite({ account: acme, email: `${name}@acme.test` })))
        expect(replies.filter((reply) => reply.statusCode === StatusCodes.CREATED)).toHaveLength(4)
    })

    it('gives time to remove people after moving to a smaller plan, and ends as soon as they are gone', async () => {
        const { team } = await ready()
        const subscription = await subscribe({ account: acme, planId: team.id })
        const people = [await addPerson({ account: acme, email: 'ben@acme.test' }), await addPerson({ account: acme, email: 'cas@acme.test' })]
        Object.assign(subscription, { status: 'canceled', cancellation_details: { reason: 'cancellation_requested' } })
        await tell({ customer: subscription.customer })
        expect(await statusOf(acme)).toMatchObject({ problem: 'people', isReadOnly: false })
        await endGrace(acme)
        expect(await statusOf(acme)).toMatchObject({ isReadOnly: true })
        const removed = await on.call({ account: acme, method: 'POST', url: `/api/v1/users/${people[0].id}`, body: { status: 'INACTIVE' } })
        expect(removed.statusCode, removed.body).toBe(StatusCodes.OK)
        expect(await statusOf(acme)).toMatchObject({ problem: null, isReadOnly: false })
        const back = await on.call({ account: acme, method: 'POST', url: `/api/v1/users/${people[0].id}`, body: { status: 'ACTIVE' } })
        expect(back.statusCode).toBe(StatusCodes.PAYMENT_REQUIRED)
    })

    it('sets the monthly AI amount, and AI starts again after an upgrade', async () => {
        const { team } = await ready()
        expect(await aiOf(acme)).toMatchObject({ limitUsd: 2, ceilingUsd: 2 })
        await databaseConnection().query('INSERT INTO "vb_ai_usage" ("id", "platformId", "projectId", "source", "provider", "model", "sharedKey", "status", "costUsd") VALUES (\'u1\', $1, $2, \'chat\', \'openai\', \'big-model\', true, \'done\', 2)', [acme.platformId, acme.projectId])
        const model = new MockLanguageModelV4()
        vi.spyOn(aiUtils, 'createModel').mockReturnValue(model)
        await vbLocalAi.run({ task: 'generate', body: { prompt: 'Hi' }, platformId: acme.platformId, projectId: acme.projectId, log: app.log })
        expect(await aiOf(acme)).toMatchObject({ state: 'stopped' })
        await subscribe({ account: acme, planId: team.id })
        expect(await aiOf(acme)).toMatchObject({ state: 'ok', limitUsd: 20, ceilingUsd: 20 })
        const companies = await vbAiUsageService(app.log).companies()
        const maximumOf = (account: Account): number | undefined => companies.find((company) => company.platformId === account.platformId)?.ceilingUsd
        expect([acme, oak, operator].map(maximumOf)).toEqual([20, 2, 1])
        await on.call({ account: operator, method: 'POST', url: `/api/v1/vb/ai-usage/companies/${acme.platformId}/ceiling`, body: { ceilingUsd: 7 } })
        expect(await aiOf(acme)).toMatchObject({ ceilingUsd: 7 })
    })

    it('leaves pages out when Knowledge is full, keeps the old ones, and reads the rest after an upgrade', async () => {
        const { team } = await ready()
        const sourceId = await addFiles({ account: acme, names: ['one', 'two', 'three'] })
        const source = await on.settled({ account: acme, sourceId })
        expect(source.pages).toBe(2)
        expect(await on.countOf('"vb_document" WHERE "status" = \'ready\'')).toBe(2)
        expect(await on.countOf('"vb_document" WHERE "error" = \'plan_full\'')).toBe(1)
        expect((await viewOf(acme)).use.pages).toBe(2)
        await subscribe({ account: acme, planId: team.id })
        await on.check({ account: acme, sourceId })
        expect(await on.countOf('"vb_document" WHERE "status" = \'ready\'')).toBe(3)
    })
})

describe('Plans given by hand', () => {
    it('gives a plan without payment, and takes it back', async () => {
        const { team } = await ready()
        const given = await give({ account: acme, planId: team.id })
        expect(given.find((company) => company.platformId === acme.platformId)).toMatchObject({ planName: 'Team', source: 'given', hasSubscription: false, problem: null })
        expect(given.map((company) => company.platformId)).not.toContain(operator.platformId)
        expect(await viewOf(acme)).toMatchObject({ source: 'given', plan: { name: 'Team' }, hasInvoices: false })
        await give({ account: acme, planId: null })
        expect(await viewOf(acme)).toMatchObject({ source: 'start', plan: { name: 'Free' } })
        expect(stripe.checkouts.size).toBe(0)
    })

    it('does not touch a company that pays', async () => {
        const { team, business } = await ready()
        await subscribe({ account: acme, planId: team.id })
        const reply = await on.call({ account: operator, method: 'POST', url: `${PLANS}/companies/${acme.platformId}`, body: { planId: business.id } })
        expect(reply.json()).toMatchObject({ params: { message: 'pays_through_stripe' } })
        expect((await viewOf(acme)).plan?.name).toBe('Team')
    })
})

describe('The switch', () => {
    it('changes nothing while it is off', async () => {
        const { team } = await ready()
        await lock({ account: acme, planId: team.id })
        vi.stubEnv('AP_VB_PAID_PLANS', 'false')
        expect(await statusOf(acme)).toEqual({ isOn: false, isReadOnly: false, problem: null, graceEndsAt: null })
        expect((await makeTeam(acme)).statusCode).toBe(StatusCodes.CREATED)
        expect(await aiOf(acme)).toMatchObject({ ceilingUsd: 1 })
        for (const name of ['p', 'q', 'r']) {
            expect((await invite({ account: oak, email: `${name}@oak.test` })).statusCode).toBe(StatusCodes.CREATED)
        }
        expect((await on.call({ account: acme, method: 'POST', url: `${PLAN}/choose`, body: { planId: team.id } })).statusCode).toBe(StatusCodes.NOT_FOUND)
    })

    it('can be on for one company', async () => {
        vi.stubEnv('AP_VB_PAID_PLANS', acme.platformId)
        await ready()
        expect((await statusOf(acme)).isOn).toBe(true)
        expect((await statusOf(oak)).isOn).toBe(false)
        expect((await statusOf(operator)).isOn).toBe(false)
    })
})

async function ready(): Promise<{ free: OwnPlanView, team: Sold, business: Sold }> {
    await connect()
    await addPlan(FREE)
    await addPlan(TEAM)
    const plans = await addPlan(BUSINESS)
    const sold = await Promise.all(['Team', 'Business'].map(async (name) => {
        const plan = plans.find((candidate) => candidate.name === name)
        const [{ stripePriceId }] = await databaseConnection().query('SELECT "stripePriceId" FROM "vb_plan" WHERE "id" = $1', [plan?.id])
        return { id: plan?.id ?? '', priceId: String(stripePriceId) }
    }))
    return { free: plans[0], team: sold[0], business: sold[1] }
}

async function trialReady(): Promise<{ trial: OwnPlanView, team: { id: string } }> {
    await connect()
    await addPlan(TRIAL)
    const [trial, team] = await addPlan(TEAM)
    return { trial, team }
}

async function moveTrialEnd({ account, to }: { account: Account, to: string }): Promise<void> {
    await databaseConnection().query('UPDATE "vb_company_plan" SET "trialEndsAt" = now() + $2::interval, "graceEndsAt" = CASE WHEN "problem" = \'trial\' THEN now() + $2::interval ELSE "graceEndsAt" END WHERE "platformId" = $1', [account.platformId, to])
}

async function connect() {
    const reply = await on.call({ account: operator, method: 'POST', url: `${PLANS}/setup`, body: { secretKey: SECRET_KEY } })
    expect(reply.statusCode, reply.body).toBe(StatusCodes.OK)
    return reply
}

async function addPlan(change: PlanChange): Promise<OwnPlanView[]> {
    const reply = await on.call({ account: operator, method: 'POST', url: PLANS, body: change })
    expect(reply.statusCode, reply.body).toBe(StatusCodes.OK)
    return reply.json<OwnPlanView[]>()
}

async function savePlan({ id, change }: { id: string, change: PlanChange }): Promise<void> {
    const reply = await on.call({ account: operator, method: 'POST', url: `${PLANS}/${id}`, body: change })
    expect(reply.statusCode, reply.body).toBe(StatusCodes.OK)
}

async function choose({ account, planId }: { account: Account, planId: string }): Promise<string | null> {
    const reply = await on.call({ account, method: 'POST', url: `${PLAN}/choose`, body: { planId } })
    expect(reply.statusCode, reply.body).toBe(StatusCodes.OK)
    return reply.json<{ url: string | null }>().url
}

async function subscribe({ account, planId }: { account: Account, planId: string }) {
    const subscription = stripe.pay(await choose({ account, planId }) ?? '')
    await tell({ customer: subscription.customer })
    return subscription
}

async function lock({ account, planId }: { account: Account, planId: string }) {
    const subscription = await subscribe({ account, planId })
    subscription.status = 'past_due'
    await tell({ customer: subscription.customer })
    await endGrace(account)
    return subscription
}

async function endGrace({ platformId }: Account): Promise<void> {
    await databaseConnection().query('UPDATE "vb_company_plan" SET "graceEndsAt" = now() - interval \'1 minute\' WHERE "platformId" = $1', [platformId])
}

async function tell(news: { customer: string, type?: string }) {
    return deliver(stripe.news(news))
}

async function deliver({ rawBody, signature }: { rawBody: string, signature: string }) {
    return app.inject({ method: 'POST', url: EVENTS, headers: { 'content-type': 'application/json', 'stripe-signature': signature }, payload: rawBody })
}

async function viewOf(account: Account): Promise<CompanyPlanView> {
    const reply = await on.call({ account, method: 'GET', url: PLAN })
    expect(reply.statusCode, reply.body).toBe(StatusCodes.OK)
    return reply.json<CompanyPlanView>()
}

async function statusOf(account: Account): Promise<PlanStatus> {
    return (await on.call({ account, method: 'GET', url: `${PLAN}/status` })).json<PlanStatus>()
}

async function aiOf(account: Account) {
    return (await on.call({ account, method: 'GET', url: '/api/v1/vb/ai-usage' })).json<{ limitUsd: number, ceilingUsd: number, state: string }>()
}

async function give({ account, planId }: { account: Account, planId: string | null }): Promise<CompanyWithPlan[]> {
    const reply = await on.call({ account: operator, method: 'POST', url: `${PLANS}/companies/${account.platformId}`, body: { planId } })
    expect(reply.statusCode, reply.body).toBe(StatusCodes.OK)
    return reply.json<CompanyWithPlan[]>()
}

async function rowOf({ platformId }: Account): Promise<Record<string, unknown>> {
    const [row] = await databaseConnection().query('SELECT * FROM "vb_company_plan" WHERE "platformId" = $1', [platformId])
    return row
}

function withoutTimes({ updated: _updated, checkedAt: _checkedAt, ...row }: Record<string, unknown>): Record<string, unknown> {
    return row
}

async function invite({ account, email }: { account: Account, email: string }) {
    return on.call({ account, method: 'POST', url: '/api/v1/user-invitations', body: { email, type: 'PLATFORM', platformRole: 'MEMBER' } })
}

async function addPerson({ account, email }: { account: Account, email: string }): Promise<Account> {
    const address = `${Math.random().toString(36).slice(2)}-${email}`
    vi.stubEnv('AP_SMTP_HOST', '')
    const invited = await invite({ account, email: address })
    vi.stubEnv('AP_SMTP_HOST', '127.0.0.1')
    expect(invited.statusCode, invited.body).toBe(StatusCodes.CREATED)
    const invitationToken = new URL(invited.json<{ link: string }>().link).searchParams.get('token')
    const joined = await app.inject({
        method: 'POST',
        url: '/api/v1/authentication/sign-up',
        body: { email: address, password: 'Password1234!', firstName: 'New', lastName: 'Person', trackEvents: false, newsLetter: false, invitationToken },
    })
    expect(joined.statusCode, joined.body).toBe(StatusCodes.OK)
    return joined.json<Account>()
}

async function makeTeam(account: Account) {
    return on.call({ account, method: 'POST', url: '/api/v1/projects', body: { displayName: 'Another team' } })
}

async function addFiles({ account, names }: { account: Account, names: string[] }): Promise<string> {
    const created = await on.call({ account, method: 'POST', url: '/api/v1/vb/library/sources/files', body: { projectId: account.projectId, name: 'Papers', scope: 'team' } })
    expect(created.statusCode, created.body).toBe(StatusCodes.CREATED)
    const { id } = created.json<{ id: string }>()
    for (const name of names) {
        const form = new FormData()
        form.append('file', new Blob([`# ${name}\nThis paper is about ${name}.`]), `${name}.txt`)
        const encoded = new Response(form)
        const uploaded = await app.inject({
            method: 'POST',
            url: `/api/v1/vb/library/sources/${id}/files`,
            headers: { authorization: `Bearer ${account.token}`, 'content-type': encoded.headers.get('content-type') ?? '' },
            payload: Buffer.from(await encoded.arrayBuffer()),
        })
        expect(uploaded.statusCode, uploaded.body).toBe(StatusCodes.CREATED)
    }
    await on.check({ account, sourceId: id })
    return id
}

function daysUntil(date: string | null): number {
    return Math.round((Date.parse(date ?? '') - Date.now()) / DAY_MS)
}

const FREE: PlanChange = { name: 'Free', about: '', priceCents: 0, people: 2, aiUsd: 2, pages: 2, isStart: true, trialDays: null, isOffered: false }
const TRIAL: PlanChange = { ...FREE, name: 'Free trial', trialDays: 14 }
const TEAM: PlanChange = { name: 'Team', about: 'For one team', priceCents: 4900, people: 5, aiUsd: 20, pages: 1000, isStart: false, trialDays: null, isOffered: true }
const BUSINESS: PlanChange = { name: 'Business', about: 'For the whole company', priceCents: 19900, people: null, aiUsd: 100, pages: null, isStart: false, trialDays: null, isOffered: true }

type Sold = { id: string, priceId: string }
