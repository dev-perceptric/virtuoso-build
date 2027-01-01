import { ActivepiecesError, apId, ErrorCode, isNil } from '@activepieces/core-utils'
import { FastifyBaseLogger } from 'fastify'
import { EntityManager, Not } from 'typeorm'
import { z } from 'zod'
import { repoFactory } from '../../../core/db/repo-factory'
import { transaction } from '../../../core/db/transaction'
import { distributedLock } from '../../../database/redis-connections'
import { domainHelper } from '../../../helper/domain-helper'
import { billingProblems } from './billing-problems'
import { vbBillingSetup } from './billing-setup.service'
import { OwnPlanView, PLAN_RULES, PlanChange, PlanView } from './plan-types'
import { VbBillingSetup, VbBillingSetupEntity, VbCompanyPlanEntity, VbPlan, VbPlanEntity } from './plan.entities'

const planRepo = repoFactory(VbPlanEntity)
const setupRepo = repoFactory(VbBillingSetupEntity)
const companyPlanRepo = repoFactory(VbCompanyPlanEntity)

export const vbPlanCatalog = (log: FastifyBaseLogger) => ({
    async list(): Promise<OwnPlanView[]> {
        const [plans, counts] = await Promise.all([planRepo().find(), companyPlanRepo().query(COMPANIES_SQL)])
        const companies = new Map(PlanCounts.parse(counts).map((row) => [row.planId, row.companies]))
        return plans.sort(byPrice).map((plan) => ({
            ...planViews.of(plan),
            isOffered: plan.isOffered,
            isReady: plan.priceCents === 0 || !isNil(plan.stripePriceId),
            companies: companies.get(plan.isStart ? null : plan.id) ?? 0,
        }))
    },
    async offers(): Promise<VbPlan[]> {
        const plans = await planRepo().findBy([{ isStart: true }, { isOffered: true }])
        return plans.sort(byPrice)
    },
    async create({ change }: { change: PlanChange }): Promise<void> {
        await exclusively({ log, fn: () => save({ id: apId(), known: null, change, log }) })
    },
    async update({ id, change }: { id: string, change: PlanChange }): Promise<{ hasMoreAi: boolean }> {
        return exclusively({
            log,
            fn: async () => {
                const known = await planOrThrow({ id })
                await save({ id, known, change, log })
                return { hasMoreAi: change.aiUsd > known.aiUsd }
            },
        })
    },
    async remove({ id }: { id: string }): Promise<void> {
        await exclusively({
            log,
            fn: async () => {
                const plan = await planOrThrow({ id })
                if (await companyPlanRepo().existsBy([{ planId: id }, { nextPlanId: id }])) {
                    throw billingProblems.of('plan_in_use')
                }
                const setup = await vbBillingSetup(log).current()
                if (!isNil(setup) && !isNil(plan.stripeProductId)) {
                    await savePortal({ setup, offers: await planRepo().findBy({ isOffered: true, id: Not(id) }), log })
                    await (await vbBillingSetup(log).clientFor(setup)).retireProduct({ id: plan.stripeProductId })
                }
                await planRepo().delete({ id })
            },
        })
    },
    async saveAllToStripe(): Promise<void> {
        await exclusively({
            log,
            fn: async () => {
                const setup = await vbBillingSetup(log).current()
                if (isNil(setup)) {
                    return
                }
                for (const plan of await planRepo().find({ order: { created: 'ASC' } })) {
                    await planRepo().update({ id: plan.id }, await stripeIdsFor({ setup, plan, known: plan, log }))
                }
                await savePortal({ setup, offers: await planRepo().findBy({ isOffered: true }), log })
            },
        })
    },
})

export const planViews = {
    of({ id, name, about, priceCents, people, aiUsd, pages, isStart, trialDays }: VbPlan): PlanView {
        return { id, name, about, priceCents, people, aiUsd, pages, isStart, trialDays }
    },
}

async function exclusively<T>({ fn, log }: { fn: () => Promise<T>, log: FastifyBaseLogger }): Promise<T> {
    return distributedLock(log).runExclusive({ key: 'vb-plan-catalog', timeoutInSeconds: LOCK_SECONDS, fn: () => billingProblems.explain({ fn, isOperator: true, log }) })
}

async function save({ id, known, change, log }: SaveParams): Promise<void> {
    if (change.isStart && change.priceCents > 0) {
        throw billingProblems.of('start_plan_is_free')
    }
    if (change.priceCents > 0 && change.priceCents < SMALLEST_PRICE_CENTS) {
        throw billingProblems.of('price_too_small')
    }
    const plan = { ...change, isOffered: change.isOffered && change.priceCents > 0, trialDays: change.isStart ? change.trialDays : null, id }
    const others = await planRepo().findBy({ id: Not(id), isOffered: true })
    if (plan.isOffered && others.length >= PLAN_RULES.mostOffers) {
        throw billingProblems.of('too_many_plans')
    }
    const setup = await vbBillingSetup(log).current()
    const stripeIds = isNil(setup) ? { stripeProductId: null, stripePriceId: null } : await stripeIdsFor({ setup, plan, known, log })
    if (!isNil(setup)) {
        await savePortal({ setup, offers: [...others, ...(plan.isOffered ? [{ ...plan, ...stripeIds }] : [])], log })
    }
    await transaction(async (manager) => {
        if (plan.isStart) {
            await planRepo(manager).update({ isStart: true, id: Not(id) }, { isStart: false, trialDays: null })
        }
        await write({ manager, isNew: isNil(known), row: { ...plan, ...stripeIds } })
    })
}

async function write({ manager, isNew, row }: { manager: EntityManager, isNew: boolean, row: Omit<VbPlan, 'created' | 'updated'> }): Promise<void> {
    if (isNew) {
        await planRepo(manager).insert(row)
        return
    }
    await planRepo(manager).update({ id: row.id }, row)
}

async function stripeIdsFor({ setup, plan, known, log }: StripeIdsParams): Promise<Pick<VbPlan, 'stripeProductId' | 'stripePriceId'>> {
    if (plan.priceCents === 0) {
        return { stripeProductId: known?.stripeProductId ?? null, stripePriceId: null }
    }
    const stripe = await vbBillingSetup(log).clientFor(setup)
    const productId = await stripe.saveProduct({ id: known?.stripeProductId ?? null, name: plan.name, about: plan.about, planId: plan.id })
    const hasPrice = !isNil(known?.stripePriceId) && known.priceCents === plan.priceCents
    const priceId = hasPrice ? known.stripePriceId : await stripe.createPrice({ productId, priceCents: plan.priceCents })
    return { stripeProductId: productId, stripePriceId: priceId }
}

async function savePortal({ setup, offers, log }: { setup: VbBillingSetup, offers: Pick<VbPlan, 'stripeProductId' | 'stripePriceId'>[], log: FastifyBaseLogger }): Promise<void> {
    const stripe = await vbBillingSetup(log).clientFor(setup)
    const portalId = await stripe.savePortal({
        id: setup.portalId,
        offers: offers.flatMap(({ stripeProductId, stripePriceId }) => isNil(stripeProductId) || isNil(stripePriceId) ? [] : [{ productId: stripeProductId, priceId: stripePriceId }]),
        returnUrl: await domainHelper.getPublicUrl({ path: 'platform/plan' }),
    })
    if (portalId !== setup.portalId) {
        await setupRepo().update({ id: setup.id }, { portalId })
    }
}

async function planOrThrow({ id }: { id: string }): Promise<VbPlan> {
    const plan = await planRepo().findOneBy({ id })
    if (isNil(plan)) {
        throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'vb_plan', entityId: id } })
    }
    return plan
}

function byPrice(a: VbPlan, b: VbPlan): number {
    return a.priceCents - b.priceCents || Number(b.isStart) - Number(a.isStart)
}

const LOCK_SECONDS = 60
const SMALLEST_PRICE_CENTS = 50
const COMPANIES_SQL = `
    SELECT "company"."planId", COUNT(*) AS "companies"
    FROM "platform" LEFT JOIN "vb_company_plan" "company" ON "company"."platformId" = "platform"."id"
    WHERE "platform"."id" <> (SELECT "id" FROM "platform" ORDER BY "created" ASC LIMIT 1)
    GROUP BY "company"."planId"
`
const PlanCounts = z.array(z.object({ planId: z.string().nullable(), companies: z.coerce.number() }))

type StripeIdsParams = {
    setup: VbBillingSetup
    plan: Pick<VbPlan, 'id' | 'name' | 'about' | 'priceCents'>
    known: VbPlan | null
    log: FastifyBaseLogger
}

type SaveParams = {
    id: string
    known: VbPlan | null
    change: PlanChange
    log: FastifyBaseLogger
}
