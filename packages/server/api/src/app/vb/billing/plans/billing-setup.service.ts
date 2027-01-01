import { apId, isNil, tryCatch } from '@activepieces/core-utils'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { EntityManager } from 'typeorm'
import { z } from 'zod'
import { repoFactory } from '../../../core/db/repo-factory'
import { transaction } from '../../../core/db/transaction'
import { distributedLock } from '../../../database/redis-connections'
import { domainHelper } from '../../../helper/domain-helper'
import { encryptUtils } from '../../../helper/encryption'
import { AppSystemProp } from '../../../helper/system/system-props'
import { vbSwitches } from '../../switches'
import { billingProblems } from './billing-problems'
import { BillingSetupView } from './plan-types'
import { VbBillingSetup, VbBillingSetupEntity, VbCompanyPlanEntity, VbPlanEntity } from './plan.entities'
import { StripeAccount, stripeClient } from './stripe-client'
import { stripeStatuses } from './stripe-statuses'

const setupRepo = repoFactory(VbBillingSetupEntity)
const planRepo = repoFactory(VbPlanEntity)
const companyPlanRepo = repoFactory(VbCompanyPlanEntity)

export const vbBillingSetup = (log: FastifyBaseLogger) => ({
    async current(): Promise<VbBillingSetup | null> {
        return setupRepo().findOneBy({ provider: 'stripe' })
    },
    async secretsOf(setup: VbBillingSetup): Promise<BillingSecrets> {
        return BillingSecrets.parse(await encryptUtils.decryptObject(setup.secrets))
    },
    async clientFor(setup: VbBillingSetup): Promise<ReturnType<typeof stripeClient>> {
        return stripeClient({ secretKey: (await this.secretsOf(setup)).secretKey })
    },
    async connect({ secretKey }: { secretKey: string }): Promise<void> {
        await distributedLock(log).runExclusive({
            key: 'vb-billing-setup',
            timeoutInSeconds: LOCK_SECONDS,
            fn: () => billingProblems.explain({ fn: () => connectNow({ secretKey, log }), isOperator: true, log }),
        })
    },
    async disconnect(): Promise<void> {
        const setup = await this.current()
        if (isNil(setup)) {
            return
        }
        await assertNobodyPays(setup)
        const stripe = await this.clientFor(setup)
        const { error } = await tryCatch(() => stripe.deleteWebhook({ id: setup.webhookId }))
        if (!isNil(error)) {
            log.warn({ error }, '[vbBillingSetup#disconnect] Stripe kept its message address')
        }
        await transaction(async (manager) => {
            await forgetStripe(manager)
            await setupRepo(manager).delete({ id: setup.id })
        })
        log.info('[vbBillingSetup#disconnect] Stripe is disconnected')
    },
    async view(): Promise<BillingSetupView> {
        const setup = await this.current()
        return {
            isOn: vbSwitches.isOn(AppSystemProp.VB_PAID_PLANS),
            stripe: isNil(setup) ? null : {
                accountName: setup.accountName,
                isLive: setup.isLive,
                canCharge: setup.canCharge,
                lastEventAt: isNil(setup.lastEventAt) ? null : dayjs(setup.lastEventAt).toISOString(),
            },
        }
    },
    async heardFrom({ id }: { id: string }): Promise<void> {
        await setupRepo().createQueryBuilder().update()
            .set({ lastEventAt: dayjs().toISOString() })
            .where('"id" = :id AND ("lastEventAt" IS NULL OR "lastEventAt" < now() - interval \'1 minute\')', { id })
            .execute()
    },
})

async function connectNow({ secretKey, log }: { secretKey: string, log: FastifyBaseLogger }): Promise<void> {
    const isLive = secretKey.includes('_live_')
    const stripe = stripeClient({ secretKey })
    const account = await stripe.account()
    const known = await vbBillingSetup(log).current()
    const isSameAccount = known?.accountId === account.id && known.isLive === isLive
    if (!isNil(known) && !isSameAccount) {
        await assertNobodyPays(known)
    }
    const webhook = await stripe.createWebhook({ url: await domainHelper.getPublicApiUrl({ path: 'v1/vb/plan/stripe/events' }) })
    const secrets: BillingSecrets = { secretKey, webhookSecret: webhook.secret }
    const row = {
        accountId: account.id,
        accountName: nameOf(account),
        isLive,
        canCharge: account.charges_enabled ?? true,
        secrets: await encryptUtils.encryptObject(secrets),
        webhookId: webhook.id,
        lastEventAt: null,
    }
    await transaction(async (manager) => {
        if (!isNil(known) && isSameAccount) {
            await setupRepo(manager).update({ id: known.id }, row)
            return
        }
        await forgetStripe(manager)
        await setupRepo(manager).delete({ provider: 'stripe' })
        await setupRepo(manager).insert({ id: apId(), provider: 'stripe', ...row, portalId: null })
    })
    log.info({ stripe: { isLive } }, '[vbBillingSetup#connect] Stripe is connected')
}

async function assertNobodyPays(setup: VbBillingSetup): Promise<void> {
    if (setup.isLive && await companyPlanRepo().existsBy({ subscriptionStatus: stripeStatuses.anyRunning() })) {
        throw billingProblems.of('companies_still_pay')
    }
}

async function forgetStripe(manager: EntityManager): Promise<void> {
    await planRepo(manager).createQueryBuilder().update().set({ stripeProductId: null, stripePriceId: null }).execute()
    await companyPlanRepo(manager).createQueryBuilder().update().set({ source: 'start', planId: null, problem: null, graceEndsAt: null, trialEndsAt: null, told: null }).where('"source" = \'stripe\'').execute()
    await companyPlanRepo(manager).createQueryBuilder().update().set({
        customerId: null, checkoutId: null, subscriptionId: null, subscriptionStatus: null, priceCents: null,
        paidUntil: null, cancelAt: null, nextPlanId: null, nextPlanAt: null, checkedAt: null,
    }).execute()
}

function nameOf(account: StripeAccount): string {
    const names = [account.settings?.dashboard?.display_name, account.business_profile?.name, account.email]
    return names.find((name) => !isNil(name) && name.length > 0) ?? account.id
}

const LOCK_SECONDS = 60
const BillingSecrets = z.object({
    secretKey: z.string(),
    webhookSecret: z.string(),
})
export type BillingSecrets = z.infer<typeof BillingSecrets>
