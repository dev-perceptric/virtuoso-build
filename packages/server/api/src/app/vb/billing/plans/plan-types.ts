import { z } from 'zod'

export const PlanProblem = z.enum(['payment', 'people', 'trial'])
export type PlanProblem = z.infer<typeof PlanProblem>

export const PlanSource = z.enum(['start', 'stripe', 'given'])
export type PlanSource = z.infer<typeof PlanSource>

export const PlanNotice = z.enum(['payment', 'people', 'read_only', 'trial_ending', 'trial_over'])
export type PlanNotice = z.infer<typeof PlanNotice>

export const PlanChange = z.object({
    name: z.string().trim().min(1).max(40),
    about: z.string().trim().max(120),
    priceCents: z.number().int().min(0).max(99_999_999),
    people: z.number().int().min(1).max(100_000).nullable(),
    aiUsd: z.number().min(0).max(100_000),
    pages: z.number().int().min(0).max(10_000_000).nullable(),
    isStart: z.boolean(),
    trialDays: z.number().int().min(1).max(365).nullable(),
    isOffered: z.boolean(),
})
export type PlanChange = z.infer<typeof PlanChange>

export const PlanView = z.object({
    id: z.string(),
    name: z.string(),
    about: z.string(),
    priceCents: z.number(),
    people: z.number().nullable(),
    aiUsd: z.number(),
    pages: z.number().nullable(),
    isStart: z.boolean(),
    trialDays: z.number().nullable(),
})
export type PlanView = z.infer<typeof PlanView>

export const OwnPlanView = PlanView.extend({
    isOffered: z.boolean(),
    isReady: z.boolean(),
    companies: z.number(),
})
export type OwnPlanView = z.infer<typeof OwnPlanView>

export const PlanUse = z.object({
    people: z.number(),
    invited: z.number(),
    aiUsd: z.number(),
    hasOwnAiKey: z.boolean(),
    pages: z.number(),
})
export type PlanUse = z.infer<typeof PlanUse>

export const PlanStatus = z.object({
    isOn: z.boolean(),
    isReadOnly: z.boolean(),
    problem: PlanProblem.nullable(),
    graceEndsAt: z.string().nullable(),
})
export type PlanStatus = z.infer<typeof PlanStatus>

export const CompanyPlanView = PlanStatus.extend({
    canPay: z.boolean(),
    isTest: z.boolean(),
    source: PlanSource,
    plan: PlanView.nullable(),
    hasSubscription: z.boolean(),
    hasInvoices: z.boolean(),
    priceCents: z.number().nullable(),
    paidUntil: z.string().nullable(),
    cancelAt: z.string().nullable(),
    next: z.object({ name: z.string(), at: z.string() }).nullable(),
    use: PlanUse,
    offers: z.array(PlanView),
})
export type CompanyPlanView = z.infer<typeof CompanyPlanView>

export const CompanyWithPlan = z.object({
    platformId: z.string(),
    name: z.string(),
    people: z.number(),
    source: PlanSource,
    planId: z.string().nullable(),
    planName: z.string().nullable(),
    hasSubscription: z.boolean(),
    priceCents: z.number().nullable(),
    cancelAt: z.string().nullable(),
    problem: PlanProblem.nullable(),
    graceEndsAt: z.string().nullable(),
    isReadOnly: z.boolean(),
})
export type CompanyWithPlan = z.infer<typeof CompanyWithPlan>

export const BillingSetupView = z.object({
    isOn: z.boolean(),
    stripe: z.object({
        accountName: z.string(),
        isLive: z.boolean(),
        canCharge: z.boolean(),
        lastEventAt: z.string().nullable(),
    }).nullable(),
})
export type BillingSetupView = z.infer<typeof BillingSetupView>

export const PLAN_RULES = {
    graceDays: 14,
    trialReminderDays: 3,
    mostOffers: 10,
}
