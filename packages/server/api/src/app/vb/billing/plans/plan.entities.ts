import { BaseModelSchema, DateOrString } from '@activepieces/core-utils'
import { Platform } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { z } from 'zod'
import { ApIdSchema, BaseColumnSchemaPart } from '../../../database/database-common'
import { EncryptedObject } from '../../../helper/encryption'
import { PlanNotice, PlanProblem, PlanSource } from './plan-types'

export const VbBillingSetupEntity = new EntitySchema<VbBillingSetup>({
    name: 'vb_billing_setup',
    columns: {
        ...BaseColumnSchemaPart,
        provider: { type: String, nullable: false },
        accountId: { type: String, nullable: false },
        accountName: { type: String, nullable: false },
        isLive: { type: Boolean, nullable: false },
        canCharge: { type: Boolean, nullable: false },
        secrets: { type: 'jsonb', nullable: false },
        webhookId: { type: String, nullable: false },
        portalId: { type: String, nullable: true },
        lastEventAt: { type: 'timestamp with time zone', nullable: true },
    },
    indices: [
        { name: 'idx_vb_billing_setup_provider', columns: ['provider'], unique: true },
    ],
})

export const VbPlanEntity = new EntitySchema<VbPlan>({
    name: 'vb_plan',
    columns: {
        ...BaseColumnSchemaPart,
        name: { type: String, nullable: false },
        about: { type: String, nullable: false },
        priceCents: { type: Number, nullable: false },
        people: { type: Number, nullable: true },
        aiUsd: { type: 'double precision', nullable: false },
        pages: { type: Number, nullable: true },
        isStart: { type: Boolean, nullable: false },
        trialDays: { type: Number, nullable: true },
        isOffered: { type: Boolean, nullable: false },
        stripeProductId: { type: String, nullable: true },
        stripePriceId: { type: String, nullable: true },
    },
    indices: [
        { name: 'idx_vb_plan_is_start', columns: ['isStart'], unique: true, where: '"isStart"' },
        { name: 'idx_vb_plan_stripe_product_id', columns: ['stripeProductId'], unique: true },
    ],
})

export const VbCompanyPlanEntity = new EntitySchema<VbCompanyPlanSchema>({
    name: 'vb_company_plan',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: { ...ApIdSchema, nullable: false },
        source: { type: String, nullable: false, default: 'start' },
        planId: { ...ApIdSchema, nullable: true },
        customerId: { type: String, nullable: true },
        checkoutId: { type: String, nullable: true },
        subscriptionId: { type: String, nullable: true },
        subscriptionStatus: { type: String, nullable: true },
        priceCents: { type: Number, nullable: true },
        paidUntil: { type: 'timestamp with time zone', nullable: true },
        cancelAt: { type: 'timestamp with time zone', nullable: true },
        nextPlanId: { ...ApIdSchema, nullable: true },
        nextPlanAt: { type: 'timestamp with time zone', nullable: true },
        problem: { type: String, nullable: true },
        graceEndsAt: { type: 'timestamp with time zone', nullable: true },
        trialEndsAt: { type: 'timestamp with time zone', nullable: true },
        told: { type: String, nullable: true },
        checkedAt: { type: 'timestamp with time zone', nullable: true },
    },
    indices: [
        { name: 'idx_vb_company_plan_platform_id', columns: ['platformId'], unique: true },
        { name: 'idx_vb_company_plan_customer_id', columns: ['customerId'], unique: true },
        { name: 'idx_vb_company_plan_plan_id', columns: ['planId'] },
        { name: 'idx_vb_company_plan_next_plan_id', columns: ['nextPlanId'] },
    ],
    relations: {
        platform: {
            type: 'many-to-one',
            target: 'platform',
            onDelete: 'CASCADE',
            joinColumn: { name: 'platformId', foreignKeyConstraintName: 'fk_vb_company_plan_platform_id' },
        },
        plan: {
            type: 'many-to-one',
            target: 'vb_plan',
            onDelete: 'RESTRICT',
            joinColumn: { name: 'planId', foreignKeyConstraintName: 'fk_vb_company_plan_plan_id' },
        },
        nextPlan: {
            type: 'many-to-one',
            target: 'vb_plan',
            onDelete: 'RESTRICT',
            joinColumn: { name: 'nextPlanId', foreignKeyConstraintName: 'fk_vb_company_plan_next_plan_id' },
        },
    },
})

export const VbBillingSetup = z.object({
    ...BaseModelSchema,
    provider: z.literal('stripe'),
    accountId: z.string(),
    accountName: z.string(),
    isLive: z.boolean(),
    canCharge: z.boolean(),
    secrets: EncryptedObject,
    webhookId: z.string(),
    portalId: z.string().nullable(),
    lastEventAt: z.nullable(DateOrString),
})
export type VbBillingSetup = z.infer<typeof VbBillingSetup>

export const VbPlan = z.object({
    ...BaseModelSchema,
    name: z.string(),
    about: z.string(),
    priceCents: z.number(),
    people: z.number().nullable(),
    aiUsd: z.number(),
    pages: z.number().nullable(),
    isStart: z.boolean(),
    trialDays: z.number().nullable(),
    isOffered: z.boolean(),
    stripeProductId: z.string().nullable(),
    stripePriceId: z.string().nullable(),
})
export type VbPlan = z.infer<typeof VbPlan>

export const VbCompanyPlan = z.object({
    ...BaseModelSchema,
    platformId: z.string(),
    source: PlanSource,
    planId: z.string().nullable(),
    customerId: z.string().nullable(),
    checkoutId: z.string().nullable(),
    subscriptionId: z.string().nullable(),
    subscriptionStatus: z.string().nullable(),
    priceCents: z.number().nullable(),
    paidUntil: z.nullable(DateOrString),
    cancelAt: z.nullable(DateOrString),
    nextPlanId: z.string().nullable(),
    nextPlanAt: z.nullable(DateOrString),
    problem: PlanProblem.nullable(),
    graceEndsAt: z.nullable(DateOrString),
    trialEndsAt: z.nullable(DateOrString),
    told: PlanNotice.nullable(),
    checkedAt: z.nullable(DateOrString),
})
export type VbCompanyPlan = z.infer<typeof VbCompanyPlan>

type VbCompanyPlanSchema = VbCompanyPlan & {
    platform: Platform
    plan: VbPlan | null
    nextPlan: VbPlan | null
}
