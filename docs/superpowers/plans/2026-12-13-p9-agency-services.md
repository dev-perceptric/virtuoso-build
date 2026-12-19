# Phase 9 — Agency and Business Services Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agencies can buy the `agency` plan, run up to 50 client workspaces under their own brand and domain, bill their clients, and hand sites over. Any paid user can buy a human design polish. Anyone can start a company through our formation partner. US users on paid plans can open a business account with virtual cards.

**Architecture:** Pure rules (who can open which workspace, wholesale counts, handover outcomes, white label lookup, finish due dates) live in a new package `@vb/agency`, which depends only on `@vb/shared`, `@vb/db`, `@vb/billing` and `@vb/secrets`. `apps/web` owns every page, route and webhook branch. `apps/worker` runs `agency.billingSync` and `finish.sla`, and the Phase 3 `domains.poll` job also polls agency editor domains (Cloudflare for SaaS custom hostnames that send traffic to our OVH server). All Stripe calls go through the `StripeLike` slice from Phase 2, extended here, so tests never touch real Stripe. Cloudflare calls go through a small `AgencyDomains` client with a fake for tests.

**Tech Stack:** TypeScript strict, Drizzle + PGlite, `stripe` Node SDK (Billing, Checkout, Connect, Treasury, Issuing), pg-boss, ioredis (`memory://` in tests), Next.js 16 App Router + middleware, Better Auth, shadcn/ui, Vitest, Playwright (`--trace off`).

**Spec:** `docs/superpowers/specs/2026-12-13-virtuosobuild-design.md` (sections 3.1, 7.2, 8.1, 8.3, 8.10, 14, 20, 21.1, 24, 25.1, 25.2, 25.4, 25.5, 25.6, 25.10, 25.11)

**Assumes done:** Phases 0–8. In particular: `PLANS`, `assertCan`, `cheapestPlanWhere`, `LOOKUP_KEYS`, `syncStripeCatalog`, `createCheckoutUrl`, `handleStripeEvent`, `downgradeToFree` and `makeFakeStripe` (P2); `getBoss()`, `runDomainsPoll`, `createCf` (P3); the CDN bucket `vb-cdn` (P4); `getProjectForUser` (P1); `agency` in `PlanId` with the section 25.2 values, the new `PlanLimits` fields, `FeatureFlag`, `LimitCode` `'feature_locked'`, the 4th `LimitError` argument and `PlanCheck` `{ kind: 'feature'; feature: FeatureFlag }` (P6); `@vb/secrets` (P6); the Express onboarding page `/settings/payments`, the `connect_accounts` table and the connect webhook route `apps/web/src/app/api/stripe/connect-webhook/route.ts` (P8). Where this plan names an earlier file, use the path that phase created if it differs. Function and table names are fixed by the spec.

## Global Constraints

- TypeScript `strict: true`. Every package exports from `src/index.ts` only. IDs from `newId()`. Money in integer cents.
- `agency` plan: $199 monthly (`19900`), $166 per month yearly (`199200` per year), 6,000 monthly credits, `whiteLabel: true`, `clientWorkspaces: 50`. No other plan has `whiteLabel` or client workspaces.
- Wholesale price = 50% of the list monthly price: `starter` 750, `pro` 1950, `business` 4450 cents per client workspace per month. Wholesale is always billed monthly, on its own subscription, even when the agency pays yearly.
- Stripe lookup keys added: `agency_month`, `agency_year`, `wholesale_starter_month`, `wholesale_pro_month`, `wholesale_business_month`, `finish_polish`, `finish_full`.
- Human finish: `polish` $149 (`14900`), due in 2 business days; `full` $499 (`49900`), due in 5 business days. Business days skip Saturday and Sunday (UTC). Needs `humanFinish` (Starter and up).
- Handover invites expire after 7 days. Only the user whose email matches `client_email` can accept.
- Agency members (owner or editor of the agency workspace, not disabled) can open every client workspace of that agency with the `editor` role. This access is computed. It is never stored as `workspace_members` rows.
- A designer can open a project only while they hold a `finish_orders` row for it with status `assigned`, `in_progress` or `review`. This access is computed too.
- The client billing subscription lives on the agency's connected account with no `application_fee_percent`. We never suspend a client workspace because the client stopped paying the agency.
- Formation partner: `doola`. The partner postback must carry header `x-partner-secret` equal to `FORMATION_PARTNER_SECRET` (timing-safe compare).
- Money: only when `MONEY_ENABLED === 'true'`, the plan has `money`, the workspace has a `connect_accounts` row with `charges_enabled` and `country = 'US'`. Virtual cards only. Spending limit 100 to 1,000,000 cents per month.
- Agency domains use the P3 Cloudflare client with `AGENCY_ORIGIN_HOST` as the custom origin and show `AGENCY_DOMAIN_TARGET` as the CNAME target. Stripe Connect calls pass `{ stripeAccount }` as the request option.
- No test calls Stripe, Cloudflare, Resend or the formation partner for real. All DB tests use `createTestDb()`.
- Owner-only actions (agency settings, client billing, handover, Money, finish checkout) throw `ForbiddenError` for editors.

## Review Focus

1. **Wholesale subscription events must not change the agency's plan.** Stripe sends `customer.subscription.updated` for the wholesale subscription on the same customer. Expected: the plan stays `agency`. Test: `wholesale subscription event leaves plan alone` in Task 5.
2. **Wholesale quantities are counted, never added up.** Two client workspaces created at the same moment, or one job retried, must still bill the right count. Expected: `agency.billingSync` sets each item's quantity from a fresh `count(*)`. Test: `billingSync is idempotent and removes empty items` in Task 7.
3. **Access ends at the right moment.** After a `transfer` handover, agency members lose the client workspace on the next request even with an old `vb_ws` cookie. After an order is `done` or `refunded`, the designer loses the project. Tests: `transfer removes agency access` in Task 12 and `designer access ends when order is done` in Task 14.
4. **Forged or replayed partner postbacks.** Expected: wrong or missing secret gives 401 and changes nothing; the same valid postback twice leaves one `completed` row. Test: `postback rejects bad secret and is idempotent` in Task 16.
5. **Money on a non-US or not-ready account.** Expected: 402 `feature_locked` (plan) or 409 `conflict` (account not ready, not US, or flag off), and no Stripe call. Test: `openMoneyAccount refuses non-US accounts` in Task 17.
6. **White label host spoofing.** A request to an agency domain that is still `pending` must show normal VirtuosoBuild branding, and Better Auth must trust only `active` agency domains. Test: `resolveWhiteLabel ignores pending domains` in Task 9.

---

## File Map

| Path | Responsibility |
|---|---|
| `packages/billing/src/gating.ts` | (modify) `clientWorkspaceCount` check |
| `packages/billing/src/stripe/lookup-keys.ts` | (modify) agency, wholesale and finish keys |
| `packages/billing/src/stripe/sync.ts` | (modify) create the new products and prices |
| `packages/billing/src/stripe/webhook.ts` | (modify) multi-item subscriptions, agency rows, finish payments |
| `packages/billing/test/fake-stripe.ts` | (modify) subscription items, refunds, treasury, issuing |
| `packages/db/src/schema/agency.ts` | `agencies`, `client_billing`, `handovers`, `finish_orders`, `formation_referrals`, `money_accounts`, `money_cards` |
| `packages/db/src/schema/workspaces.ts` | (modify) `agency_id`, `wholesale_plan` |
| `packages/db/src/schema/auth.ts` | (modify) role adds `designer` |
| `packages/db/src/testing.ts` | (modify) `seedAgency`, `seedClientWorkspace`, `seedDesigner`, `seedFinishOrder` |
| `packages/agency/src/access.ts` | `resolveWorkspaceRole`, `listAccessibleWorkspaces`, `canAccessProject` |
| `packages/agency/src/wholesale.ts` | `WHOLESALE_PRICE_CENTS`, `wholesaleCounts`, `planWholesaleItems` |
| `packages/agency/src/handover.ts` | `createHandoverToken`, `applyHandover` |
| `packages/agency/src/white-label.ts` | `resolveWhiteLabel`, `WhiteLabel` |
| `packages/agency/src/finish.ts` | `FINISH_PACKAGES`, `addBusinessDays`, `finishDueAt` |
| `packages/agency/src/agency-domains.ts` | `AgencyDomains` client and `makeFakeAgencyDomains` |
| `packages/agency/src/index.ts` | public exports |
| `packages/email/src/mailer.ts` | (modify) optional `fromName` |
| `packages/email/src/templates.ts` | (modify) agency, handover, finish, formation templates |
| `packages/auth/src/auth.ts` | (modify) optional `trustedOrigins` callback |
| `apps/web/src/server/workspace.ts` | (modify) `requireWorkspace` reads `vb_ws` cookie |
| `apps/web/src/server/projects.ts` | (modify) `getProjectForUser` uses `canAccessProject` |
| `apps/web/src/middleware.ts` | (modify) pass the request host as `x-vb-host` |
| `apps/web/src/server/agency/*.ts` | agency, clients, white label, client billing, handover server logic |
| `apps/web/src/server/finish.ts` | finish checkout, claim, deliver, refund |
| `apps/web/src/server/formation.ts` | referral start, click, postback |
| `apps/web/src/server/money.ts` | open account, balance, transactions, cards |
| `apps/web/src/app/(app)/agency/**` | clients, settings, billing pages |
| `apps/web/src/app/(app)/studio/**` | designer queue |
| `apps/web/src/app/(app)/business/**` | formation wizard, Money pages |
| `apps/web/src/app/(admin)/admin/finish/page.tsx` | admin finish orders + refund |
| `apps/web/src/app/api/agency/**`, `api/handover/**`, `api/finish/**`, `api/formation/**`, `api/partners/formation/route.ts`, `api/money/**` | route handlers |
| `apps/web/src/components/workspace-switcher.tsx` | switch between own and client workspaces |
| `apps/agent/src/routes/runs.ts` | (modify) access through `canAccessProject` |
| `apps/worker/src/jobs/agency-billing-sync.ts` | `runAgencyBillingSync` |
| `apps/worker/src/jobs/finish-sla.ts` | `runFinishSla` |
| `apps/worker/src/jobs/domains-poll.ts` | (modify) poll agency domains in Cloudflare |
| `apps/worker/src/jobs/credits-grant.ts` | (modify) grant monthly credits to wholesale client workspaces |
| `e2e/agency.spec.ts` | agency end to end |

---

### Task 1: Gating for agency features

**Files:**
- Modify: `packages/billing/src/gating.ts`, `packages/billing/src/index.ts`
- Test: `packages/billing/src/gating.agency.test.ts`

**Interfaces:**
- Consumes: `PLANS`, `PLAN_ORDER`, `cheapestPlanWhere` (P2); `PlanCheck` `{ kind: 'feature'; feature }` (P6); `LimitError`, `FeatureFlag` from `@vb/shared`.
- Produces: `PlanCheck` adds `{ kind: 'clientWorkspaceCount'; current: number }` → `LimitError('client_workspace_limit', requiredPlan, …)` when `current >= clientWorkspaces`.

This task also proves that Phase 6 put the agency values in `PLANS`. If any assertion about `PLANS.agency` fails, fix `plans.ts` to match spec 25.2 before going on.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest';
import { LimitError } from '@vb/shared';
import { PLANS, assertCan } from './index';

const err = (fn: () => void) => { try { fn(); } catch (e) { return e as LimitError; } throw new Error('did not throw'); };

describe('agency plan values', () => {
  it('matches spec 25.2', () => {
    expect(PLANS.agency).toMatchObject({
      priceMonthCents: 19900, priceYearPerMonthCents: 16600, monthlyCredits: 6000,
      maxPublishedSites: 150, maxEditors: 25, bandwidthGb: 1000, whiteLabel: true, clientWorkspaces: 50,
      humanFinish: true, money: true, platformFeeBps: 50, badge: false, sitesSleep: false, restrictedCsp: false,
    });
    for (const p of ['free', 'starter', 'pro', 'business'] as const) {
      expect(PLANS[p].whiteLabel).toBe(false);
      expect(PLANS[p].clientWorkspaces).toBe(0);
    }
  });
});

describe('agency gating', () => {
  it('locks white label below agency', () => {
    const e = err(() => assertCan('business', { kind: 'feature', feature: 'whiteLabel' }));
    expect(e.code).toBe('feature_locked');
    expect(e.requiredPlan).toBe('agency');
    expect(e.feature).toBe('whiteLabel');
    assertCan('agency', { kind: 'feature', feature: 'whiteLabel' });
  });
  it('locks human finish and money on free only', () => {
    expect(err(() => assertCan('free', { kind: 'feature', feature: 'humanFinish' })).requiredPlan).toBe('starter');
    expect(err(() => assertCan('free', { kind: 'feature', feature: 'money' })).requiredPlan).toBe('starter');
    assertCan('starter', { kind: 'feature', feature: 'humanFinish' });
    assertCan('starter', { kind: 'feature', feature: 'money' });
  });
  it('limits client workspaces to 50', () => {
    assertCan('agency', { kind: 'clientWorkspaceCount', current: 49 });
    const e = err(() => assertCan('agency', { kind: 'clientWorkspaceCount', current: 50 }));
    expect(e.code).toBe('client_workspace_limit');
    expect(e.requiredPlan).toBeNull();
    expect(err(() => assertCan('pro', { kind: 'clientWorkspaceCount', current: 0 })).requiredPlan).toBe('agency');
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @vb/billing exec vitest run src/gating.agency.test.ts`
Expected: FAIL — `clientWorkspaceCount` is not a known check (type error and thrown `Unknown check`).

- [ ] **Step 3: Implement.** Add the branch to `assertCan`:

```ts
case 'clientWorkspaceCount': {
  const ok = (p: PlanLimits) => check.current < p.clientWorkspaces;
  if (ok(limits)) return;
  throw new LimitError('client_workspace_limit', cheapestPlanWhere(ok),
    limits.clientWorkspaces === 0
      ? 'Client workspaces need the Agency plan.'
      : `You can have up to ${limits.clientWorkspaces} client workspaces.`);
}
```

`cheapestPlanWhere(pred)` is the P2 helper. It walks `PLAN_ORDER` (`free`, `starter`, `pro`, `business`, `agency`) and returns the first plan that passes, or `null`. Spec 24 (Phase 9) records this check.

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @vb/billing exec vitest run src/gating.agency.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/billing/src/gating.ts packages/billing/src/gating.agency.test.ts packages/billing/src/index.ts
git commit -m "billing: gate client workspaces and agency features"
```

---

### Task 2: Stripe catalog for agency, wholesale and human finish

**Files:**
- Modify: `packages/billing/src/stripe/lookup-keys.ts`, `packages/billing/src/stripe/sync.ts`, `packages/billing/test/fake-stripe.ts`
- Test: `packages/billing/src/stripe/lookup-keys.agency.test.ts`, `packages/billing/src/stripe/sync.agency.test.ts`

**Interfaces:**
- Produces:

```ts
export const LOOKUP_KEYS = [
  'starter_month', 'starter_year', 'pro_month', 'pro_year', 'business_month', 'business_year',
  'agency_month', 'agency_year', 'topup_100',
  'wholesale_starter_month', 'wholesale_pro_month', 'wholesale_business_month',
  'finish_polish', 'finish_full',
] as const;
export type WholesalePlan = 'starter' | 'pro' | 'business';
export type FinishPackage = 'polish' | 'full';
export function wholesaleLookupKey(plan: WholesalePlan): LookupKey;
export function parseLookupKey(key: string):
  | { kind: 'plan'; plan: Exclude<PlanId, 'free'>; interval: 'month' | 'year' }
  | { kind: 'topup'; credits: 100 }
  | { kind: 'wholesale'; plan: WholesalePlan }
  | { kind: 'finish'; package: FinishPackage }
  | null;
export const FINISH_PRICES_CENTS: Record<FinishPackage, number>; // { polish: 14900, full: 49900 }
```

`syncStripeCatalog` adds: product `VirtuosoBuild Agency` (`metadata.vb_plan = 'agency'`, two prices from `PLANS.agency`); product `Client workspace` (`metadata.vb_kind = 'wholesale'`, three monthly prices at `WHOLESALE_PRICE_CENTS`, which this task defines in `@vb/billing` as `{ starter: 750, pro: 1950, business: 4450 }` and computes as `PLANS[p].priceMonthCents / 2` with a test); product `Human finish` (`metadata.vb_kind = 'finish'`, two one-time prices). `@vb/agency` re-exports `WHOLESALE_PRICE_CENTS` from `@vb/billing` so there is one source.

- [ ] **Step 1: Write the failing tests**

```ts
// lookup-keys.agency.test.ts
import { expect, it } from 'vitest';
import { WHOLESALE_PRICE_CENTS, PLANS, lookupKeyFor, parseLookupKey, wholesaleLookupKey } from '../index';

it('parses the new keys', () => {
  expect(lookupKeyFor('agency', 'year')).toBe('agency_year');
  expect(parseLookupKey('agency_month')).toEqual({ kind: 'plan', plan: 'agency', interval: 'month' });
  expect(parseLookupKey('wholesale_pro_month')).toEqual({ kind: 'wholesale', plan: 'pro' });
  expect(parseLookupKey('finish_full')).toEqual({ kind: 'finish', package: 'full' });
  expect(parseLookupKey('wholesale_agency_month')).toBeNull();
  expect(wholesaleLookupKey('business')).toBe('wholesale_business_month');
});
it('wholesale is half of list monthly price', () => {
  for (const p of ['starter', 'pro', 'business'] as const) expect(WHOLESALE_PRICE_CENTS[p]).toBe(PLANS[p].priceMonthCents / 2);
  expect(WHOLESALE_PRICE_CENTS).toEqual({ starter: 750, pro: 1950, business: 4450 });
});
```

```ts
// sync.agency.test.ts
import { expect, it } from 'vitest';
import { syncStripeCatalog } from '../index';
import { makeFakeStripe } from '../../test/fake-stripe';

it('creates all 14 prices with the right amounts', async () => {
  const fake = makeFakeStripe();
  const res = await syncStripeCatalog(fake);
  expect(res.created).toHaveLength(14);
  const price = (k: string) => fake.state.prices.find((p) => p.lookup_key === k)!;
  expect(price('agency_year')).toMatchObject({ unit_amount: 199200, recurring: { interval: 'year' } });
  expect(price('wholesale_pro_month')).toMatchObject({ unit_amount: 1950, recurring: { interval: 'month' } });
  expect(price('finish_polish')).toMatchObject({ unit_amount: 14900, recurring: null });
  expect(price('finish_full')).toMatchObject({ unit_amount: 49900, recurring: null });
  expect((await syncStripeCatalog(fake)).unchanged).toHaveLength(14);
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/billing exec vitest run src/stripe/lookup-keys.agency.test.ts src/stripe/sync.agency.test.ts`
Expected: FAIL — `wholesaleLookupKey` not exported; 7 prices created instead of 14.

- [ ] **Step 3: Implement.** Parse in this order: exact `topup_100`; `/^wholesale_(starter|pro|business)_month$/`; `/^finish_(polish|full)$/`; `/^(starter|pro|business|agency)_(month|year)$/`. In `fake-stripe.ts` add, backed by `state`: `subscriptions.create/update/cancel/list`, `subscriptionItems.create/update/del/list`, `refunds.create`, `checkout.sessions.retrieve`, `accounts.retrieve/update`, `treasury.financialAccounts.create/retrieve`, `treasury.transactions.list`, `issuing.cardholders.create`, `issuing.cards.create/update/list`. Every method records its second argument (`{ stripeAccount }`) in `state.calls` as `{ method, params, opts }` so tests can check which account a call went to. Widen `StripeLike` to `Pick<Stripe, … | 'subscriptionItems' | 'refunds' | 'accounts' | 'treasury' | 'issuing' | 'paymentLinks' | 'invoices' | 'accountLinks'>` (keep whatever P8 already added).

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/billing exec vitest run src/stripe`
Expected: PASS (all stripe tests, including the P2 ones after updating P2's "7 prices" count to 14).

- [ ] **Step 5: Commit**

```bash
git add packages/billing/src/stripe packages/billing/test/fake-stripe.ts packages/billing/src/index.ts
git commit -m "billing: stripe catalog for agency, wholesale and human finish"
```

---

### Task 3: Agency schema, workspace columns, designer role and seed helpers

**Files:**
- Create: `packages/db/src/schema/agency.ts`, `packages/db/migrations/<next>_agency.sql` (generated)
- Modify: `packages/db/src/schema/workspaces.ts`, `packages/db/src/schema/auth.ts`, `packages/db/src/schema/index.ts`, `packages/db/src/testing.ts`
- Test: `packages/db/src/schema/agency.test.ts`

**Interfaces:**
- Produces: Drizzle tables `agencies`, `clientBilling`, `handovers`, `finishOrders`, `formationReferrals`, `moneyAccounts`, `moneyCards` with the columns in spec 25.6, plus the Phase 9 additions recorded in spec 24: `agencies.wholesale_subscription_id text null`, `agencies.app_domain_updated_at timestamptz null`, and `finish_orders.status` value `'pending_payment'`. `workspaces.agencyId` (FK `agencies.id`, `on delete set null`), `workspaces.wholesalePlan` (`.$type<WholesalePlan | null>()`). `user.role` type becomes `'user' | 'admin' | 'designer'`. Types exported from `@vb/db`: `FinishStatus`, `HandoverMode`, `HandoverStatus`, `FormationStatus`, `MoneyAccountStatus`.
- Seed helpers added to `@vb/db/testing` (spec 21.1, Phase 9):

```ts
export function seedAgency(db: Db, opts?: { members?: number; brandName?: string; ownerEmail?: string; appDomain?: string; appDomainStatus?: 'none' | 'pending' | 'active' | 'failed' }): Promise<{ agencyId: string; workspaceId: string; ownerId: string; ownerEmail: string; memberIds: string[] }>; // workspace plan 'agency'; ownerEmail defaults to a unique 'owner-<id>@acme.test'
export function seedClientWorkspace(db: Db, opts: { agencyId: string; wholesalePlan?: 'starter' | 'pro' | 'business' }): Promise<{ workspaceId: string }>; // owner = agency owner, plan = wholesalePlan (default 'starter')
export function seedDesigner(db: Db): Promise<{ userId: string; email: string }>;
export function seedFinishOrder(db: Db, opts: { workspaceId: string; projectId: string; status?: FinishStatus; designerUserId?: string | null; dueAt?: Date; package?: 'polish' | 'full' }): Promise<string>;
```

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, schema, newId } from '../index';
import { seedAgency, seedClientWorkspace, seedDesigner, seedFinishOrder, seedProject } from '../testing';

describe('agency schema', () => {
  it('links client workspaces to an agency', async () => {
    const db = await createTestDb();
    const { agencyId, workspaceId: agencyWs } = await seedAgency(db, { members: 1 });
    const { workspaceId } = await seedClientWorkspace(db, { agencyId, wholesalePlan: 'pro' });
    const [ws] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
    expect(ws).toMatchObject({ agencyId, wholesalePlan: 'pro', plan: 'pro' });
    const [ag] = await db.select().from(schema.agencies).where(eq(schema.agencies.id, agencyId));
    expect(ag.workspaceId).toBe(agencyWs);
    expect(ag.appDomainStatus).toBe('none');
  });
  it('keeps one agency per workspace and unique app domains', async () => {
    const db = await createTestDb();
    const a = await seedAgency(db, { appDomain: 'build.acme.com' });
    await expect(db.insert(schema.agencies).values({ id: newId(), workspaceId: a.workspaceId, brandName: 'X', primaryColor: '#000000', supportEmail: 'x@x.com' })).rejects.toThrow();
    await expect(seedAgency(db, { appDomain: 'build.acme.com' })).rejects.toThrow();
  });
  it('stores finish orders and designer users', async () => {
    const db = await createTestDb();
    const { workspaceId, projectId } = await seedProject(db, { plan: 'starter' });
    const { userId } = await seedDesigner(db);
    const id = await seedFinishOrder(db, { workspaceId, projectId, status: 'assigned', designerUserId: userId });
    const [o] = await db.select().from(schema.finishOrders).where(eq(schema.finishOrders.id, id));
    expect(o).toMatchObject({ status: 'assigned', designerUserId: userId, package: 'polish', priceCents: 14900 });
    const [u] = await db.select().from(schema.user).where(eq(schema.user.id, userId));
    expect(u.role).toBe('designer');
  });
  it('requires unique formation ref codes and money card ids', async () => {
    const db = await createTestDb();
    const { workspaceId } = await seedAgency(db);
    const row = { workspaceId, partner: 'doola' as const, businessName: 'Acme', entityType: 'llc' as const, state: 'WY', status: 'started' as const };
    await db.insert(schema.formationReferrals).values({ id: newId(), refCode: 'ABC123', ...row });
    await expect(db.insert(schema.formationReferrals).values({ id: newId(), refCode: 'ABC123', ...row })).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @vb/db exec vitest run src/schema/agency.test.ts`
Expected: FAIL — `seedAgency` and `schema.agencies` missing.

- [ ] **Step 3: Implement the tables** with the columns from spec 25.6 (snake_case in SQL, camelCase in Drizzle). Checks: `client_billing.retail_price_cents > 0`, `money_cards.spending_limit_cents between 100 and 1000000`, `agencies.primary_color ~ '^#[0-9a-fA-F]{6}$'`. Indexes: `finish_orders_status_due_idx` (`status`, `due_at`), `handovers_workspace_idx` (`workspace_id`), `workspaces_agency_idx` (`agency_id`). Generate the migration with `pnpm --filter @vb/db db:generate`. Write the seed helpers. `seedFinishOrder` defaults: `package 'polish'`, `price_cents 14900`, `brief 'Polish the hero and spacing'`, `stripe_checkout_session_id 'cs_' + newId()`, `due_at now + 2 days`.

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @vb/db exec vitest run src/schema/agency.test.ts && pnpm --filter @vb/db typecheck`
Expected: PASS (4 tests), no type errors.

- [ ] **Step 5: Commit**

```bash
git add packages/db
git commit -m "db: agency, finish, formation and money tables"
```

---
### Task 4: `@vb/agency` access rules and workspace switching

**Files:**
- Create: `packages/agency/package.json`, `packages/agency/tsconfig.json`, `packages/agency/src/index.ts`, `packages/agency/src/access.ts`
- Modify: `apps/web/src/server/workspace.ts`, `apps/web/src/server/projects.ts`, `apps/agent/src/routes/runs.ts`, `apps/web/src/components/workspace-switcher.tsx` (create), `apps/web/src/app/api/workspaces/switch/route.ts` (create), `apps/web/src/app/(app)/layout.tsx`
- Test: `packages/agency/src/access.test.ts`, `apps/web/src/server/workspace.test.ts` (extend)

**Interfaces:**
- Produces:

```ts
export type WorkspaceRole = 'owner' | 'editor';
export type AccessVia = 'member' | 'agency';
export function resolveWorkspaceRole(db: Db, userId: string, workspaceId: string): Promise<{ role: WorkspaceRole; via: AccessVia } | null>;
export function listAccessibleWorkspaces(db: Db, userId: string): Promise<{ workspaceId: string; name: string; plan: PlanId; role: WorkspaceRole; via: AccessVia; agencyId: string | null }[]>;
export function canAccessProject(db: Db, userId: string, projectId: string): Promise<{ ok: true; role: WorkspaceRole | 'designer' } | { ok: false }>;
```

Rules, in order:
1. A non-disabled `workspace_members` row gives that row's role (`via: 'member'`).
2. Otherwise, if the workspace has `agency_id`, and the user has a non-disabled membership in that agency's own workspace (`agencies.workspace_id`), the role is `editor` (`via: 'agency'`).
3. `canAccessProject` adds: a `finish_orders` row for this project with `designer_user_id = userId` and status in `assigned`, `in_progress`, `review` gives role `designer`. Deleted projects return `{ ok: false }`.

`requireWorkspace(user)` now reads cookie `vb_ws`. If it names a workspace that `resolveWorkspaceRole` allows, return it. If not, clear the cookie and return the personal workspace as before. `getProjectForUser` throws `ForbiddenError` when `canAccessProject` is not ok. The agent service's membership check in `POST /v1/projects/:projectId/runs` uses `canAccessProject` too. `POST /api/workspaces/switch` `{ workspaceId }` checks access, then sets `vb_ws` (`httpOnly`, `sameSite: 'lax'`, `secure`, 1 year).

- [ ] **Step 1: Write the failing tests**

```ts
// packages/agency/src/access.test.ts
import { describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { createTestDb, schema } from '@vb/db';
import { seedAgency, seedClientWorkspace, seedDesigner, seedFinishOrder, seedProject, seedUser } from '@vb/db/testing';
import { canAccessProject, listAccessibleWorkspaces, resolveWorkspaceRole } from './index';

describe('resolveWorkspaceRole', () => {
  it('gives agency members editor access to client workspaces', async () => {
    const db = await createTestDb();
    const ag = await seedAgency(db, { members: 1 });
    const { workspaceId } = await seedClientWorkspace(db, { agencyId: ag.agencyId });
    expect(await resolveWorkspaceRole(db, ag.memberIds[0], workspaceId)).toEqual({ role: 'editor', via: 'agency' });
    expect(await resolveWorkspaceRole(db, ag.ownerId, workspaceId)).toEqual({ role: 'owner', via: 'member' });
  });
  it('denies strangers and disabled agency members', async () => {
    const db = await createTestDb();
    const ag = await seedAgency(db, { members: 1 });
    const { workspaceId } = await seedClientWorkspace(db, { agencyId: ag.agencyId });
    const { userId } = await seedUser(db);
    expect(await resolveWorkspaceRole(db, userId, workspaceId)).toBeNull();
    await db.update(schema.workspaceMembers).set({ disabledAt: new Date() })
      .where(and(eq(schema.workspaceMembers.workspaceId, ag.workspaceId), eq(schema.workspaceMembers.userId, ag.memberIds[0])));
    expect(await resolveWorkspaceRole(db, ag.memberIds[0], workspaceId)).toBeNull();
  });
  it('lists own and client workspaces once each', async () => {
    const db = await createTestDb();
    const ag = await seedAgency(db, { members: 1 });
    await seedClientWorkspace(db, { agencyId: ag.agencyId });
    await seedClientWorkspace(db, { agencyId: ag.agencyId });
    const list = await listAccessibleWorkspaces(db, ag.memberIds[0]);
    expect(list.map((w) => w.via).sort()).toEqual(['agency', 'agency', 'member']);
  });
});

describe('canAccessProject', () => {
  it('lets a designer in only while the order is active', async () => {
    const db = await createTestDb();
    const { workspaceId, projectId } = await seedProject(db, { plan: 'starter' });
    const { userId } = await seedDesigner(db);
    expect(await canAccessProject(db, userId, projectId)).toEqual({ ok: false });
    const orderId = await seedFinishOrder(db, { workspaceId, projectId, status: 'in_progress', designerUserId: userId });
    expect(await canAccessProject(db, userId, projectId)).toEqual({ ok: true, role: 'designer' });
    await db.update(schema.finishOrders).set({ status: 'done' }).where(eq(schema.finishOrders.id, orderId));
    expect(await canAccessProject(db, userId, projectId)).toEqual({ ok: false });
  });
});
```

```ts
// apps/web/src/server/workspace.test.ts (add)
it('uses the vb_ws cookie only when the user can open that workspace', async () => {
  const db = await createTestDb();
  const ag = await seedAgency(db, { members: 1 });
  const { workspaceId } = await seedClientWorkspace(db, { agencyId: ag.agencyId });
  const user = await sessionUserFor(db, ag.memberIds[0]);
  expect((await pickWorkspace(db, user, workspaceId)).id).toBe(workspaceId);
  const { userId } = await seedUser(db);
  const stranger = await sessionUserFor(db, userId);
  expect((await pickWorkspace(db, stranger, workspaceId)).id).not.toBe(workspaceId);
});
```

`pickWorkspace(db, user, cookieValue: string | undefined)` is the testable core of `requireWorkspace`. `sessionUserFor` is a small helper in the test file that reads the `user` row and returns a `SessionUser`.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/agency exec vitest run && pnpm --filter @vb/web exec vitest run src/server/workspace.test.ts`
Expected: FAIL — package `@vb/agency` does not exist; `pickWorkspace` missing.

- [ ] **Step 3: Implement `access.ts`**

```ts
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { type Db, schema } from '@vb/db';

export type WorkspaceRole = 'owner' | 'editor';
export type AccessVia = 'member' | 'agency';
const ACTIVE_ORDER = ['assigned', 'in_progress', 'review'] as const;

async function memberRole(db: Db, userId: string, workspaceId: string): Promise<WorkspaceRole | null> {
  const [m] = await db.select({ role: schema.workspaceMembers.role }).from(schema.workspaceMembers)
    .where(and(eq(schema.workspaceMembers.userId, userId), eq(schema.workspaceMembers.workspaceId, workspaceId), isNull(schema.workspaceMembers.disabledAt)));
  return (m?.role as WorkspaceRole | undefined) ?? null;
}

export async function resolveWorkspaceRole(db: Db, userId: string, workspaceId: string) {
  const direct = await memberRole(db, userId, workspaceId);
  if (direct) return { role: direct, via: 'member' as const };
  const [ws] = await db.select({ agencyId: schema.workspaces.agencyId }).from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
  if (!ws?.agencyId) return null;
  const [ag] = await db.select({ workspaceId: schema.agencies.workspaceId }).from(schema.agencies).where(eq(schema.agencies.id, ws.agencyId));
  if (!ag) return null;
  return (await memberRole(db, userId, ag.workspaceId)) ? { role: 'editor' as const, via: 'agency' as const } : null;
}

export async function listAccessibleWorkspaces(db: Db, userId: string) {
  const own = await db.select({ ws: schema.workspaces, role: schema.workspaceMembers.role })
    .from(schema.workspaceMembers)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.workspaceMembers.workspaceId))
    .where(and(eq(schema.workspaceMembers.userId, userId), isNull(schema.workspaceMembers.disabledAt)));
  const ownIds = new Set(own.map((r) => r.ws.id));
  const agencies = await db.select({ id: schema.agencies.id }).from(schema.agencies)
    .where(inArray(schema.agencies.workspaceId, [...ownIds].length ? [...ownIds] : ['-']));
  const clients = agencies.length
    ? await db.select().from(schema.workspaces).where(inArray(schema.workspaces.agencyId, agencies.map((a) => a.id)))
    : [];
  return [
    ...own.map((r) => ({ workspaceId: r.ws.id, name: r.ws.name, plan: r.ws.plan, role: r.role as WorkspaceRole, via: 'member' as const, agencyId: r.ws.agencyId })),
    ...clients.filter((c) => !ownIds.has(c.id)).map((c) => ({ workspaceId: c.id, name: c.name, plan: c.plan, role: 'editor' as const, via: 'agency' as const, agencyId: c.agencyId })),
  ];
}

export async function canAccessProject(db: Db, userId: string, projectId: string) {
  const [p] = await db.select({ workspaceId: schema.projects.workspaceId, deletedAt: schema.projects.deletedAt })
    .from(schema.projects).where(eq(schema.projects.id, projectId));
  if (!p || p.deletedAt) return { ok: false as const };
  const access = await resolveWorkspaceRole(db, userId, p.workspaceId);
  if (access) return { ok: true as const, role: access.role };
  const [order] = await db.select({ id: schema.finishOrders.id }).from(schema.finishOrders)
    .where(and(eq(schema.finishOrders.projectId, projectId), eq(schema.finishOrders.designerUserId, userId), inArray(schema.finishOrders.status, [...ACTIVE_ORDER])));
  return order ? { ok: true as const, role: 'designer' as const } : { ok: false as const };
}
```

Then `pickWorkspace` in `apps/web/src/server/workspace.ts`, `requireWorkspace` calling it with `cookies().get('vb_ws')?.value`, the switch route, and `WorkspaceSwitcher` (a shadcn `DropdownMenu` in the app header that lists `listAccessibleWorkspaces`, groups client workspaces under the agency name, and posts to `/api/workspaces/switch` then `router.refresh()`).

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/agency exec vitest run && pnpm --filter @vb/web exec vitest run src/server && pnpm --filter @vb/agent exec vitest run src/routes`
Expected: PASS. Earlier P1 tests for `getProjectForUser` still pass.

- [ ] **Step 5: Commit**

```bash
git add packages/agency apps/web/src/server apps/web/src/components/workspace-switcher.tsx apps/web/src/app apps/agent/src/routes pnpm-lock.yaml
git commit -m "agency: access rules for client workspaces and designers"
```

---

### Task 5: Agency checkout and webhook changes

**Files:**
- Modify: `packages/billing/src/stripe/webhook.ts`, `apps/web/src/server/billing.ts`, `apps/web/src/app/(app)/settings/billing/page.tsx`, `apps/web/src/app/pricing/page.tsx`
- Create: `packages/agency/src/ensure-agency.ts`
- Test: `packages/billing/src/stripe/webhook.agency.test.ts`

**Interfaces:**
- Consumes: `handleStripeEvent`, `parseLookupKey` (Task 2), `createCheckoutUrl` (P2).
- Produces:

```ts
// @vb/agency
export function ensureAgency(db: Db, workspaceId: string): Promise<string /* agencyId */>; // creates the row once: brand_name = workspace name, primary_color '#4f46e5', support_email = owner email
// @vb/billing (WebhookDeps gains an optional hook so billing does not import @vb/agency)
export type WebhookDeps = { db: Db; stripe: StripeLike; downgradeHooks: DowngradeHooks; now?: () => Date;
  onPlanChanged?: (args: { workspaceId: string; plan: PlanId }) => Promise<void>;
  onFinishPaid?: (session: Stripe.Checkout.Session) => Promise<void> };
```

Webhook changes:
- `customer.subscription.created/updated`: if `sub.metadata.vb_kind === 'wholesale'`, store nothing on `workspaces` and return `'ignored'`. Otherwise find the item whose lookup key parses as `kind: 'plan'` (not `items.data[0]`). After a plan change, call `onPlanChanged`.
- `customer.subscription.deleted` (non-wholesale) also calls `onPlanChanged({ workspaceId, plan: 'free' })` after `downgradeToFree`.
- `invoice.paid`: use the line whose lookup key parses as `kind: 'plan'`; skip wholesale lines.
- `checkout.session.completed` with `metadata.kind === 'finish'` and `payment_status === 'paid'`: call `onFinishPaid(session)` (Task 13 fills it).
- `apps/web` passes `onPlanChanged: ({ workspaceId, plan }) => plan === 'agency' ? ensureAgency(db, workspaceId).then(() => {}) : Promise.resolve()`.

`createCheckoutUrl` already accepts any paid `PlanId`, so `agency` works once the lookup keys exist. The pricing page gets a fifth card, "Agency", listing white label, 50 client workspaces, wholesale client seats at half price, and 6,000 credits.

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it, vi } from 'vitest';
import Stripe from 'stripe';
import { eq } from 'drizzle-orm';
import { createTestDb, schema } from '@vb/db';
import { seedWorkspace } from '@vb/db/testing';
import { makeFakeStripe } from '../../test/fake-stripe';
import { handleStripeEvent, syncStripeCatalog } from '../index';

const ev = (id: string, type: string, object: unknown) => ({ id, type, data: { object } }) as unknown as Stripe.Event;
const hooks = { unpublishSite: async () => {}, removeCustomDomain: async () => {}, refreshHost: async () => {} };

async function setup() {
  const db = await createTestDb();
  const stripe = makeFakeStripe();
  await syncStripeCatalog(stripe);
  const { workspaceId } = await seedWorkspace(db, { plan: 'free' });
  await db.update(schema.workspaces).set({ stripeCustomerId: 'cus_a' }).where(eq(schema.workspaces.id, workspaceId));
  const onPlanChanged = vi.fn(async () => {});
  const onFinishPaid = vi.fn(async () => {});
  return { db, workspaceId, onPlanChanged, onFinishPaid, deps: { db, stripe, downgradeHooks: hooks, onPlanChanged, onFinishPaid } };
}

describe('agency webhook', () => {
  it('sets plan agency and calls onPlanChanged', async () => {
    const { deps, db, workspaceId, onPlanChanged } = await setup();
    await handleStripeEvent(deps, ev('evt_a1', 'customer.subscription.created', {
      id: 'sub_main', customer: 'cus_a', status: 'active', metadata: {},
      items: { data: [{ price: { lookup_key: 'agency_year' }, current_period_end: 1_830_000_000 }] },
    }));
    const [w] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
    expect(w).toMatchObject({ plan: 'agency', billingInterval: 'year' });
    expect(onPlanChanged).toHaveBeenCalledWith({ workspaceId, plan: 'agency' });
  });

  it('wholesale subscription event leaves plan alone', async () => {
    const { deps, db, workspaceId } = await setup();
    await db.update(schema.workspaces).set({ plan: 'agency', stripeSubscriptionId: 'sub_main' }).where(eq(schema.workspaces.id, workspaceId));
    const res = await handleStripeEvent(deps, ev('evt_a2', 'customer.subscription.updated', {
      id: 'sub_whole', customer: 'cus_a', status: 'active', metadata: { vb_kind: 'wholesale' },
      items: { data: [{ price: { lookup_key: 'wholesale_pro_month' }, quantity: 3, current_period_end: 1_800_000_000 }] },
    }));
    expect(res).toBe('ignored');
    const [w] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
    expect(w).toMatchObject({ plan: 'agency', stripeSubscriptionId: 'sub_main' });
  });

  it('routes paid finish checkouts to onFinishPaid', async () => {
    const { deps, workspaceId, onFinishPaid } = await setup();
    await handleStripeEvent(deps, ev('evt_a3', 'checkout.session.completed', {
      id: 'cs_f1', mode: 'payment', payment_status: 'paid', customer: 'cus_a', client_reference_id: workspaceId,
      metadata: { workspace_id: workspaceId, kind: 'finish', finish_order_id: 'fo_1' },
    }));
    expect(onFinishPaid).toHaveBeenCalledOnce();
  });
});
```

Add to `packages/agency/src/ensure-agency.test.ts`: calling `ensureAgency` twice returns the same ID and leaves one row.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/billing exec vitest run src/stripe/webhook.agency.test.ts && pnpm --filter @vb/agency exec vitest run src/ensure-agency.test.ts`
Expected: FAIL — wholesale event changes the plan; `onPlanChanged` never called; `ensureAgency` missing.

- [ ] **Step 3: Implement** the webhook changes, `ensureAgency` (`insert … on conflict (workspace_id) do nothing returning id`, then select), and the pricing card.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/billing exec vitest run src/stripe && pnpm --filter @vb/agency exec vitest run`
Expected: PASS, including all P2 webhook tests.

- [ ] **Step 5: Commit**

```bash
git add packages/billing/src/stripe packages/agency/src apps/web/src
git commit -m "billing: agency plan checkout and webhook routing"
```

---

### Task 6: Client workspaces — create, list, open

**Files:**
- Create: `apps/web/src/server/agency/clients.ts`, `apps/web/src/app/api/agency/clients/route.ts`, `apps/web/src/app/(app)/agency/clients/page.tsx`, `apps/web/src/components/agency/new-client-dialog.tsx`
- Modify: `apps/worker/src/jobs/credits-grant.ts`, `packages/shared/src/jobs.ts` (no change if `agencyBillingSync` already there from P6; otherwise add it)
- Test: `apps/web/src/server/agency/clients.test.ts`, `apps/worker/src/jobs/credits-grant.test.ts` (extend)

**Interfaces:**
- Produces:

```ts
export async function createClientWorkspace(deps: { db: Db; boss: Pick<PgBoss, 'send'> }, args: { user: SessionUser; agencyWorkspace: WorkspaceRow; name: string; wholesalePlan: WholesalePlan }): Promise<{ workspaceId: string }>;
export async function listClientWorkspaces(db: Db, agencyId: string): Promise<{ workspaceId: string; name: string; wholesalePlan: WholesalePlan; projects: number; liveSites: number; handover: 'none' | 'pending' | 'shared'; billing: { retailPriceCents: number; status: string } | null }[]>;
export async function changeWholesalePlan(deps, args: { user: SessionUser; agencyWorkspace: WorkspaceRow; workspaceId: string; wholesalePlan: WholesalePlan }): Promise<void>;
```

`createClientWorkspace` rules: caller is the owner of a workspace with plan `agency` (`ForbiddenError` otherwise); `assertCan('agency', { kind: 'clientWorkspaceCount', current })` where `current` counts workspaces with this `agency_id`; insert the workspace (`slug` from `slugify(name)` with the P0 suffix rule, `plan = wholesale_plan`, `agency_id`, `owner_user_id = agency owner`, `next_credit_grant_at = now`), add the agency owner as `owner` member, grant the first monthly bucket at once (`grantCredits` with `PLANS[wholesalePlan].monthlyCredits`, expiry `now + 1 month`), set `next_credit_grant_at = now + 1 month`, then `boss.send(JOBS.agencyBillingSync, { agencyId })` with `singletonKey: agencyId`. `changeWholesalePlan` updates `plan` and `wholesale_plan` and queues the same job.

`credits.grant` change: the workspace filter becomes `plan = 'free' OR (billing_interval = 'year' AND subscription active) OR (agency_id IS NOT NULL AND wholesale_plan IS NOT NULL)`. Wholesale workspaces get `PLANS[wholesale_plan].monthlyCredits` and move forward one month.

The `/agency/clients` page: table of clients (name, plan, projects, live sites, handover state, client billing), "New client" dialog (name + plan select showing wholesale price per month), "Open" (posts to `/api/workspaces/switch`), and a counter "12 of 50 client workspaces".

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, schema } from '@vb/db';
import { seedAgency, seedWorkspace } from '@vb/db/testing';
import { getBalance } from '@vb/billing';
import { ForbiddenError } from '../http';
import { LimitError } from '@vb/shared';
import { createClientWorkspace, listClientWorkspaces } from './clients';

const fakeBoss = () => { const sent: unknown[] = []; return { sent, send: async (...a: unknown[]) => { sent.push(a); return 'job'; } }; };
const asUser = (id: string) => ({ id, email: `${id}@x.com`, name: null, emailVerified: true, role: 'user' as const });
const ws = async (db: Awaited<ReturnType<typeof createTestDb>>, id: string) => (await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, id)))[0];

describe('createClientWorkspace', () => {
  it('creates a wholesale workspace with credits and queues billing sync', async () => {
    const db = await createTestDb();
    const ag = await seedAgency(db);
    const boss = fakeBoss();
    const { workspaceId } = await createClientWorkspace({ db, boss }, { user: asUser(ag.ownerId), agencyWorkspace: await ws(db, ag.workspaceId), name: 'Joe Plumbing', wholesalePlan: 'pro' });
    expect(await ws(db, workspaceId)).toMatchObject({ agencyId: ag.agencyId, plan: 'pro', wholesalePlan: 'pro', ownerUserId: ag.ownerId });
    expect((await getBalance(db, workspaceId)).byKind.monthly).toBe(750);
    expect(boss.sent[0]).toEqual(['agency.billingSync', { agencyId: ag.agencyId }, { singletonKey: ag.agencyId }]);
    expect(await listClientWorkspaces(db, ag.agencyId)).toHaveLength(1);
  });
  it('refuses non-agency workspaces and editors', async () => {
    const db = await createTestDb();
    const plain = await seedWorkspace(db, { plan: 'business' });
    await expect(createClientWorkspace({ db, boss: fakeBoss() }, { user: asUser(plain.ownerId), agencyWorkspace: await ws(db, plain.workspaceId), name: 'X', wholesalePlan: 'starter' }))
      .rejects.toBeInstanceOf(ForbiddenError);
    const ag = await seedAgency(db, { members: 1 });
    await expect(createClientWorkspace({ db, boss: fakeBoss() }, { user: asUser(ag.memberIds[0]), agencyWorkspace: await ws(db, ag.workspaceId), name: 'X', wholesalePlan: 'starter' }))
      .rejects.toBeInstanceOf(ForbiddenError);
  });
  it('stops at 50 client workspaces', async () => {
    const db = await createTestDb();
    const ag = await seedAgency(db);
    const agencyWs = await ws(db, ag.workspaceId);
    for (let i = 0; i < 50; i++) await createClientWorkspace({ db, boss: fakeBoss() }, { user: asUser(ag.ownerId), agencyWorkspace: agencyWs, name: `C${i}`, wholesalePlan: 'starter' });
    const e = await createClientWorkspace({ db, boss: fakeBoss() }, { user: asUser(ag.ownerId), agencyWorkspace: agencyWs, name: 'C50', wholesalePlan: 'starter' }).catch((x) => x);
    expect(e).toBeInstanceOf(LimitError);
    expect(e.code).toBe('client_workspace_limit');
  });
});
```

Extend `credits-grant.test.ts`: a client workspace with `next_credit_grant_at` in the past and `wholesale_plan: 'business'` gets a 2,000-credit monthly bucket and moves forward one month.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/web exec vitest run src/server/agency/clients.test.ts && pnpm --filter @vb/worker exec vitest run src/jobs/credits-grant.test.ts`
Expected: FAIL — module missing; wholesale workspace not granted.

- [ ] **Step 3: Implement** the server module, route (`GET` lists, `POST` creates with zod body `{ name: string 1–60, wholesalePlan }`, `PATCH` changes plan), page, dialog and the cron filter change.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/web exec vitest run src/server/agency && pnpm --filter @vb/worker exec vitest run src/jobs/credits-grant.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/server/agency apps/web/src/app apps/web/src/components/agency apps/worker/src/jobs
git commit -m "web: agency client workspaces"
```

---

### Task 7: `agency.billingSync` — wholesale seats on their own subscription

**Files:**
- Create: `packages/agency/src/wholesale.ts`, `apps/worker/src/jobs/agency-billing-sync.ts`
- Modify: `apps/worker/src/jobs/index.ts`, `apps/worker/src/deps.ts` (add `stripe: StripeLike`)
- Test: `packages/agency/src/wholesale.test.ts`, `apps/worker/src/jobs/agency-billing-sync.test.ts`

**Interfaces:**
- Produces:

```ts
export { WHOLESALE_PRICE_CENTS } from '@vb/billing';
export function wholesaleCounts(db: Db, agencyId: string): Promise<Record<WholesalePlan, number>>; // fresh count(*) by wholesale_plan
export type ItemPlan = { lookupKey: LookupKey; quantity: number; itemId: string | null; action: 'create' | 'update' | 'delete' | 'keep' };
export function planWholesaleItems(counts: Record<WholesalePlan, number>, existing: { itemId: string; lookupKey: string; quantity: number }[]): ItemPlan[];
export function runAgencyBillingSync(deps: WorkerDeps, data: { agencyId: string }): Promise<{ subscriptionId: string | null; items: ItemPlan[] }>;
```

`runAgencyBillingSync`:
1. Load the agency and its workspace. If the agency workspace has no active `agency` subscription, do nothing and return `{ subscriptionId: null, items: [] }`.
2. `counts = wholesaleCounts(...)`. If all counts are 0 and there is a `wholesale_subscription_id`, cancel it (`subscriptions.cancel`, prorated) and clear the column.
3. If no `wholesale_subscription_id` and some count > 0: `subscriptions.create({ customer, items: [...], metadata: { vb_kind: 'wholesale', agency_id }, proration_behavior: 'create_prorations' })` with prices from `prices.list({ lookup_keys })`. Save the ID.
4. Otherwise list items, apply `planWholesaleItems`: `create` for new plans, `update` quantity when it differs, `delete` items whose count is 0 (`subscriptionItems.del` with `proration_behavior: 'create_prorations'`).

Register `boss.work(JOBS.agencyBillingSync, { batchSize: 1 }, …)` and a daily safety run `boss.schedule(JOBS.agencyBillingSync + ':all', '41 4 * * *')` whose handler queues one `agency.billingSync` per agency with `singletonKey`.

- [ ] **Step 1: Write the failing tests**

```ts
// wholesale.test.ts
import { expect, it } from 'vitest';
import { planWholesaleItems } from './wholesale';

it('creates, updates, deletes and keeps items', () => {
  const plan = planWholesaleItems({ starter: 2, pro: 0, business: 1 }, [
    { itemId: 'si_s', lookupKey: 'wholesale_starter_month', quantity: 1 },
    { itemId: 'si_p', lookupKey: 'wholesale_pro_month', quantity: 4 },
  ]);
  expect(plan).toEqual([
    { lookupKey: 'wholesale_starter_month', quantity: 2, itemId: 'si_s', action: 'update' },
    { lookupKey: 'wholesale_pro_month', quantity: 0, itemId: 'si_p', action: 'delete' },
    { lookupKey: 'wholesale_business_month', quantity: 1, itemId: null, action: 'create' },
  ]);
});
it('keeps items that already match', () => {
  expect(planWholesaleItems({ starter: 1, pro: 0, business: 0 }, [{ itemId: 'si_s', lookupKey: 'wholesale_starter_month', quantity: 1 }])[0].action).toBe('keep');
});
```

```ts
// agency-billing-sync.test.ts
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, createRedis, schema } from '@vb/db';
import { seedAgency, seedClientWorkspace } from '@vb/db/testing';
import { makeFakeStripe } from '@vb/billing/test/fake-stripe';
import { syncStripeCatalog } from '@vb/billing';
import { runAgencyBillingSync } from './agency-billing-sync';

async function setup() {
  const db = await createTestDb();
  const stripe = makeFakeStripe();
  await syncStripeCatalog(stripe);
  const ag = await seedAgency(db);
  await db.update(schema.workspaces).set({ stripeCustomerId: 'cus_ag', stripeSubscriptionId: 'sub_main', subscriptionStatus: 'active' })
    .where(eq(schema.workspaces.id, ag.workspaceId));
  const deps = { db, stripe, redis: createRedis('memory://'), mailer: { send: async () => {} } } as never;
  return { db, stripe, ag, deps };
}

describe('runAgencyBillingSync', () => {
  it('billingSync is idempotent and removes empty items', async () => {
    const { db, stripe, ag, deps } = await setup();
    await seedClientWorkspace(db, { agencyId: ag.agencyId, wholesalePlan: 'starter' });
    const pro = await seedClientWorkspace(db, { agencyId: ag.agencyId, wholesalePlan: 'pro' });
    const first = await runAgencyBillingSync(deps, { agencyId: ag.agencyId });
    expect(first.subscriptionId).toMatch(/^sub_/);
    expect(stripe.state.subscriptions.find((s) => s.id === first.subscriptionId)!.metadata).toEqual({ vb_kind: 'wholesale', agency_id: ag.agencyId });
    const again = await runAgencyBillingSync(deps, { agencyId: ag.agencyId });
    expect(again.items.every((i) => i.action === 'keep')).toBe(true);
    await db.update(schema.workspaces).set({ wholesalePlan: 'starter', plan: 'starter' }).where(eq(schema.workspaces.id, pro.workspaceId));
    const third = await runAgencyBillingSync(deps, { agencyId: ag.agencyId });
    expect(third.items.map((i) => [i.lookupKey, i.action, i.quantity])).toEqual([
      ['wholesale_starter_month', 'update', 2], ['wholesale_pro_month', 'delete', 0],
    ]);
  });
  it('cancels the wholesale subscription when no clients remain', async () => {
    const { db, stripe, ag, deps } = await setup();
    const c = await seedClientWorkspace(db, { agencyId: ag.agencyId });
    const { subscriptionId } = await runAgencyBillingSync(deps, { agencyId: ag.agencyId });
    await db.update(schema.workspaces).set({ agencyId: null, wholesalePlan: null }).where(eq(schema.workspaces.id, c.workspaceId));
    await runAgencyBillingSync(deps, { agencyId: ag.agencyId });
    expect(stripe.state.subscriptions.find((s) => s.id === subscriptionId)!.status).toBe('canceled');
    const [a] = await db.select().from(schema.agencies).where(eq(schema.agencies.id, ag.agencyId));
    expect(a.wholesaleSubscriptionId).toBeNull();
  });
  it('does nothing without an active agency subscription', async () => {
    const { db, stripe, ag, deps } = await setup();
    await db.update(schema.workspaces).set({ subscriptionStatus: 'past_due' }).where(eq(schema.workspaces.id, ag.workspaceId));
    await seedClientWorkspace(db, { agencyId: ag.agencyId });
    expect((await runAgencyBillingSync(deps, { agencyId: ag.agencyId })).subscriptionId).toBeNull();
    expect(stripe.state.subscriptions).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/agency exec vitest run src/wholesale.test.ts && pnpm --filter @vb/worker exec vitest run src/jobs/agency-billing-sync.test.ts`
Expected: FAIL — modules missing.

- [ ] **Step 3: Implement.** `planWholesaleItems` returns entries in the fixed order `starter`, `pro`, `business` and skips plans that have count 0 and no item. "Active" means `subscription_status in ('active', 'trialing')`. A `past_due` agency keeps its existing wholesale subscription untouched.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/agency exec vitest run && pnpm --filter @vb/worker exec vitest run src/jobs/agency-billing-sync.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/agency/src apps/worker/src
git commit -m "worker: agency wholesale billing sync"
```

---

### Task 8: When an agency cancels

**Files:**
- Create: `packages/agency/src/agency-downgrade.ts`
- Modify: `apps/web/src/app/api/stripe/webhook/route.ts` (wire hook), `packages/email/src/templates.ts`
- Test: `packages/agency/src/agency-downgrade.test.ts`

**Interfaces:**
- Produces: `export function downgradeAgencyClients(db: Db, agencyId: string, hooks: DowngradeHooks): Promise<{ downgraded: number }>`.

Rule (recorded in spec 24): when the agency workspace's `customer.subscription.deleted` arrives, after `downgradeToFree` runs on the agency workspace, every client workspace that has not been transferred runs `downgradeToFree` too, then gets `wholesale_plan = null`. `agency_id` stays so the agency can still open them and hand them over. The wholesale subscription is canceled by the next `agency.billingSync` (queued here). The agency owner gets `templates.agencyCanceled(count)`: "Your N client workspaces moved to the Free plan. Hand them over or resubscribe to restore them." The webhook route's `onPlanChanged` runs it when the new plan is not `agency` and the workspace has an `agencies` row with client workspaces that still have a `wholesale_plan`.

- [ ] **Step 1: Write the failing test**

```ts
import { expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, schema } from '@vb/db';
import { seedAgency, seedClientWorkspace } from '@vb/db/testing';
import { downgradeAgencyClients } from './agency-downgrade';

it('moves client workspaces to free and keeps the agency link', async () => {
  const db = await createTestDb();
  const ag = await seedAgency(db);
  const a = await seedClientWorkspace(db, { agencyId: ag.agencyId, wholesalePlan: 'business' });
  await seedClientWorkspace(db, { agencyId: ag.agencyId, wholesalePlan: 'pro' });
  const hooks = { unpublishSite: async () => {}, removeCustomDomain: async () => {}, refreshHost: async () => {} };
  expect(await downgradeAgencyClients(db, ag.agencyId, hooks)).toEqual({ downgraded: 2 });
  const [w] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, a.workspaceId));
  expect(w).toMatchObject({ plan: 'free', wholesalePlan: null, agencyId: ag.agencyId });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @vb/agency exec vitest run src/agency-downgrade.test.ts`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement** with `downgradeToFree` from `@vb/billing` for each client, then the template and webhook wiring.

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @vb/agency exec vitest run`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/agency/src packages/email/src apps/web/src/app/api/stripe
git commit -m "agency: downgrade client workspaces when the agency cancels"
```

---
### Task 9: White label settings and host-based branding

**Files:**
- Create: `packages/agency/src/white-label.ts`, `apps/web/src/server/agency/white-label.ts`, `apps/web/src/app/api/agency/settings/route.ts`, `apps/web/src/app/api/agency/logo/route.ts`, `apps/web/src/app/(app)/agency/settings/page.tsx`, `apps/web/src/app/a/[slug]/route.ts`, `apps/web/src/components/brand/brand-provider.tsx`
- Modify: `apps/web/src/middleware.ts`, `apps/web/src/app/layout.tsx`, `packages/email/src/mailer.ts`, `packages/auth/src/auth.ts`, `apps/web/src/server/deps.ts`
- Test: `packages/agency/src/white-label.test.ts`, `packages/email/src/mailer.test.ts` (extend), `apps/web/src/server/agency/white-label.test.ts`

**Interfaces:**
- Produces:

```ts
export type WhiteLabel = { agencyId: string; brandName: string; logoUrl: string | null; primaryColor: string; supportEmail: string };
export function resolveWhiteLabel(db: Db, args: { host: string; cookieAgencyId?: string | null; workspaceAgencyId?: string | null; primaryHost: string; cdnUrl: string }): Promise<WhiteLabel | null>;
export function activeAgencyOrigins(db: Db, redis: Redis): Promise<string[]>; // 'https://' + app_domain for status 'active', cached 60 s in Redis key 'wl:origins'
// @vb/email: Mailer.send msg gains optional fromName
export interface Mailer { send(msg: { to: string; subject: string; html: string; text?: string; fromName?: string }): Promise<void> }
// @vb/auth: createAuth deps gain optional trustedOrigins
createAuth(deps: { …; trustedOrigins?: (request?: Request) => Promise<string[]> })
```

`resolveWhiteLabel` order:
1. `host` (lowercased, port removed) differs from `primaryHost` → agency with `app_domain = host` and `app_domain_status = 'active'`. A `pending` or `failed` domain resolves to `null`.
2. Else `cookieAgencyId` (cookie `vb_wl`, set by `/a/<slug>`) → that agency.
3. Else `workspaceAgencyId` (the current workspace's `agency_id`) → that agency. This is how clients who log in on our main domain still see their agency's brand.
4. Else `null` (normal VirtuosoBuild branding).

The agency workspace itself must have plan `agency` for steps 1–3 to apply. If the agency downgraded, branding falls back to ours.

`GET /a/[slug]` finds the agency by its workspace `slug`, sets `vb_wl` (30 days) and redirects to `/login`. The middleware sets request header `x-vb-host` from `request.headers.get('host')`. The root layout reads it, calls `resolveWhiteLabel`, and wraps the app in `BrandProvider`, which sets CSS variable `--brand` and swaps the header logo, the product name in `<title>`, and the footer text ("Powered by VirtuosoBuild" in small text stays on the login page only). Emails sent for users inside a white-labeled workspace pass `fromName: brandName`. Resend's `from` becomes `` `${fromName} <${address}>` `` where `address` is parsed from `EMAIL_FROM`.

Settings page (owner only, `assertCan(plan, { kind: 'feature', feature: 'whiteLabel' })`): brand name (1–60 chars), logo upload (PNG, SVG or WebP, max 512 KB, stored in `vb-cdn` at `agency/<agencyId>/logo-<hash>.<ext>` through `createCf({ ...cfg, r2Bucket: CF_R2_CDN_BUCKET })`), primary color (hex), support email, editor domain (Task 10).

- [ ] **Step 1: Write the failing tests**

```ts
// white-label.test.ts
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, schema } from '@vb/db';
import { seedAgency } from '@vb/db/testing';
import { resolveWhiteLabel } from './index';

const base = { primaryHost: 'virtuosobuild.com', cdnUrl: 'https://cdn.virtuosobuild.com' };

describe('resolveWhiteLabel', () => {
  it('resolves an active agency domain', async () => {
    const db = await createTestDb();
    const ag = await seedAgency(db, { brandName: 'Acme Studio', appDomain: 'build.acme.com', appDomainStatus: 'active' });
    expect(await resolveWhiteLabel(db, { ...base, host: 'Build.Acme.com:443' })).toMatchObject({ agencyId: ag.agencyId, brandName: 'Acme Studio' });
  });
  it('resolveWhiteLabel ignores pending domains', async () => {
    const db = await createTestDb();
    await seedAgency(db, { appDomain: 'build.acme.com', appDomainStatus: 'pending' });
    expect(await resolveWhiteLabel(db, { ...base, host: 'build.acme.com' })).toBeNull();
  });
  it('falls back to cookie, then workspace agency', async () => {
    const db = await createTestDb();
    const a = await seedAgency(db, { brandName: 'A' });
    const b = await seedAgency(db, { brandName: 'B' });
    expect((await resolveWhiteLabel(db, { ...base, host: 'virtuosobuild.com', cookieAgencyId: a.agencyId, workspaceAgencyId: b.agencyId }))!.brandName).toBe('A');
    expect((await resolveWhiteLabel(db, { ...base, host: 'virtuosobuild.com', workspaceAgencyId: b.agencyId }))!.brandName).toBe('B');
    expect(await resolveWhiteLabel(db, { ...base, host: 'virtuosobuild.com' })).toBeNull();
  });
  it('drops branding when the agency is no longer on the agency plan', async () => {
    const db = await createTestDb();
    const a = await seedAgency(db, { appDomain: 'build.acme.com', appDomainStatus: 'active' });
    await db.update(schema.workspaces).set({ plan: 'free' }).where(eq(schema.workspaces.id, a.workspaceId));
    expect(await resolveWhiteLabel(db, { ...base, host: 'build.acme.com' })).toBeNull();
  });
});
```

```ts
// mailer.test.ts (add) — resend transport with a fake fetch
it('uses fromName as the display name', async () => {
  const calls: { body: string }[] = [];
  const mailer = createMailer({ transport: 'resend', apiKey: 're_test', from: 'VirtuosoBuild <hello@virtuosobuild.com>' },
    async (_url, init) => { calls.push({ body: String(init!.body) }); return new Response('{"id":"x"}'); });
  await mailer.send({ to: 'c@x.com', subject: 'Hi', html: '<p>Hi</p>', fromName: 'Acme Studio' });
  expect(JSON.parse(calls[0].body).from).toBe('Acme Studio <hello@virtuosobuild.com>');
});
```

`createMailer` gains an optional second argument `fetchImpl` for this test. In `apps/web/src/server/agency/white-label.test.ts` test `saveWhiteLabelSettings`: an editor gets `ForbiddenError`; a `business` workspace gets `LimitError('feature_locked')`; bad hex color gives a zod error; a valid save updates the row.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/agency exec vitest run src/white-label.test.ts && pnpm --filter @vb/email exec vitest run && pnpm --filter @vb/web exec vitest run src/server/agency/white-label.test.ts`
Expected: FAIL — `resolveWhiteLabel` missing; `from` has no display name.

- [ ] **Step 3: Implement** everything listed. `createAuth` passes `trustedOrigins: async (req) => [baseUrl, ...(await deps.trustedOrigins?.(req) ?? [])]` to Better Auth; `apps/web` passes `() => activeAgencyOrigins(db, redis)`. Session cookies stay host-only, so a session on `build.acme.com` is separate from one on `virtuosobuild.com`. That is expected.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/agency exec vitest run && pnpm --filter @vb/email exec vitest run && pnpm --filter @vb/auth exec vitest run && pnpm --filter @vb/web exec vitest run src/server/agency`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/agency packages/email packages/auth apps/web/src
git commit -m "agency: white label branding by host, cookie or workspace"
```

---

### Task 10: Agency editor domain through Cloudflare for SaaS

**Files:**
- Create: `packages/agency/src/agency-domains.ts`, `apps/web/src/app/api/agency/domain/route.ts`, `apps/web/src/server/agency/domain.ts`
- Modify: `packages/cloudflare/src/custom-hostnames.ts` (P3: `create` takes an optional `customOriginServer`), `apps/site-router/src/index.ts` (pass agency hosts to the origin), `apps/worker/src/jobs/domains-poll.ts`, `apps/worker/src/deps.ts`, `apps/web/src/server/deps.ts`, `apps/web/src/app/(app)/agency/settings/page.tsx`, `deploy/ovh/docker-compose.yaml` (catch-all Traefik router on `web`)
- Test: `packages/agency/src/agency-domains.test.ts`, `apps/web/src/server/agency/domain.test.ts`, `apps/worker/src/jobs/domains-poll.test.ts` (extend), `apps/site-router/src/index.test.ts` (extend)

**How traffic flows:** the agency adds `CNAME build.acme.com → cname.vbsite.app` (env `AGENCY_DOMAIN_TARGET`). We add `build.acme.com` as a Cloudflare for SaaS custom hostname on the `vbsite.app` zone with `custom_origin_server` set to `app-origin.vbsite.app` (env `AGENCY_ORIGIN_HOST`, a proxied A record to the OVH server). Cloudflare issues the certificate. The site router Worker sees every request on the zone, so for a host whose KV entry is `{ kind: 'agency' }` it returns `fetch(request)`, which goes on to the OVH server. On the server, a low-priority Traefik router on `web` (`HostRegexp(`^.+$`)`, `priority: 1`, entrypoint `websecure`, no cert resolver) serves any host that no other router claims. Cloudflare connects to the origin in SSL mode Full. Check in staging that the Cloudflare plan on `vbsite.app` allows `custom_origin_server` before building the rest.

**Interfaces:**
- Produces:

```ts
export type AgencyDomain = { id: string; hostname: string; status: 'pending' | 'active' | 'failed' };
export interface AgencyDomains {
  add(hostname: string): Promise<AgencyDomain>;    // cf.customHostnames.create(hostname, { customOriginServer: originHost })
  get(id: string): Promise<AgencyDomain | null>;   // cf.customHostnames.get(id); 404 -> null
  remove(id: string): Promise<void>;               // cf.customHostnames.delete(id); 404 is fine
}
export function createAgencyDomains(opts: { cf: Cf; originHost: string }): AgencyDomains;
export function makeFakeAgencyDomains(): AgencyDomains & { state: Map<string, AgencyDomain>; markActive(hostname: string): void };
export function setAgencyDomain(deps: { db: Db; domains: AgencyDomains; cf: Cf; redis: Redis }, args: { user: SessionUser; agencyWorkspace: WorkspaceRow; hostname: string | null }): Promise<{ status: 'none' | 'pending'; cname: string | null }>;
```

Rules: the hostname must be a subdomain (at least three labels, `^[a-z0-9-]+(\.[a-z0-9-]+){2,}$`, max 253 chars), must not end in `virtuosobuild.com` or `vbsite.app`, and must not be used by another agency or by a site's custom domain (`ConflictError`). Setting a new name removes the old custom hostname and its KV entry first. `null` removes the domain and sets status `none`. The id is stored in `agencies.cf_hostname_id`. The UI shows "Add a CNAME record from `build.acme.com` to `cname.vbsite.app`". After any change, delete Redis key `wl:origins`.

`runDomainsPoll` gains a second pass: for agencies with `app_domain_status = 'pending'`: call `domains.get`; `active` → `active`, write KV `{ kind: 'agency' }` for the hostname (`cf.kv.putHost`) and delete `wl:origins`; `failed`, or pending longer than 72 hours (measured from `app_domain_updated_at`, set whenever the domain changes) → `failed` and email the agency owner.

- [ ] **Step 1: Write the failing tests**

```ts
// agency-domains.test.ts
import { expect, it } from 'vitest';
import { createCf, fakeFetch } from '@vb/cloudflare';
import { createAgencyDomains } from './agency-domains';

it('creates custom hostnames that point at the OVH origin', async () => {
  const f = fakeFetch({
    'POST https://api.cloudflare.com/client/v4/zones/zone-1/custom_hostnames': async (req) => {
      const body = await req.json();
      expect(body.custom_origin_server).toBe('app-origin.vbsite.app');
      return Response.json({ success: true, result: { id: 'ch_1', hostname: 'build.acme.com', status: 'pending', ssl: { status: 'pending_validation' } } });
    },
    'GET https://api.cloudflare.com/client/v4/zones/zone-1/custom_hostnames/ch_2': () => new Response('not found', { status: 404 }),
    'DELETE https://api.cloudflare.com/client/v4/zones/zone-1/custom_hostnames/ch_1': () => Response.json({ success: true }),
  });
  const domains = createAgencyDomains({ cf: createCf({ ...TEST_CF_CONFIG, zoneId: 'zone-1' }, f.fetch), originHost: 'app-origin.vbsite.app' });
  expect(await domains.add('build.acme.com')).toEqual({ id: 'ch_1', hostname: 'build.acme.com', status: 'pending' });
  expect(await domains.get('ch_2')).toBeNull();
  await domains.remove('ch_1');
  expect(f.calls.map((c) => c.method)).toEqual(['POST', 'GET', 'DELETE']);
});
```

`TEST_CF_CONFIG` is the config object the P3 Cloudflare client tests use.

```ts
// domain.test.ts
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createRedis, createTestDb, schema } from '@vb/db';
import { seedAgency } from '@vb/db/testing';
import { makeFakeAgencyDomains } from '@vb/agency';
import { makeFakeCf } from '@vb/cloudflare/testing';
import { ConflictError } from '../http';
import { setAgencyDomain } from './domain';

describe('setAgencyDomain', () => {
  it('adds, replaces and removes the domain', async () => {
    const db = await createTestDb();
    const domains = makeFakeAgencyDomains();
    const cf = makeFakeCf();
    const redis = createRedis('memory://');
    const ag = await seedAgency(db);
    const [ws] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, ag.workspaceId));
    const user = { id: ag.ownerId, email: 'o@x.com', name: null, emailVerified: true, role: 'user' as const };
    expect((await setAgencyDomain({ db, domains, cf, redis }, { user, agencyWorkspace: ws, hostname: 'build.acme.com' })).status).toBe('pending');
    await setAgencyDomain({ db, domains, cf, redis }, { user, agencyWorkspace: ws, hostname: 'app.acme.com' });
    expect([...domains.state.keys()]).toEqual(['app.acme.com']);
    await setAgencyDomain({ db, domains, cf, redis }, { user, agencyWorkspace: ws, hostname: null });
    expect(domains.state.size).toBe(0);
  });
  it('rejects our own domains, apex names and taken names', async () => {
    const db = await createTestDb();
    const domains = makeFakeAgencyDomains();
    const cf = makeFakeCf();
    const redis = createRedis('memory://');
    await seedAgency(db, { appDomain: 'build.acme.com' });
    const ag = await seedAgency(db);
    const [ws] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, ag.workspaceId));
    const user = { id: ag.ownerId, email: 'o@x.com', name: null, emailVerified: true, role: 'user' as const };
    await expect(setAgencyDomain({ db, domains, cf, redis }, { user, agencyWorkspace: ws, hostname: 'x.vbsite.app' })).rejects.toThrow();
    await expect(setAgencyDomain({ db, domains, cf, redis }, { user, agencyWorkspace: ws, hostname: 'acme.com' })).rejects.toThrow();
    await expect(setAgencyDomain({ db, domains, cf, redis }, { user, agencyWorkspace: ws, hostname: 'build.acme.com' })).rejects.toBeInstanceOf(ConflictError);
  });
});
```

Use the P3 Cloudflare fake under whatever name P3 gave it if it differs from `makeFakeCf`.

Extend `domains-poll.test.ts`: a pending agency domain that the fake marks active becomes `active` and gets KV `{ kind: 'agency' }`; one older than 72 hours becomes `failed`. Extend the site router test: a host whose KV entry is `{ kind: 'agency' }` is passed to `fetch(request)` unchanged, with no badge and no visit counted.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/agency exec vitest run src/agency-domains.test.ts && pnpm --filter @vb/web exec vitest run src/server/agency/domain.test.ts && pnpm --filter @vb/worker exec vitest run src/jobs/domains-poll.test.ts && pnpm --filter @vb/site-router test`
Expected: FAIL — modules missing.

- [ ] **Step 3: Implement.** Cloudflare errors other than the documented 404 cases throw `Error('cloudflare <status>: <body first 200 chars>')` (the P3 client already does this). Add the catch-all router labels to `web` in `deploy/ovh/docker-compose.yaml`:

```yaml
      traefik.http.routers.vb-agency.rule: "HostRegexp(`^.+$`)"
      traefik.http.routers.vb-agency.priority: "1"
      traefik.http.routers.vb-agency.entrypoints: "websecure"
      traefik.http.routers.vb-agency.tls: "true"
      traefik.http.routers.vb-agency.service: "vb-web"
```

- [ ] **Step 4: Run to verify they pass**

Run: same commands as Step 2.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/agency packages/cloudflare apps/site-router apps/web/src apps/worker/src packages/db deploy/ovh
git commit -m "agency: custom editor domain through Cloudflare for SaaS"
```

---

### Task 11: Client billing on the agency's connected account

**Files:**
- Create: `apps/web/src/server/agency/client-billing.ts`, `apps/web/src/app/api/agency/clients/[workspaceId]/billing/route.ts`, `apps/web/src/components/agency/client-billing-dialog.tsx`
- Modify: `apps/web/src/app/api/stripe/connect-webhook/route.ts`, `packages/email/src/templates.ts`
- Test: `apps/web/src/server/agency/client-billing.test.ts`

**Interfaces:**
- Produces:

```ts
export function startClientBilling(deps: { db: Db; stripe: StripeLike; webUrl: string }, args: { user: SessionUser; agencyWorkspace: WorkspaceRow; workspaceId: string; clientEmail: string; retailPriceCents: number; interval: 'month' | 'year' }): Promise<{ url: string }>;
export function stopClientBilling(deps, args: { user: SessionUser; agencyWorkspace: WorkspaceRow; workspaceId: string }): Promise<void>;
export function handleClientBillingEvent(deps: { db: Db; mailer: Mailer }, event: Stripe.Event): Promise<'processed' | 'ignored'>;
```

`startClientBilling`: owner only; the agency's `connect_accounts` row must have `charges_enabled` (else `ConflictError('Connect Stripe in Payments settings first.')`, and the UI links to `/settings/payments`). `retailPriceCents` between 100 and 10,000,000. Creates a Checkout Session on the connected account: `stripe.checkout.sessions.create({ mode: 'subscription', customer_email, line_items: [{ price_data: { currency: 'usd', unit_amount, recurring: { interval }, product_data: { name: `${clientWorkspaceName} website plan` } }, quantity: 1 }], subscription_data: { metadata: { vb_kind: 'client_billing', vb_client_workspace_id } }, metadata: { vb_kind: 'client_billing', vb_client_workspace_id }, success_url, cancel_url }, { stripeAccount })`. No `application_fee_percent`. Upserts `client_billing` with status `pending`. The agency sends the returned URL to the client (copy button in the dialog, and an optional "Email it to the client" that sends `templates.clientBillingLink(agencyName, url)` with `fromName`).

`handleClientBillingEvent` runs for connect webhook events whose object has `metadata.vb_kind === 'client_billing'` (the P8 route checks this first and returns early): `checkout.session.completed` → store `stripe_subscription_id`, status `active`; `customer.subscription.updated` → copy `status`; `customer.subscription.deleted` → status `canceled`, email the agency owner; `invoice.payment_failed` → email the agency owner `templates.clientPaymentFailed(clientName)`. No change to the client workspace's plan or access in any case.

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import Stripe from 'stripe';
import { eq } from 'drizzle-orm';
import { createRedis, createTestDb, newId, schema } from '@vb/db';
import { seedAgency, seedClientWorkspace } from '@vb/db/testing';
import { createMailer, readTestInbox } from '@vb/email';
import { makeFakeStripe } from '@vb/billing/test/fake-stripe';
import { ConflictError } from '../http';
import { handleClientBillingEvent, startClientBilling } from './client-billing';

async function setup(connected = true) {
  const db = await createTestDb();
  const stripe = makeFakeStripe();
  const ag = await seedAgency(db);
  const client = await seedClientWorkspace(db, { agencyId: ag.agencyId });
  if (connected) await db.insert(schema.connectAccounts).values({ workspaceId: ag.workspaceId, stripeAccountId: 'acct_ag', chargesEnabled: true, payoutsEnabled: true, detailsSubmitted: true, country: 'US', defaultCurrency: 'usd' });
  const [agencyWorkspace] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, ag.workspaceId));
  const user = { id: ag.ownerId, email: ag.ownerEmail, name: null, emailVerified: true, role: 'user' as const };
  return { db, stripe, ag, client, agencyWorkspace, user, deps: { db, stripe, webUrl: 'https://virtuosobuild.com' } };
}

describe('client billing', () => {
  it('creates a subscription checkout on the agency account with no platform fee', async () => {
    const s = await setup();
    await startClientBilling(s.deps, { user: s.user, agencyWorkspace: s.agencyWorkspace, workspaceId: s.client.workspaceId, clientEmail: 'joe@plumb.com', retailPriceCents: 9900, interval: 'month' });
    const call = s.stripe.state.calls.find((c) => c.method === 'checkout.sessions.create')!;
    expect(call.opts).toEqual({ stripeAccount: 'acct_ag' });
    expect(call.params.subscription_data).toEqual({ metadata: { vb_kind: 'client_billing', vb_client_workspace_id: s.client.workspaceId } });
    expect(JSON.stringify(call.params)).not.toContain('application_fee');
    const [row] = await s.db.select().from(schema.clientBilling).where(eq(schema.clientBilling.workspaceId, s.client.workspaceId));
    expect(row).toMatchObject({ status: 'pending', retailPriceCents: 9900, interval: 'month' });
  });
  it('needs a connected account', async () => {
    const s = await setup(false);
    await expect(startClientBilling(s.deps, { user: s.user, agencyWorkspace: s.agencyWorkspace, workspaceId: s.client.workspaceId, clientEmail: 'j@p.com', retailPriceCents: 9900, interval: 'month' }))
      .rejects.toBeInstanceOf(ConflictError);
  });
  it('never touches the client plan when the client stops paying', async () => {
    const s = await setup();
    await s.db.insert(schema.clientBilling).values({ workspaceId: s.client.workspaceId, agencyId: s.ag.agencyId, retailPriceCents: 9900, interval: 'month', stripeSubscriptionId: 'sub_c', status: 'active' });
    const redis = createRedis('memory://');
    const mailer = createMailer({ transport: 'memory', redis });
    const ev = { id: newId(), type: 'customer.subscription.deleted', data: { object: { id: 'sub_c', status: 'canceled', metadata: { vb_kind: 'client_billing', vb_client_workspace_id: s.client.workspaceId } } } } as unknown as Stripe.Event;
    expect(await handleClientBillingEvent({ db: s.db, mailer }, ev)).toBe('processed');
    const [w] = await s.db.select().from(schema.workspaces).where(eq(schema.workspaces.id, s.client.workspaceId));
    expect(w.plan).toBe('starter');
    expect((await readTestInbox(redis, s.ag.ownerEmail)).length).toBeGreaterThan(0);
  });
});
```


- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/web exec vitest run src/server/agency/client-billing.test.ts`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement** the module, route (`POST` start, `DELETE` stop → `subscriptions.cancel(id, {}, { stripeAccount })`), dialog and the connect webhook branch.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/web exec vitest run src/server/agency`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src packages/email/src
git commit -m "agency: client billing on the agency's Stripe account"
```

---

### Task 12: Handover to the client

**Files:**
- Create: `packages/agency/src/handover.ts`, `apps/web/src/server/agency/handover.ts`, `apps/web/src/app/api/agency/clients/[workspaceId]/handover/route.ts`, `apps/web/src/app/handover/[token]/page.tsx`, `apps/web/src/app/api/handover/accept/route.ts`
- Modify: `packages/email/src/templates.ts`
- Test: `packages/agency/src/handover.test.ts`, `apps/web/src/server/agency/handover.test.ts`

**Interfaces:**
- Produces:

```ts
// @vb/agency
export function createHandoverToken(): { token: string; tokenHash: string }; // 32 random bytes base64url; sha256 hex hash
export function hashHandoverToken(token: string): string;
export function applyHandover(db: Db, args: { handoverId: string; clientUserId: string; now: Date }): Promise<{ workspaceId: string; mode: HandoverMode }>;
// apps/web
export function inviteHandover(deps: { db: Db; mailer: Mailer; boss: Pick<PgBoss, 'send'>; webUrl: string }, args: { user: SessionUser; agencyWorkspace: WorkspaceRow; workspaceId: string; clientEmail: string; mode: HandoverMode; brandName: string }): Promise<{ handoverId: string }>;
export function acceptHandover(deps, args: { user: SessionUser; token: string }): Promise<{ workspaceId: string; mode: HandoverMode; needsPlan: boolean }>;
```

Rules:
- Invite: owner of the agency only; the workspace must belong to this agency; earlier `pending` handovers for the same workspace become `canceled`; `expires_at = now + 7 days`; email `templates.handoverInvite(brandName, url)` with `fromName: brandName`, link `${webUrl}/handover/<token>`.
- Accept: token hash must match a `pending` row not past `expires_at` (`expired` otherwise, set on read); `user.email` must equal `client_email` (case-insensitive) or `ForbiddenError("This invite was sent to a different email.")`.
- `applyHandover` in one transaction:
  - `transfer`: `owner_user_id = client`; delete all `workspace_members` rows; insert the client as `owner`; `agency_id = null`, `wholesale_plan = null`, `plan = 'free'`; delete the `client_billing` row (the route cancels its Stripe subscription first); `needsPlan = true` so the page sends the client to `/settings/billing` to pick a plan. Running `downgradeToFree` hooks keeps sites within Free limits until they pay.
  - `shared`: `owner_user_id = client`; the agency owner's member row becomes `editor`; insert the client as `owner`; `agency_id` and `wholesale_plan` stay; `needsPlan = false`.
  - Mark the handover `accepted`. Queue `agency.billingSync` for the agency in both cases.

- [ ] **Step 1: Write the failing tests**

```ts
// packages/agency/src/handover.test.ts
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, newId, schema } from '@vb/db';
import { seedAgency, seedClientWorkspace, seedUser } from '@vb/db/testing';
import { applyHandover, createHandoverToken, resolveWorkspaceRole } from './index';

async function setup(mode: 'transfer' | 'shared') {
  const db = await createTestDb();
  const ag = await seedAgency(db, { members: 1 });
  const { workspaceId } = await seedClientWorkspace(db, { agencyId: ag.agencyId, wholesalePlan: 'pro' });
  const client = await seedUser(db, { email: 'joe@plumb.com' });
  const { tokenHash } = createHandoverToken();
  const handoverId = newId();
  await db.insert(schema.handovers).values({ id: handoverId, agencyId: ag.agencyId, workspaceId, clientEmail: 'joe@plumb.com', mode, tokenHash, status: 'pending', expiresAt: new Date(Date.now() + 86_400_000) });
  return { db, ag, workspaceId, client, handoverId };
}

describe('applyHandover', () => {
  it('transfer removes agency access', async () => {
    const { db, ag, workspaceId, client, handoverId } = await setup('transfer');
    await applyHandover(db, { handoverId, clientUserId: client.userId, now: new Date() });
    const [w] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
    expect(w).toMatchObject({ ownerUserId: client.userId, agencyId: null, wholesalePlan: null, plan: 'free' });
    expect(await resolveWorkspaceRole(db, ag.ownerId, workspaceId)).toBeNull();
    expect(await resolveWorkspaceRole(db, ag.memberIds[0], workspaceId)).toBeNull();
    expect(await resolveWorkspaceRole(db, client.userId, workspaceId)).toEqual({ role: 'owner', via: 'member' });
  });
  it('shared keeps the agency as editor', async () => {
    const { db, ag, workspaceId, client, handoverId } = await setup('shared');
    await applyHandover(db, { handoverId, clientUserId: client.userId, now: new Date() });
    expect(await resolveWorkspaceRole(db, ag.ownerId, workspaceId)).toEqual({ role: 'editor', via: 'member' });
    expect(await resolveWorkspaceRole(db, ag.memberIds[0], workspaceId)).toEqual({ role: 'editor', via: 'agency' });
    const [w] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
    expect(w).toMatchObject({ ownerUserId: client.userId, agencyId: ag.agencyId, plan: 'pro' });
  });
  it('cannot be applied twice', async () => {
    const { db, client, handoverId } = await setup('transfer');
    await applyHandover(db, { handoverId, clientUserId: client.userId, now: new Date() });
    await expect(applyHandover(db, { handoverId, clientUserId: client.userId, now: new Date() })).rejects.toThrow(/not pending/);
  });
});
```

In `apps/web/src/server/agency/handover.test.ts`: invite emails `joe@plumb.com` with the agency name as display name and cancels an earlier pending invite; accepting with another user's session gives `ForbiddenError`; accepting after 7 days gives `ConflictError` and marks the row `expired`.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/agency exec vitest run src/handover.test.ts && pnpm --filter @vb/web exec vitest run src/server/agency/handover.test.ts`
Expected: FAIL — modules missing.

- [ ] **Step 3: Implement.** The `/handover/[token]` page shows the agency name, the workspace name, what the mode means in one sentence, and an "Accept" button. Signed-out visitors go to `/signup?next=/handover/<token>` with the email prefilled.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/agency exec vitest run && pnpm --filter @vb/web exec vitest run src/server/agency`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/agency apps/web/src packages/email/src
git commit -m "agency: hand client workspaces over by transfer or shared access"
```

---
### Task 13: Human finish — checkout and paid orders

**Files:**
- Create: `packages/agency/src/finish.ts`, `apps/web/src/server/finish.ts`, `apps/web/src/app/api/finish/checkout/route.ts`, `apps/web/src/components/finish/finish-dialog.tsx`
- Modify: `apps/web/src/app/api/stripe/webhook/route.ts` (wire `onFinishPaid`), `apps/web/src/app/(app)/p/[projectId]/page.tsx` (button), `packages/email/src/templates.ts`
- Test: `packages/agency/src/finish.test.ts`, `apps/web/src/server/finish.test.ts`

**Interfaces:**
- Produces:

```ts
// @vb/agency
export const FINISH_PACKAGES: Record<FinishPackage, { priceCents: number; businessDays: number; label: string }>; // polish 14900/2, full 49900/5
export function addBusinessDays(from: Date, days: number): Date; // skips Sat/Sun in UTC; keeps the time of day
export function finishDueAt(pkg: FinishPackage, paidAt: Date): Date;
// apps/web
export function startFinishCheckout(deps: { db: Db; stripe: StripeLike; webUrl: string }, args: { user: SessionUser; workspace: WorkspaceRow; projectId: string; package: FinishPackage; brief: string }): Promise<{ url: string; orderId: string }>;
export function markFinishPaid(deps: { db: Db; mailer: Mailer; adminEmails: string[]; now?: () => Date }, session: Stripe.Checkout.Session): Promise<void>;
```

`startFinishCheckout`: owner only; `assertCan(plan, { kind: 'feature', feature: 'humanFinish' })`; project must be in the workspace and have a current version; brief 20–2,000 characters; at most one open order per project (`ConflictError` if a row is in `pending_payment`, `paid`, `assigned`, `in_progress` or `review`, except a `pending_payment` row older than 24 hours, which is deleted). Inserts `finish_orders` with status `pending_payment`, `price_cents` from `FINISH_PACKAGES`, `due_at` = placeholder `now` (set again on payment). Checkout: `mode: 'payment'`, price by lookup key `finish_<package>`, `customer` from `ensureStripeCustomer`, `client_reference_id: workspace.id`, `metadata: { workspace_id, kind: 'finish', finish_order_id }`. Saves `stripe_checkout_session_id`.

`markFinishPaid`: finds the order by `metadata.finish_order_id`; if status is `pending_payment`, sets `paid` and `due_at = finishDueAt(pkg, now)`; emails the owner (`templates.finishPaid(dueAt)`) and admins (`templates.finishNewOrder(projectName, pkg)`). Any other status: do nothing (Stripe retries are safe).

- [ ] **Step 1: Write the failing tests**

```ts
// finish.test.ts
import { expect, it } from 'vitest';
import { addBusinessDays, finishDueAt } from './finish';

it('skips weekends', () => {
  // Thursday 2026-12-17 + 2 business days = Monday 2026-12-21, same time of day
  expect(addBusinessDays(new Date('2026-12-17T10:00:00Z'), 2).toISOString()).toBe('2026-12-21T10:00:00.000Z');
  // Saturday 2026-12-19 + 1 business day = Monday 2026-12-21
  expect(addBusinessDays(new Date('2026-12-19T09:00:00Z'), 1).toISOString()).toBe('2026-12-21T09:00:00.000Z');
});
it('uses 2 days for polish and 5 for full', () => {
  const paid = new Date('2026-12-14T12:00:00Z'); // Monday
  expect(finishDueAt('polish', paid).toISOString()).toBe('2026-12-16T12:00:00.000Z');
  expect(finishDueAt('full', paid).toISOString()).toBe('2026-12-21T12:00:00.000Z');
});
```

```ts
// apps/web/src/server/finish.test.ts
import { describe, expect, it } from 'vitest';
import Stripe from 'stripe';
import { eq } from 'drizzle-orm';
import { createRedis, createTestDb, schema } from '@vb/db';
import { seedProjectWithVersion } from '@vb/db/testing';
import { createMailer } from '@vb/email';
import { makeFakeStripe } from '@vb/billing/test/fake-stripe';
import { syncStripeCatalog } from '@vb/billing';
import { LimitError } from '@vb/shared';
import { ConflictError } from './http';
import { markFinishPaid, startFinishCheckout } from './finish';

async function setup(plan: 'free' | 'starter' = 'starter') {
  const db = await createTestDb();
  const stripe = makeFakeStripe();
  await syncStripeCatalog(stripe);
  const { userId, workspaceId, projectId } = await seedProjectWithVersion(db, { plan });
  const [workspace] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
  const user = { id: userId, email: 'o@x.com', name: null, emailVerified: true, role: 'user' as const };
  return { db, stripe, workspace, projectId, user, deps: { db, stripe, webUrl: 'https://virtuosobuild.com' } };
}
const brief = 'Make the hero bolder and fix spacing on mobile.';

describe('human finish', () => {
  it('is locked on free', async () => {
    const s = await setup('free');
    await expect(startFinishCheckout(s.deps, { user: s.user, workspace: s.workspace, projectId: s.projectId, package: 'polish', brief })).rejects.toBeInstanceOf(LimitError);
  });
  it('creates one pending order and a payment checkout', async () => {
    const s = await setup();
    const { orderId } = await startFinishCheckout(s.deps, { user: s.user, workspace: s.workspace, projectId: s.projectId, package: 'full', brief });
    const sess = s.stripe.state.checkoutSessions.at(-1)!;
    expect(sess).toMatchObject({ mode: 'payment', metadata: { kind: 'finish', finish_order_id: orderId } });
    await expect(startFinishCheckout(s.deps, { user: s.user, workspace: s.workspace, projectId: s.projectId, package: 'polish', brief })).rejects.toBeInstanceOf(ConflictError);
  });
  it('marks paid once and sets the due date', async () => {
    const s = await setup();
    const { orderId } = await startFinishCheckout(s.deps, { user: s.user, workspace: s.workspace, projectId: s.projectId, package: 'polish', brief });
    const mailer = createMailer({ transport: 'memory', redis: createRedis('memory://') });
    const now = () => new Date('2026-12-14T12:00:00Z');
    const session = { id: 'cs_x', metadata: { kind: 'finish', finish_order_id: orderId } } as unknown as Stripe.Checkout.Session;
    await markFinishPaid({ db: s.db, mailer, adminEmails: ['admin@virtuosobuild.com'], now }, session);
    await markFinishPaid({ db: s.db, mailer, adminEmails: ['admin@virtuosobuild.com'], now: () => new Date('2026-12-20T00:00:00Z') }, session);
    const [o] = await s.db.select().from(schema.finishOrders).where(eq(schema.finishOrders.id, orderId));
    expect(o).toMatchObject({ status: 'paid' });
    expect(o.dueAt.toISOString()).toBe('2026-12-16T12:00:00.000Z');
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/agency exec vitest run src/finish.test.ts && pnpm --filter @vb/web exec vitest run src/server/finish.test.ts`
Expected: FAIL — modules missing.

- [ ] **Step 3: Implement.** The editor gets a "Get a designer" button (paid plans; Free sees it with a lock and the upgrade dialog). The dialog shows both packages with price and delivery time, a brief textarea, and "Pay and send".

- [ ] **Step 4: Run to verify they pass**

Run: same as Step 2.
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/agency apps/web/src packages/email/src
git commit -m "finish: human design polish checkout and paid orders"
```

---

### Task 14: Designer studio — claim, work, deliver

**Files:**
- Modify: `apps/web/src/server/finish.ts`, `apps/web/src/app/(admin)/admin/users/page.tsx` (role toggle), `apps/web/src/server/admin.ts`
- Create: `apps/web/src/app/(app)/studio/page.tsx`, `apps/web/src/app/(app)/studio/[orderId]/page.tsx`, `apps/web/src/app/api/finish/[orderId]/claim/route.ts`, `apps/web/src/app/api/finish/[orderId]/deliver/route.ts`, `apps/web/src/app/api/admin/users/[userId]/role/route.ts`
- Test: `apps/web/src/server/finish.studio.test.ts`

**Interfaces:**
- Produces:

```ts
export function listStudioQueue(db: Db, designer: SessionUser): Promise<{ open: FinishOrderRow[]; mine: FinishOrderRow[] }>; // open = status 'paid' oldest due first; mine = designer's active orders
export function claimFinishOrder(db: Db, designer: SessionUser, orderId: string): Promise<void>;   // paid -> assigned; ConflictError if already taken
export function startFinishWork(db: Db, designer: SessionUser, orderId: string): Promise<void>;    // assigned -> in_progress
export function deliverFinishOrder(deps: { db: Db; mailer: Mailer }, designer: SessionUser, orderId: string, note: string): Promise<{ versionId: string }>;
export function setUserRole(db: Db, admin: SessionUser, userId: string, role: 'user' | 'designer'): Promise<void>; // admins cannot be changed here
```

Rules:
- Only `user.role === 'designer'` can call these (`ForbiddenError`).
- Claim uses `update … set status = 'assigned', designer_user_id = $me where id = $id and status = 'paid'` and checks the row count, so two designers clicking at once leave one winner.
- While the order is `assigned`, `in_progress` or `review`, `canAccessProject` (Task 4) lets the designer open `/p/[projectId]` and run the visual and code editors. Agent runs by a designer are charged to the workspace like any other run: the designer should use visual and code edits, which are free. The studio order page says so.
- Deliver: order must be `in_progress` and the designer must be the assignee; reads the current files with `getCurrentFiles` and saves them as a new version with `createVersion(source: 'designer', summary: 'Designer polish: ' + note.slice(0, 120))`, sets `projects.current_version_id`, sets order `done` and `delivered_version_id`, emails the owner `templates.finishDelivered(projectUrl, note)`. Owners can undo with the normal version list.
- The `review` status is for admins: an admin can move `in_progress` → `review` and back from `/admin/finish` (Task 15) when the owner complains before delivery.

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createRedis, createTestDb, schema } from '@vb/db';
import { seedDesigner, seedFinishOrder, seedProjectWithVersion } from '@vb/db/testing';
import { createMailer } from '@vb/email';
import { canAccessProject } from '@vb/agency';
import { ConflictError, ForbiddenError } from './http';
import { claimFinishOrder, deliverFinishOrder, startFinishWork } from './finish';

const asDesigner = (id: string) => ({ id, email: `${id}@d.com`, name: null, emailVerified: true, role: 'designer' as const });

async function setup() {
  const db = await createTestDb();
  const { workspaceId, projectId, userId } = await seedProjectWithVersion(db, { plan: 'pro' });
  const orderId = await seedFinishOrder(db, { workspaceId, projectId, status: 'paid', designerUserId: null });
  const a = await seedDesigner(db);
  const b = await seedDesigner(db);
  return { db, projectId, orderId, ownerId: userId, a: asDesigner(a.userId), b: asDesigner(b.userId) };
}

describe('studio', () => {
  it('lets only one designer claim an order', async () => {
    const { db, orderId, a, b } = await setup();
    const results = await Promise.allSettled([claimFinishOrder(db, a, orderId), claimFinishOrder(db, b, orderId)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((results.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason).toBeInstanceOf(ConflictError);
  });
  it('refuses normal users', async () => {
    const { db, orderId, ownerId } = await setup();
    await expect(claimFinishOrder(db, { id: ownerId, email: 'o@x.com', name: null, emailVerified: true, role: 'user' }, orderId)).rejects.toBeInstanceOf(ForbiddenError);
  });
  it('designer access ends when order is done', async () => {
    const { db, orderId, projectId, a } = await setup();
    await claimFinishOrder(db, a, orderId);
    await startFinishWork(db, a, orderId);
    expect((await canAccessProject(db, a.id, projectId)).ok).toBe(true);
    const mailer = createMailer({ transport: 'memory', redis: createRedis('memory://') });
    const { versionId } = await deliverFinishOrder({ db, mailer }, a, orderId, 'Tightened spacing and type');
    const [v] = await db.select().from(schema.projectVersions).where(eq(schema.projectVersions.id, versionId));
    expect(v).toMatchObject({ source: 'designer', summary: 'Designer polish: Tightened spacing and type' });
    expect((await canAccessProject(db, a.id, projectId)).ok).toBe(false);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/web exec vitest run src/server/finish.studio.test.ts`
Expected: FAIL — functions missing.

- [ ] **Step 3: Implement** the functions, the `/studio` pages (queue table: project, package, due in, brief; order page: brief, "Open editor", "Start work", "Deliver" with note) and the admin role toggle (`setUserRole`, admin only; it also adds a Sentry breadcrumb with the admin ID, user ID and new role).

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/web exec vitest run src/server/finish`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src
git commit -m "finish: designer studio with claim, work and deliver"
```

---

### Task 15: `finish.sla` cron and admin finish page with refunds

**Files:**
- Create: `apps/worker/src/jobs/finish-sla.ts`, `apps/web/src/app/(admin)/admin/finish/page.tsx`, `apps/web/src/app/api/admin/finish/[orderId]/route.ts`
- Modify: `apps/worker/src/jobs/index.ts`, `apps/web/src/server/finish.ts`, `packages/email/src/templates.ts`
- Test: `apps/worker/src/jobs/finish-sla.test.ts`, `apps/web/src/server/finish.admin.test.ts`

**Interfaces:**
- Produces:

```ts
export function runFinishSla(deps: WorkerDeps & { adminEmails: string[] }, now?: Date): Promise<{ late: number; alerted: number }>;
export function refundFinishOrder(deps: { db: Db; stripe: StripeLike; mailer: Mailer }, admin: SessionUser, orderId: string, reason: string): Promise<void>;
export function setFinishReview(db: Db, admin: SessionUser, orderId: string, review: boolean): Promise<void>; // in_progress <-> review
export function reassignFinishOrder(db: Db, admin: SessionUser, orderId: string, designerUserId: string | null): Promise<void>; // null puts it back to 'paid'
```

`runFinishSla` (hourly, `boss.schedule(JOBS.finishSla, '23 * * * *')`): orders with status in `paid`, `assigned`, `in_progress`, `review` and `due_at < now` are late. For each, `SET finish:sla:<orderId> 1 NX EX 86400`; if set, email admins `templates.finishLate(orderId, hoursLate)`. Also alerts once for `paid` orders unclaimed for more than 4 hours (`finish:unclaimed:<orderId>`).

`refundFinishOrder`: admin only; status must not be `done`, `refunded` or `pending_payment`; `checkout.sessions.retrieve(stripe_checkout_session_id)` → `refunds.create({ payment_intent, reason: 'requested_by_customer', metadata: { finish_order_id } })`; status `refunded`; email the owner. Designer access ends at once through Task 4's rule.

- [ ] **Step 1: Write the failing tests**

```ts
// finish-sla.test.ts
import { expect, it } from 'vitest';
import { createRedis, createTestDb } from '@vb/db';
import { seedFinishOrder, seedProjectWithVersion } from '@vb/db/testing';
import { createMailer, readTestInbox } from '@vb/email';
import { runFinishSla } from './finish-sla';

it('alerts once per late order', async () => {
  const db = await createTestDb();
  const redis = createRedis('memory://');
  const mailer = createMailer({ transport: 'memory', redis });
  const { workspaceId, projectId } = await seedProjectWithVersion(db, { plan: 'pro' });
  const now = new Date('2026-12-20T12:00:00Z');
  await seedFinishOrder(db, { workspaceId, projectId, status: 'in_progress', dueAt: new Date('2026-12-20T10:00:00Z') });
  await seedFinishOrder(db, { workspaceId, projectId: (await seedProjectWithVersion(db, { workspaceId })).projectId, status: 'done', dueAt: new Date('2026-12-19T00:00:00Z') });
  const deps = { db, redis, mailer, adminEmails: ['admin@virtuosobuild.com'] } as never;
  expect(await runFinishSla(deps, now)).toEqual({ late: 1, alerted: 1 });
  expect(await runFinishSla(deps, now)).toEqual({ late: 1, alerted: 0 });
  expect(await readTestInbox(redis, 'admin@virtuosobuild.com')).toHaveLength(1);
});
```

`finish.admin.test.ts`: refund of a `paid` order calls `refunds.create` with the session's `payment_intent` and sets `refunded`; refund of a `done` order throws `ConflictError`; a non-admin gets `ForbiddenError`; `reassignFinishOrder(…, null)` puts an `assigned` order back to `paid` with no designer.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/worker exec vitest run src/jobs/finish-sla.test.ts && pnpm --filter @vb/web exec vitest run src/server/finish.admin.test.ts`
Expected: FAIL — modules missing.

- [ ] **Step 3: Implement** the job, the functions and `/admin/finish` (table filtered by status, late rows in red, actions: reassign, review on/off, refund with a reason box).

- [ ] **Step 4: Run to verify they pass**

Run: same as Step 2.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/worker/src apps/web/src packages/email/src
git commit -m "finish: late order alerts and admin refunds"
```

---

### Task 16: Business formation referral

**Files:**
- Create: `apps/web/src/server/formation.ts`, `apps/web/src/app/(app)/business/formation/page.tsx`, `apps/web/src/app/api/formation/route.ts`, `apps/web/src/app/api/formation/[id]/go/route.ts`, `apps/web/src/app/api/partners/formation/route.ts`
- Test: `apps/web/src/server/formation.test.ts`, `apps/web/src/app/api/partners/formation/route.test.ts`

**Interfaces:**
- Produces:

```ts
export const US_STATES: readonly string[]; // 50 two-letter codes + 'DC'
export function startFormation(db: Db, args: { user: SessionUser; workspace: WorkspaceRow; businessName: string; entityType: 'llc' | 'c_corp'; state: string }): Promise<{ id: string; refCode: string }>;
export function formationRedirectUrl(db: Db, args: { user: SessionUser; workspace: WorkspaceRow; id: string; partnerUrl: string }): Promise<string>; // marks 'clicked' (from 'started'), returns `${partnerUrl}?ref=virtuosobuild&sub_id=${refCode}`
export function handleFormationPostback(db: Db, args: { secretHeader: string | null; secret: string; body: unknown }): Promise<{ status: 200 | 400 | 401; body: { ok: boolean } }>;
```

Rules: available on every plan; business name 2–80 characters; `state` in `US_STATES`; `ref_code` = 10 characters from `A-Z2-9` made with `crypto.randomInt`, retried on a unique clash. Postback body `{ ref_code: string, status: 'completed' }` (zod). Secret compared with `crypto.timingSafeEqual` on equal-length buffers (length mismatch → 401). Unknown `ref_code` → 200 `{ ok: false }` so partners do not retry forever. A row already `completed` stays as it is. After `completed`, the dashboard shows a "Next steps" card: get an EIN (link to the IRS EIN page), connect Stripe (`/settings/payments`), open Money (`/business/money`, Task 17).

The wizard page: three short steps (name, entity type with a one-line plain explanation each, state with a note that Wyoming and Delaware are common choices), then "Continue to doola". Plain disclosure under the button: "doola is our partner. We may earn a referral fee."

- [ ] **Step 1: Write the failing tests**

```ts
// formation.test.ts
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, schema } from '@vb/db';
import { seedWorkspace } from '@vb/db/testing';
import { formationRedirectUrl, handleFormationPostback, startFormation } from './formation';

async function setup() {
  const db = await createTestDb();
  const { workspaceId, ownerId } = await seedWorkspace(db, { plan: 'free' });
  const [workspace] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
  const user = { id: ownerId, email: 'o@x.com', name: null, emailVerified: true, role: 'user' as const };
  return { db, workspace, user };
}

describe('formation', () => {
  it('starts, redirects with the ref code and marks clicked', async () => {
    const { db, workspace, user } = await setup();
    const { id, refCode } = await startFormation(db, { user, workspace, businessName: 'Joe Plumbing', entityType: 'llc', state: 'WY' });
    expect(refCode).toMatch(/^[A-Z2-9]{10}$/);
    const url = await formationRedirectUrl(db, { user, workspace, id, partnerUrl: 'https://partners.doola.com/r' });
    expect(url).toBe(`https://partners.doola.com/r?ref=virtuosobuild&sub_id=${refCode}`);
    const [row] = await db.select().from(schema.formationReferrals).where(eq(schema.formationReferrals.id, id));
    expect(row.status).toBe('clicked');
  });
  it('rejects unknown states', async () => {
    const { db, workspace, user } = await setup();
    await expect(startFormation(db, { user, workspace, businessName: 'X Co', entityType: 'llc', state: 'ZZ' })).rejects.toThrow();
  });
  it('postback rejects bad secret and is idempotent', async () => {
    const { db, workspace, user } = await setup();
    const { id, refCode } = await startFormation(db, { user, workspace, businessName: 'Joe Plumbing', entityType: 'llc', state: 'WY' });
    const body = { ref_code: refCode, status: 'completed' };
    expect((await handleFormationPostback(db, { secretHeader: 'nope', secret: 's3cret-value', body })).status).toBe(401);
    expect((await handleFormationPostback(db, { secretHeader: null, secret: 's3cret-value', body })).status).toBe(401);
    let [row] = await db.select().from(schema.formationReferrals).where(eq(schema.formationReferrals.id, id));
    expect(row.status).toBe('started');
    expect(await handleFormationPostback(db, { secretHeader: 's3cret-value', secret: 's3cret-value', body })).toEqual({ status: 200, body: { ok: true } });
    expect((await handleFormationPostback(db, { secretHeader: 's3cret-value', secret: 's3cret-value', body })).status).toBe(200);
    [row] = await db.select().from(schema.formationReferrals).where(eq(schema.formationReferrals.id, id));
    expect(row.status).toBe('completed');
    expect((await handleFormationPostback(db, { secretHeader: 's3cret-value', secret: 's3cret-value', body: { ref_code: 'NOPE' } })).status).toBe(400);
  });
});
```

The route test calls the exported `POST` with `FORMATION_PARTNER_SECRET` set and checks the 401 and 200 paths end to end.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/web exec vitest run src/server/formation.test.ts src/app/api/partners`
Expected: FAIL — modules missing.

- [ ] **Step 3: Implement.** The postback route is not behind a session and is rate limited at 60 per IP per minute (`rateLimit(redis, 'partner:' + ipHash, 60, 60)`).

- [ ] **Step 4: Run to verify they pass**

Run: same as Step 2.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src
git commit -m "business: formation referral with partner postback"
```

---
### Task 17: Money — open a business account, balance and transactions

**Files:**
- Create: `apps/web/src/server/money.ts`, `apps/web/src/app/(app)/business/money/page.tsx`, `apps/web/src/app/api/money/account/route.ts`, `apps/web/src/app/api/money/transactions/route.ts`
- Modify: `apps/web/src/app/api/stripe/connect-webhook/route.ts` (handle `treasury.financial_account.features_status_updated` and `account.updated` capability changes), `apps/web/src/components/nav/app-nav.tsx` (show "Money" only when available)
- Test: `apps/web/src/server/money.test.ts`

**Interfaces:**
- Produces:

```ts
export type MoneyAvailability =
  | { ok: true; stripeAccountId: string }
  | { ok: false; reason: 'flag_off' | 'plan' | 'no_account' | 'not_ready' | 'not_us' };
export function moneyAvailability(db: Db, args: { workspace: WorkspaceRow; enabled: boolean }): Promise<MoneyAvailability>;
export function openMoneyAccount(deps: { db: Db; stripe: StripeLike; enabled: boolean }, args: { user: SessionUser; workspace: WorkspaceRow }): Promise<{ status: MoneyAccountStatus }>;
export function getMoneySummary(deps, args: { user: SessionUser; workspace: WorkspaceRow }): Promise<{ status: MoneyAccountStatus; balance: { cash: number; inboundPending: number; outboundPending: number }; routing: { accountLast4: string; routingNumber: string } | null }>;
export function listMoneyTransactions(deps, args: { user: SessionUser; workspace: WorkspaceRow; startingAfter?: string }): Promise<{ items: { id: string; amount: number; description: string; createdAt: string; status: string }[]; nextCursor: string | null }>;
```

`openMoneyAccount` steps (owner only):
1. Check, in this order, with no Stripe call before all pass: `enabled` (`MONEY_ENABLED === 'true'`) else `ConflictError('Money is not open yet.')`; `assertCan(plan, { kind: 'feature', feature: 'money' })` (402); a `connect_accounts` row else `ConflictError('Connect Stripe first.')`; `charges_enabled` else `ConflictError` "not ready"; `country === 'US'` else `ConflictError('Money is only for US businesses for now.')`.
2. If a `money_accounts` row exists, return its status (idempotent).
3. `accounts.update(acct, { capabilities: { treasury: { requested: true }, card_issuing: { requested: true } } })`.
4. `treasury.financialAccounts.create({ supported_currencies: ['usd'], features: { card_issuing: { requested: true }, deposit_insurance: { requested: true }, financial_addresses: { aba: { requested: true } }, inbound_transfers: { ach: { requested: true } }, intra_stripe_flows: { requested: true }, outbound_payments: { ach: { requested: true }, us_domestic_wire: { requested: true } }, outbound_transfers: { ach: { requested: true }, us_domestic_wire: { requested: true } } } }, { stripeAccount })`.
5. Insert `money_accounts` with status `pending` (Stripe turns features on after review). The connect webhook sets `active` when the financial account's `status` is `open` and `active_features` includes `financial_addresses.aba`, and `restricted` when `restricted_features` is non-empty.

Sending sales payouts into the account uses Stripe's setting for a financial account as the connected account's payout destination. Check the current call in the Stripe Treasury docs when building this step, then add it behind a "Send my sales here" switch on the Money page. The switch is off by default.

The Money page: availability message when not ok (each `reason` has one plain sentence and a link: plan → upgrade dialog, `no_account`/`not_ready` → `/settings/payments`, `not_us` → none); otherwise balance, routing details (last 4 only, "Show" reveals the full number after a fresh `treasury.financialAccounts.retrieve` with `expand: ['financial_addresses.aba.account_number']`), and a transactions table with "Load more".

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, schema } from '@vb/db';
import { seedWorkspace } from '@vb/db/testing';
import { makeFakeStripe } from '@vb/billing/test/fake-stripe';
import { LimitError } from '@vb/shared';
import { ConflictError } from './http';
import { moneyAvailability, openMoneyAccount } from './money';

async function setup(opts: { plan?: 'free' | 'starter'; country?: string | null; charges?: boolean } = {}) {
  const db = await createTestDb();
  const stripe = makeFakeStripe();
  const { workspaceId, ownerId } = await seedWorkspace(db, { plan: opts.plan ?? 'starter' });
  if (opts.country !== null) {
    await db.insert(schema.connectAccounts).values({ workspaceId, stripeAccountId: 'acct_1', chargesEnabled: opts.charges ?? true, payoutsEnabled: true, detailsSubmitted: true, country: opts.country ?? 'US', defaultCurrency: 'usd' });
  }
  const [workspace] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
  const user = { id: ownerId, email: 'o@x.com', name: null, emailVerified: true, role: 'user' as const };
  return { db, stripe, workspace, user };
}

describe('money', () => {
  it('reports why money is not available', async () => {
    const off = await setup();
    expect(await moneyAvailability(off.db, { workspace: off.workspace, enabled: false })).toEqual({ ok: false, reason: 'flag_off' });
    const free = await setup({ plan: 'free' });
    expect(await moneyAvailability(free.db, { workspace: free.workspace, enabled: true })).toEqual({ ok: false, reason: 'plan' });
    const none = await setup({ country: null });
    expect(await moneyAvailability(none.db, { workspace: none.workspace, enabled: true })).toEqual({ ok: false, reason: 'no_account' });
    const notReady = await setup({ charges: false });
    expect(await moneyAvailability(notReady.db, { workspace: notReady.workspace, enabled: true })).toEqual({ ok: false, reason: 'not_ready' });
  });
  it('openMoneyAccount refuses non-US accounts', async () => {
    const s = await setup({ country: 'GB' });
    await expect(openMoneyAccount({ db: s.db, stripe: s.stripe, enabled: true }, { user: s.user, workspace: s.workspace })).rejects.toBeInstanceOf(ConflictError);
    expect(s.stripe.state.calls).toHaveLength(0);
  });
  it('returns 402 on free with no stripe call', async () => {
    const s = await setup({ plan: 'free' });
    await expect(openMoneyAccount({ db: s.db, stripe: s.stripe, enabled: true }, { user: s.user, workspace: s.workspace })).rejects.toBeInstanceOf(LimitError);
    expect(s.stripe.state.calls).toHaveLength(0);
  });
  it('requests capabilities, creates one financial account on the connected account', async () => {
    const s = await setup();
    const deps = { db: s.db, stripe: s.stripe, enabled: true };
    expect(await openMoneyAccount(deps, { user: s.user, workspace: s.workspace })).toEqual({ status: 'pending' });
    expect(await openMoneyAccount(deps, { user: s.user, workspace: s.workspace })).toEqual({ status: 'pending' });
    const methods = s.stripe.state.calls.map((c) => c.method);
    expect(methods).toEqual(['accounts.update', 'treasury.financialAccounts.create']);
    expect(s.stripe.state.calls[0].params).toMatchObject({ capabilities: { treasury: { requested: true }, card_issuing: { requested: true } } });
    expect(s.stripe.state.calls[1].opts).toEqual({ stripeAccount: 'acct_1' });
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/web exec vitest run src/server/money.test.ts`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement** the module, routes (`POST /api/money/account` opens, `GET` returns the summary; `GET /api/money/transactions?after=` lists 25 at a time through `treasury.transactions.list({ financial_account, limit: 25, starting_after }, { stripeAccount })`), page, nav and webhook branch.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/web exec vitest run src/server/money.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src
git commit -m "money: open a business account on the connected account"
```

---

### Task 18: Money — virtual cards with a spending limit

**Files:**
- Modify: `apps/web/src/server/money.ts`, `apps/web/src/app/(app)/business/money/page.tsx`
- Create: `apps/web/src/app/api/money/cards/route.ts`, `apps/web/src/app/api/money/cards/[cardId]/route.ts`, `apps/web/src/components/money/new-card-dialog.tsx`
- Test: `apps/web/src/server/money.cards.test.ts`

**Interfaces:**
- Produces:

```ts
export function issueVirtualCard(deps: { db: Db; stripe: StripeLike; enabled: boolean }, args: { user: SessionUser; workspace: WorkspaceRow; cardholderName: string; billingAddress: { line1: string; city: string; state: string; postal_code: string }; spendingLimitCents: number }): Promise<{ cardId: string; last4: string }>;
export function updateCard(deps, args: { user: SessionUser; workspace: WorkspaceRow; cardId: string; spendingLimitCents?: number; status?: 'active' | 'inactive' | 'canceled' }): Promise<void>;
export function listCards(db: Db, workspaceId: string): Promise<MoneyCardRow[]>;
```

Rules: owner only; the `money_accounts` row must be `active` (`ConflictError` otherwise); at most 10 non-canceled cards per workspace (`ConflictError`); `spendingLimitCents` 100 to 1,000,000; `canceled` is final (later updates throw `ConflictError`). Issue: `issuing.cardholders.create({ type: 'company', name: cardholderName, billing: { address: { ...billingAddress, country: 'US' } }, company: {} }, { stripeAccount })`, then `issuing.cards.create({ cardholder, currency: 'usd', type: 'virtual', status: 'active', financial_account, spending_controls: { spending_limits: [{ amount: spendingLimitCents, interval: 'monthly' }] } }, { stripeAccount })`. Store `stripe_card_id`, `last4`, `cardholder_name`, `spending_limit_cents`, `status`. Full card numbers are never stored and never pass through our server: the page shows them with Stripe's Issuing Elements, using an ephemeral key made by `POST /api/money/cards/[cardId]` with `{ action: 'reveal', nonce }`. The ephemeral key route calls `ephemeralKeys.create({ issuing_card: stripe_card_id, nonce }, { apiVersion, stripeAccount })`; add `ephemeralKeys` to `StripeLike` and the fake.

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, schema } from '@vb/db';
import { seedWorkspace } from '@vb/db/testing';
import { makeFakeStripe } from '@vb/billing/test/fake-stripe';
import { ConflictError } from './http';
import { issueVirtualCard, listCards, updateCard } from './money';

const address = { line1: '1 Main St', city: 'Cheyenne', state: 'WY', postal_code: '82001' };

async function setup(accountStatus: 'active' | 'pending' = 'active') {
  const db = await createTestDb();
  const stripe = makeFakeStripe();
  const { workspaceId, ownerId } = await seedWorkspace(db, { plan: 'pro' });
  await db.insert(schema.connectAccounts).values({ workspaceId, stripeAccountId: 'acct_1', chargesEnabled: true, payoutsEnabled: true, detailsSubmitted: true, country: 'US', defaultCurrency: 'usd' });
  await db.insert(schema.moneyAccounts).values({ workspaceId, stripeFinancialAccountId: 'fa_1', status: accountStatus });
  const [workspace] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
  const user = { id: ownerId, email: 'o@x.com', name: null, emailVerified: true, role: 'user' as const };
  return { db, stripe, workspace, user, deps: { db, stripe, enabled: true } };
}

describe('virtual cards', () => {
  it('issues a virtual card tied to the financial account with a monthly limit', async () => {
    const s = await setup();
    const { cardId, last4 } = await issueVirtualCard(s.deps, { user: s.user, workspace: s.workspace, cardholderName: 'Joe Plumbing LLC', billingAddress: address, spendingLimitCents: 50000 });
    expect(last4).toMatch(/^\d{4}$/);
    const call = s.stripe.state.calls.find((c) => c.method === 'issuing.cards.create')!;
    expect(call.params).toMatchObject({ type: 'virtual', financial_account: 'fa_1', spending_controls: { spending_limits: [{ amount: 50000, interval: 'monthly' }] } });
    expect(call.opts).toEqual({ stripeAccount: 'acct_1' });
    expect((await listCards(s.db, s.workspace.id))[0]).toMatchObject({ id: cardId, spendingLimitCents: 50000, status: 'active' });
  });
  it('refuses when the account is not active or the limit is out of range', async () => {
    const pending = await setup('pending');
    await expect(issueVirtualCard(pending.deps, { user: pending.user, workspace: pending.workspace, cardholderName: 'X', billingAddress: address, spendingLimitCents: 50000 })).rejects.toBeInstanceOf(ConflictError);
    const s = await setup();
    await expect(issueVirtualCard(s.deps, { user: s.user, workspace: s.workspace, cardholderName: 'X', billingAddress: address, spendingLimitCents: 5_000_000 })).rejects.toThrow();
  });
  it('treats canceled as final', async () => {
    const s = await setup();
    const { cardId } = await issueVirtualCard(s.deps, { user: s.user, workspace: s.workspace, cardholderName: 'X', billingAddress: address, spendingLimitCents: 1000 });
    await updateCard(s.deps, { user: s.user, workspace: s.workspace, cardId, status: 'canceled' });
    await expect(updateCard(s.deps, { user: s.user, workspace: s.workspace, cardId, status: 'active' })).rejects.toBeInstanceOf(ConflictError);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/web exec vitest run src/server/money.cards.test.ts`
Expected: FAIL — functions missing.

- [ ] **Step 3: Implement.** `updateCard` calls `issuing.cards.update(id, { status, spending_controls }, { stripeAccount })` before writing the row.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/web exec vitest run src/server/money`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src packages/billing/test/fake-stripe.ts packages/billing/src/stripe/client.ts
git commit -m "money: virtual cards with monthly spending limits"
```

---

### Task 19: End to end — agency to client handover

**Files:**
- Create: `e2e/agency.spec.ts`
- Modify: `apps/web/src/app/api/test/*` (non-production test helpers from P0–P2: add `POST /api/test/set-plan` `{ email, plan }` if P2 did not already add it)

The test runs with `AGENT_MODEL=fake`, `EMAIL_TRANSPORT=memory`, Stripe and agency domain fakes switched on by `VB_FAKE_STRIPE=1` and `VB_FAKE_AGENCY_DOMAINS=1` (non-production only; `getDeps()` refuses them when `NODE_ENV === 'production'`).

- [ ] **Step 1: Write the test**

```ts
import { expect, test } from '@playwright/test';
import { signUpAndVerify, readInbox, setPlan } from './helpers';

test('agency creates a client, builds, brands and hands over', async ({ page, browser }) => {
  const agencyEmail = `agency-${Date.now()}@example.com`;
  await signUpAndVerify(page, agencyEmail);
  await setPlan(page, agencyEmail, 'agency');

  await page.goto('/agency/settings');
  await page.getByLabel('Brand name').fill('Acme Studio');
  await page.getByLabel('Primary color').fill('#0f766e');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved')).toBeVisible();

  await page.goto('/agency/clients');
  await page.getByRole('button', { name: 'New client' }).click();
  await page.getByLabel('Client name').fill('Joe Plumbing');
  await page.getByLabel('Plan').selectOption('pro');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('row', { name: /Joe Plumbing/ })).toBeVisible();
  await expect(page.getByText('1 of 50 client workspaces')).toBeVisible();

  await page.getByRole('row', { name: /Joe Plumbing/ }).getByRole('button', { name: 'Open' }).click();
  await expect(page.getByTestId('workspace-switcher')).toContainText('Joe Plumbing');
  await expect(page.getByTestId('brand-name')).toHaveText('Acme Studio');

  const clientEmail = `joe-${Date.now()}@example.com`;
  await page.goto('/agency/clients');
  await page.getByRole('row', { name: /Joe Plumbing/ }).getByRole('button', { name: 'Hand over' }).click();
  await page.getByLabel('Client email').fill(clientEmail);
  await page.getByLabel('Keep editing access').check(); // shared
  await page.getByRole('button', { name: 'Send invite' }).click();

  const mail = (await readInbox(page, clientEmail)).find((m) => m.subject.includes('Acme Studio'))!;
  const link = /href="([^"]+\/handover\/[^"]+)"/.exec(mail.html)![1];
  const client = await (await browser.newContext()).newPage();
  await signUpAndVerify(client, clientEmail);
  await client.goto(link);
  await client.getByRole('button', { name: 'Accept' }).click();
  await expect(client.getByTestId('workspace-switcher')).toContainText('Joe Plumbing');
  await expect(client.getByTestId('brand-name')).toHaveText('Acme Studio');
});
```

`signUpAndVerify`, `readInbox` and `setPlan` live in `e2e/helpers.ts` (P0 and P2 added the first two; add `setPlan` if missing).

- [ ] **Step 2: Run it**

Run: `pnpm --filter @vb/e2e exec playwright test --trace off agency.spec.ts`
Expected: PASS. If it fails, fix the app code it points at, not the test's expectations.

- [ ] **Step 3: Commit**

```bash
git add e2e apps/web/src/app/api/test
git commit -m "e2e: agency client workspace and handover"
```

---

## Phase exit check

- [ ] Run: `pnpm turbo typecheck test build`
  Expected: all green, including every Phase 0–8 test.
- [ ] Run: `pnpm --filter @vb/e2e exec playwright test --trace off agency.spec.ts`
  Expected: PASS.
- [ ] Run: `pnpm --filter @vb/billing stripe:sync` against the Stripe test account.
  Expected: JSON shows the 7 new lookup keys in `created` and the 7 old ones in `unchanged`.
- [ ] Manual (Stripe test mode): subscribe a workspace to Agency yearly, create three client workspaces (starter, pro, pro), and confirm the agency customer has a second monthly subscription with `wholesale_starter_month` × 1 and `wholesale_pro_month` × 2.
- [ ] Manual: add `build.<your test domain>` as the editor domain, add the CNAME, wait for `active`, sign in on that domain and see the agency brand. Emails from that workspace show the agency name as sender.
- [ ] Manual: buy a `polish` finish as the client, claim it as a designer from `/studio`, edit, deliver, and confirm the owner sees a `designer` version. Refund a second order from `/admin/finish`.
- [ ] Manual: start a formation, follow the redirect, then send a postback with `curl` and the shared secret; the dashboard shows "Next steps".
- [ ] Manual (only if Stripe Treasury and Issuing are approved on the platform): with `MONEY_ENABLED=true`, open Money on a US test connected account, wait for `active`, issue a virtual card with a $500 limit, and see it in the list. If approval is not in yet, ship with `MONEY_ENABLED=false` (spec 25.12).
