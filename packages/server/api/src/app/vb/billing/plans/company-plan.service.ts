import { ActivepiecesError, apId, ErrorCode, isNil, tryCatch } from '@activepieces/core-utils'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { repoFactory } from '../../../core/db/repo-factory'
import { distributedLock } from '../../../database/redis-connections'
import { domainHelper } from '../../../helper/domain-helper'
import { platformService } from '../../../platform/platform.service'
import { userService } from '../../../user/user-service'
import { userInvitationsService } from '../../../user-invitations/user-invitation.service'
import { vbAiUsageService } from '../../ai/ai-usage.service'
import { billingProblems } from './billing-problems'
import { vbBillingSetup } from './billing-setup.service'
import { vbPlanAlert } from './plan-alert'
import { planViews, vbPlanCatalog } from './plan-catalog.service'
import { vbPlanRules } from './plan-rules'
import { CompanyPlanView, CompanyWithPlan, PLAN_RULES, PlanProblem, PlanSource, PlanStatus } from './plan-types'
import { VbBillingSetup, VbCompanyPlan, VbCompanyPlanEntity, VbPlan, VbPlanEntity } from './plan.entities'
import { PortalFlow, StripeProblem, StripeSubscription } from './stripe-client'
import { stripeStatuses } from './stripe-statuses'

const planRepo = repoFactory(VbPlanEntity)
const companyPlanRepo = repoFactory(VbCompanyPlanEntity)

export const vbCompanyPlans = (log: FastifyBaseLogger) => ({
    async status({ platformId }: CompanyParams): Promise<PlanStatus> {
        if (!await vbPlanRules.applyTo({ platformId })) {
            return NO_PLAN_RULES
        }
        const [company, plan] = await Promise.all([companyPlanRepo().findOneBy({ platformId }), vbPlanRules.planOf({ platformId })])
        if (company?.problem !== 'people' && isOnTrial({ company, plan }) === (company?.problem === 'trial')) {
            return statusOf(company)
        }
        await this.check({ platformId })
        return statusOf(await companyPlanRepo().findOneBy({ platformId }))
    },
    async view({ platformId }: CompanyParams): Promise<CompanyPlanView> {
        const status = await this.status({ platformId })
        const [company, plan, setup, offers, use] = await Promise.all([
            companyPlanRepo().findOneBy({ platformId }),
            vbPlanRules.planOf({ platformId }),
            vbBillingSetup(log).current(),
            vbPlanCatalog(log).offers(),
            useOf({ platformId, log }),
        ])
        const next = isNil(company?.nextPlanId) ? null : await planRepo().findOneBy({ id: company.nextPlanId })
        return {
            ...status,
            canPay: !isNil(setup),
            isTest: setup?.isLive === false,
            source: company?.source ?? 'start',
            plan: isNil(plan) ? null : planViews.of(plan),
            hasSubscription: stripeStatuses.isRunning(company?.subscriptionStatus ?? null),
            hasInvoices: !isNil(company?.subscriptionId),
            priceCents: company?.priceCents ?? null,
            paidUntil: dateOf(company?.paidUntil),
            cancelAt: dateOf(company?.cancelAt),
            next: isNil(next) || isNil(company?.nextPlanAt) ? null : { name: next.name, at: dayjs(company.nextPlanAt).toISOString() },
            use,
            offers: offers.map((offer) => planViews.of(offer)),
        }
    },
    async choose({ platformId, planId, userId }: ChooseParams): Promise<string | null> {
        const [isOn, plan] = await Promise.all([vbPlanRules.applyTo({ platformId }), planRepo().findOneBy({ id: planId })])
        if (!isOn || isNil(plan) || hasTrial(plan) || !(plan.isStart || plan.isOffered)) {
            throw notFound(planId)
        }
        return exclusively({
            platformId,
            log,
            fn: async () => {
                const company = await closeOpenCheckout({ company: await rowOf({ platformId }), log })
                const subscription = isNil(company.customerId) ? null : await syncNow({ company, log })
                const synced = await rowOf({ platformId })
                if (isNil(subscription)) {
                    return plan.isStart ? startOver({ company: synced, log }) : payFor({ company: synced, plan, userId, log })
                }
                if (synced.planId === plan.id && synced.source === 'stripe') {
                    throw billingProblems.of('already_on_plan')
                }
                const isSettled = isNil(synced.problem) || synced.problem === 'people'
                const canChange = isSettled && isNil(synced.cancelAt) && isNil(synced.nextPlanAt)
                return portalPage({ company: synced, flow: canChange ? flowTo({ subscription, plan }) : undefined, log })
            },
        })
    },
    async openPortal({ platformId }: CompanyParams): Promise<string> {
        const company = await rowOf({ platformId })
        return portalPage({ company, log })
    },
    async cancel({ platformId }: CompanyParams): Promise<string> {
        const company = await rowOf({ platformId })
        if (isNil(company.subscriptionId) || !stripeStatuses.isRunning(company.subscriptionStatus)) {
            throw billingProblems.of('nothing_to_cancel')
        }
        return portalPage({ company, flow: isNil(company.cancelAt) ? { type: 'cancel', subscriptionId: company.subscriptionId } : undefined, log })
    },
    async refresh({ platformId }: CompanyParams): Promise<void> {
        await exclusively({
            platformId,
            log,
            fn: async () => {
                const company = await companyPlanRepo().findOneBy({ platformId })
                if (!isNil(company?.customerId)) {
                    await syncNow({ company, log })
                }
            },
        })
    },
    async refreshCustomer({ customerId }: { customerId: string }): Promise<void> {
        const company = await companyPlanRepo().findOneBy({ customerId })
        if (!isNil(company)) {
            await this.refresh({ platformId: company.platformId })
        }
    },
    async give({ platformId, planId }: { platformId: string, planId: string | null }): Promise<void> {
        const plan = isNil(planId) ? null : await planRepo().findOneBy({ id: planId })
        if (!isNil(planId) && isNil(plan)) {
            throw notFound(planId)
        }
        await platformService(log).getOneOrThrow(platformId)
        await exclusively({
            platformId,
            log,
            fn: async () => {
                const company = await closeOpenCheckout({ company: await rowOf({ platformId }), log })
                if (stripeStatuses.isRunning(company.subscriptionStatus)) {
                    throw billingProblems.of('pays_through_stripe')
                }
                const isGiven = !isNil(plan) && !plan.isStart
                await change({ company, next: { source: isGiven ? 'given' : 'start', planId: isGiven ? plan.id : null, problem: null }, log })
            },
        })
    },
    async check({ platformId }: CompanyParams): Promise<void> {
        await exclusively({
            platformId,
            log,
            fn: async () => {
                const company = await companyPlanRepo().findOneBy({ platformId })
                const isTrial = isOnTrial({ company, plan: await vbPlanRules.planOf({ platformId }) })
                const isTooMany = await hasTooManyPeople({ platformId, log })
                if (isTrial || isTooMany || !isNil(company?.problem)) {
                    await change({ company: company ?? await rowOf({ platformId }), next: {}, log })
                }
            },
        })
    },
    async companies(): Promise<CompanyWithPlan[]> {
        const [rows, start] = await Promise.all([companyPlanRepo().query(COMPANIES_SQL, [COMPANY_LIST_LIMIT]), planRepo().findOneBy({ isStart: true })])
        return z.array(CompanyRow).parse(rows).map((row) => ({
            platformId: row.platformId,
            name: row.name,
            people: row.people,
            source: row.source ?? 'start',
            planId: row.planId,
            planName: row.planName ?? start?.name ?? null,
            hasSubscription: stripeStatuses.isRunning(row.subscriptionStatus),
            priceCents: row.priceCents,
            cancelAt: dateOf(row.cancelAt),
            problem: row.problem,
            graceEndsAt: dateOf(row.graceEndsAt),
            isReadOnly: vbPlanRules.isOnFor(row) && vbPlanRules.isLocked(row),
        }))
    },
    async restartAiOn({ planId }: { planId: string }): Promise<void> {
        const plan = await planRepo().findOneBy({ id: planId })
        const rows = PlatformIds.parse(await companyPlanRepo().query(plan?.isStart ? ON_START_PLAN_SQL : ON_PLAN_SQL, plan?.isStart ? [] : [planId]))
        await Promise.all(rows.map((row) => vbAiUsageService(log).startAgain(row)))
    },
})

async function payFor({ company, plan, userId, log }: { company: VbCompanyPlan, plan: VbPlan, userId: string, log: FastifyBaseLogger }): Promise<string> {
    const setup = await setupOrThrow(log)
    if (isNil(plan.stripePriceId)) {
        throw billingProblems.of('payment_page_unavailable')
    }
    const stripe = await vbBillingSetup(log).clientFor(setup)
    const { platformId } = company
    const customerId = company.customerId ?? await stripe.createCustomer({ ...await payerOf({ platformId, userId, log }), platformId })
    await companyPlanRepo().update({ id: company.id }, { customerId })
    const [successUrl, cancelUrl] = await Promise.all([domainHelper.getPublicUrl({ path: 'platform/plan?paid=1' }), domainHelper.getPublicUrl({ path: 'platform/plan' })])
    const checkout = await stripe.createCheckout({ customerId, priceId: plan.stripePriceId, platformId, successUrl, cancelUrl })
    await companyPlanRepo().update({ id: company.id }, { checkoutId: checkout.id })
    return checkout.url
}

async function payerOf({ platformId, userId, log }: { platformId: string, userId: string, log: FastifyBaseLogger }): Promise<{ email: string, name: string }> {
    const [{ email }, { name }] = await Promise.all([userService(log).getMetaInformation({ id: userId }), platformService(log).getOneOrThrow(platformId)])
    return { email, name }
}

async function startOver({ company, log }: { company: VbCompanyPlan, log: FastifyBaseLogger }): Promise<null> {
    if (company.source !== 'stripe') {
        throw billingProblems.of('already_on_plan')
    }
    await change({ company, next: { source: 'start', planId: null, problem: null }, log })
    return null
}

async function closeOpenCheckout({ company, log }: { company: VbCompanyPlan, log: FastifyBaseLogger }): Promise<VbCompanyPlan> {
    const { checkoutId } = company
    const setup = await vbBillingSetup(log).current()
    if (isNil(checkoutId) || isNil(setup)) {
        return company
    }
    const stripe = await vbBillingSetup(log).clientFor(setup)
    const { error } = await tryCatch(() => stripe.closeCheckout({ id: checkoutId }))
    if (!isNil(error) && !(error instanceof StripeProblem && error.code !== 'unreachable')) {
        throw error
    }
    log.info({ platform: { id: company.platformId }, checkout: { wasOpen: isNil(error) } }, '[vbCompanyPlans] Closed the earlier payment page')
    await companyPlanRepo().update({ id: company.id }, { checkoutId: null })
    return { ...company, checkoutId: null }
}

async function portalPage({ company, flow, log }: { company: VbCompanyPlan, flow?: PortalFlow, log: FastifyBaseLogger }): Promise<string> {
    const setup = await setupOrThrow(log)
    if (isNil(company.customerId)) {
        throw billingProblems.of('no_invoices_yet')
    }
    const stripe = await vbBillingSetup(log).clientFor(setup)
    return stripe.openPortal({ customerId: company.customerId, portalId: setup.portalId, returnUrl: await domainHelper.getPublicUrl({ path: 'platform/plan?back=1' }), flow })
}

function flowTo({ subscription, plan }: { subscription: StripeSubscription, plan: VbPlan }): PortalFlow {
    if (plan.isStart) {
        return { type: 'cancel', subscriptionId: subscription.id }
    }
    const [item] = subscription.items.data
    if (isNil(item) || isNil(plan.stripePriceId)) {
        throw billingProblems.of('payment_page_unavailable')
    }
    return { type: 'change', subscriptionId: subscription.id, itemId: item.id, priceId: plan.stripePriceId }
}

async function syncNow({ company, log }: { company: VbCompanyPlan, log: FastifyBaseLogger }): Promise<StripeSubscription | null> {
    const setup = await vbBillingSetup(log).current()
    const { customerId } = company
    if (isNil(setup) || isNil(customerId)) {
        return null
    }
    const all = await (await vbBillingSetup(log).clientFor(setup)).subscriptionsOf({ customerId })
    const running = all.filter(({ status }) => stripeStatuses.isRunning(status))
    if (running.length > 1) {
        log.error({ platform: { id: company.platformId }, subscriptions: { count: running.length } }, '[vbCompanyPlans#syncNow] This company pays for more than one plan. End one of them in Stripe')
    }
    const subscription = running.find(({ status }) => stripeStatuses.isPaid(status)) ?? running[0] ?? null
    const next = isNil(subscription) ? withoutSubscription({ company, all }) : await withSubscription({ company, subscription, log })
    await change({ company, next: { ...next, checkedAt: dayjs().toISOString() }, log })
    return subscription
}

async function withSubscription({ company, subscription, log }: { company: VbCompanyPlan, subscription: StripeSubscription, log: FastifyBaseLogger }): Promise<CompanyChange> {
    const [item] = subscription.items.data
    const plan = await planRepo().findOneBy({ stripeProductId: item.price.product })
    if (isNil(plan)) {
        log.error({ platform: { id: company.platformId } }, '[vbCompanyPlans#withSubscription] This company pays for something that is none of our plans')
    }
    const isPaid = stripeStatuses.isPaid(subscription.status)
    const isUnpaidChange = !isPaid && company.subscriptionId === subscription.id
    const cancelAt = subscription.cancel_at ?? (subscription.cancel_at_period_end ? item.current_period_end : null)
    return {
        source: 'stripe',
        planId: isUnpaidChange ? company.planId : plan?.id ?? company.planId,
        subscriptionId: subscription.id,
        subscriptionStatus: subscription.status,
        priceCents: item.price.unit_amount,
        paidUntil: fromStripe(item.current_period_end),
        cancelAt: isNil(cancelAt) ? null : fromStripe(cancelAt),
        ...(isNil(cancelAt) ? await scheduledChange({ subscription, priceId: item.price.id }) : NO_NEXT_PLAN),
        problem: isPaid ? null : 'payment',
    }
}

async function scheduledChange({ subscription, priceId }: { subscription: StripeSubscription, priceId: string }): Promise<Pick<VbCompanyPlan, 'nextPlanId' | 'nextPlanAt'>> {
    const { schedule } = subscription
    const startsAt = schedule?.current_phase?.end_date
    const upcoming = schedule?.phases.find((phase) => phase.start_date === startsAt)?.items[0]?.price
    if (isNil(startsAt) || isNil(upcoming) || upcoming === priceId) {
        return NO_NEXT_PLAN
    }
    const plan = await planRepo().findOneBy({ stripePriceId: upcoming })
    return isNil(plan) ? NO_NEXT_PLAN : { nextPlanId: plan.id, nextPlanAt: fromStripe(startsAt) }
}

function withoutSubscription({ company, all }: { company: VbCompanyPlan, all: StripeSubscription[] }): CompanyChange {
    const last = all.find(({ id }) => id === company.subscriptionId)
    const over = { subscriptionStatus: last?.status ?? company.subscriptionStatus, paidUntil: null, cancelAt: null, ...NO_NEXT_PLAN }
    if (company.source !== 'stripe') {
        return over
    }
    const wasLost = LOST_REASONS.includes(last?.cancellation_details?.reason ?? '')
    return wasLost ? { ...over, problem: 'payment' } : { ...over, source: 'start', planId: null, priceCents: null, problem: null }
}

async function change({ company, next, log }: { company: VbCompanyPlan, next: CompanyChange, log: FastifyBaseLogger }): Promise<void> {
    const { platformId } = company
    const planned = { ...company, ...next }
    await companyPlanRepo().update({ id: company.id }, { ...next, problem: company.problem })
    const trialEndsAt = await trialEndOf(planned)
    const problem = planned.problem === 'payment' ? 'payment' : !isNil(trialEndsAt) ? 'trial' : await hasTooManyPeople({ platformId, log }) ? 'people' : null
    const isSameProblem = problem === company.problem
    await companyPlanRepo().update({ id: company.id }, {
        problem,
        ...(isNil(trialEndsAt) ? {} : { trialEndsAt }),
        graceEndsAt: isNil(problem) ? null : problem === 'trial' ? trialEndsAt : isSameProblem ? company.graceEndsAt : dayjs().add(PLAN_RULES.graceDays, 'day').toISOString(),
        told: isSameProblem ? company.told : null,
    })
    if (planned.planId !== company.planId || planned.source !== company.source) {
        log.info({ platform: { id: platformId }, plan: { id: planned.planId, source: planned.source } }, '[vbCompanyPlans] A company has another plan')
        await vbAiUsageService(log).startAgain({ platformId })
        await companyPlanRepo().query(READ_LEFT_OUT_SOURCES_SQL, [platformId])
        await companyPlanRepo().query(READ_LEFT_OUT_FILES_SQL, [platformId])
    }
    if (vbPlanRules.isLocked(company) && isNil(problem)) {
        await companyPlanRepo().query(READ_AGAIN_SQL, [platformId])
    }
    await vbPlanAlert(log).tell({ platformId })
}

async function trialEndOf(company: VbCompanyPlan): Promise<string | null> {
    const plan = await vbPlanRules.planOf({ platformId: company.platformId })
    return isOnTrial({ company, plan }) ? dayjs(company.trialEndsAt ?? dayjs().add(plan?.trialDays ?? 0, 'day')).toISOString() : null
}

function isOnTrial({ company, plan }: { company: VbCompanyPlan | null, plan: VbPlan | null }): boolean {
    return hasTrial(plan) && company?.source !== 'stripe'
}

function hasTrial(plan: VbPlan | null): boolean {
    return !isNil(plan) && plan.isStart && !isNil(plan.trialDays)
}

async function hasTooManyPeople({ platformId, log }: { platformId: string, log: FastifyBaseLogger }): Promise<boolean> {
    const plan = await vbPlanRules.planOf({ platformId })
    return !isNil(plan?.people) && await userService(log).countActiveByPlatformId({ platformId }) > plan.people
}

async function useOf({ platformId, log }: { platformId: string, log: FastifyBaseLogger }): Promise<CompanyPlanView['use']> {
    const [people, invited, ai, pages] = await Promise.all([
        userService(log).countActiveByPlatformId({ platformId }),
        userInvitationsService(log).countReservedSeats({ platformId }),
        vbAiUsageService(log).used({ platformId }),
        companyPlanRepo().query(PAGES_SQL, [platformId]),
    ])
    return { people, invited, aiUsd: ai.usedUsd, hasOwnAiKey: ai.hasOwnKey, pages: Counted.parse(pages)[0].count }
}

async function exclusively<T>({ platformId, fn, log }: { platformId: string, fn: () => Promise<T>, log: FastifyBaseLogger }): Promise<T> {
    return distributedLock(log).runExclusive({ key: `vb-company-plan:${platformId}`, timeoutInSeconds: LOCK_SECONDS, fn })
}

async function rowOf({ platformId }: CompanyParams): Promise<VbCompanyPlan> {
    await companyPlanRepo().createQueryBuilder().insert().values({ id: apId(), platformId, source: 'start' }).orIgnore().execute()
    return companyPlanRepo().findOneByOrFail({ platformId })
}

async function setupOrThrow(log: FastifyBaseLogger): Promise<VbBillingSetup> {
    const setup = await vbBillingSetup(log).current()
    if (isNil(setup)) {
        throw billingProblems.of('payment_page_unavailable')
    }
    return setup
}

function statusOf(company: VbCompanyPlan | null): PlanStatus {
    return { isOn: true, isReadOnly: vbPlanRules.isLocked(company), problem: company?.problem ?? null, graceEndsAt: dateOf(company?.graceEndsAt) }
}

function dateOf(value: Date | string | null | undefined): string | null {
    return isNil(value) ? null : dayjs(value).toISOString()
}

function fromStripe(seconds: number): string {
    return dayjs.unix(seconds).toISOString()
}

function notFound(planId: string): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'vb_plan', entityId: planId } })
}

const LOCK_SECONDS = 60
const COMPANY_LIST_LIMIT = 500
const LOST_REASONS = ['payment_failed', 'payment_disputed']
const NO_NEXT_PLAN = { nextPlanId: null, nextPlanAt: null }
const NO_PLAN_RULES: PlanStatus = { isOn: false, isReadOnly: false, problem: null, graceEndsAt: null }
const PAGES_SQL = 'SELECT COUNT(*) AS "count" FROM "vb_document" WHERE "platformId" = $1 AND "textHash" IS NOT NULL'
const READ_LEFT_OUT_SOURCES_SQL = 'UPDATE "vb_source" SET "nextSyncAt" = now() WHERE "platformId" = $1 AND "error" = \'plan_full\''
const READ_LEFT_OUT_FILES_SQL = 'UPDATE "vb_document" SET "status" = \'waiting\', "error" = NULL WHERE "platformId" = $1 AND "status" = \'failed\' AND "error" = \'plan_full\''
const READ_AGAIN_SQL = 'UPDATE "vb_source" SET "nextSyncAt" = now() WHERE "platformId" = $1 AND "nextSyncAt" IS NOT NULL'
const ON_PLAN_SQL = 'SELECT "platformId" FROM "vb_company_plan" WHERE "planId" = $1'
const ON_START_PLAN_SQL = `
    SELECT "platform"."id" AS "platformId" FROM "platform" LEFT JOIN "vb_company_plan" "company" ON "company"."platformId" = "platform"."id"
    WHERE "company"."planId" IS NULL
`
const COMPANIES_SQL = `
    SELECT "platform"."id" AS "platformId", "platform"."name", "company"."source", "company"."planId", "plan"."name" AS "planName", "company"."subscriptionStatus",
        "company"."priceCents", "company"."cancelAt", "company"."problem", "company"."graceEndsAt",
        (SELECT COUNT(*) FROM "user" WHERE "user"."platformId" = "platform"."id" AND "user"."status" = 'ACTIVE') AS "people"
    FROM "platform"
    LEFT JOIN "vb_company_plan" "company" ON "company"."platformId" = "platform"."id"
    LEFT JOIN "vb_plan" "plan" ON "plan"."id" = "company"."planId"
    WHERE "platform"."id" <> (SELECT "id" FROM "platform" ORDER BY "created" ASC LIMIT 1)
    ORDER BY COALESCE("company"."problem", 'trial') = 'trial', "company"."priceCents" DESC NULLS LAST, "platform"."name" ASC
    LIMIT $1
`
const Counted = z.tuple([z.object({ count: z.coerce.number() })])
const PlatformIds = z.array(z.object({ platformId: z.string() }))
const CompanyRow = z.object({
    platformId: z.string(),
    name: z.string(),
    people: z.coerce.number(),
    source: PlanSource.nullable(),
    planId: z.string().nullable(),
    planName: z.string().nullable(),
    subscriptionStatus: z.string().nullable(),
    priceCents: z.number().nullable(),
    cancelAt: z.date().nullable(),
    problem: PlanProblem.nullable(),
    graceEndsAt: z.date().nullable(),
})

type CompanyParams = {
    platformId: string
}

type ChooseParams = CompanyParams & {
    planId: string
    userId: string
}

type CompanyChange = Partial<Pick<VbCompanyPlan, 'source' | 'planId' | 'subscriptionId' | 'subscriptionStatus' | 'priceCents' | 'paidUntil' | 'cancelAt' | 'nextPlanId' | 'nextPlanAt' | 'problem' | 'checkedAt'>>
