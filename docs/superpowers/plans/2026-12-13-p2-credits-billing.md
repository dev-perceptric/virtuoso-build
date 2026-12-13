# Phase 2: Credits and Billing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every AI message costs credits from expiring buckets, every plan limit is enforced in one place, and workspaces can subscribe, top up, manage billing and downgrade through Stripe.

**Architecture:** All plan numbers and credit logic live in `@vb/billing` (pure config + DB functions on `@vb/db`). `apps/agent` charges and refunds through a `CreditGate` built on `spendCredits`/`refundCredits`. `apps/web` owns Stripe routes, the webhook, the upgrade dialog, the usage page and the admin economics page. `apps/worker` runs the `credits.grant`, `credits.expire` and `ai.spendAlarm` crons.

**Tech Stack:** TypeScript (strict), Drizzle ORM on Postgres 17 (PGlite in tests), `stripe` Node SDK, pg-boss, ioredis (`ioredis-mock` via `memory://`), Next.js 16 App Router, shadcn/ui, Monaco (`@monaco-editor/react`), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-13-virtuosobuild-design.md` (sections 3, 7.2, 7.5, 8.1, 8.3, 8.10, 14, 18)

## Global Constraints

- Plan numbers exist only in `packages/billing/src/plans.ts`; model IDs, credits per message, effort, task budget and max turns only in `MODEL_TIERS` in the same package.
- `PlanId` = `'free' | 'starter' | 'pro' | 'business'`; `ModelTier` = `'fast' | 'smart' | 'max'` (from `@vb/shared`).
- Prices (USD/mo): monthly 0 / 15 / 39 / 89; yearly-per-month 0 / 12 / 32 / 74. Monthly credits 30 / 250 / 750 / 2,000. Daily cap: free 5, others none.
- Credits per message: `fast` 1, `smart` 8, `max` 16. Models: `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`.
- Token prices (USD per million, input / output / cache read): Haiku 5.5 0.10 / 0.50 / 0.01; Sonnet 5.5 2.00 / 10.00 / 0.10; Opus 5.5 4.00 / 20.00 / 0.20. Cache writes = 1.25x input. Store cost as integer micro-dollars.
- Spend order: buckets that expire first, then buckets with no expiry (top-ups). Unused monthly credits never roll over.
- Top-up: 100 credits for $10, lookup key `topup_100`, never expires, Starter and up.
- Stripe lookup keys: `starter_month`, `starter_year`, `pro_month`, `pro_year`, `business_month`, `business_year`, `topup_100`.
- Webhook idempotency through `stripe_events` (primary key = Stripe event ID).
- Limit errors are `LimitError` from `@vb/shared`; `jsonError` maps them to HTTP 402 with `ApiErrorBody` including `requiredPlan`.
- No test calls real Stripe or real Anthropic. All DB tests use `createTestDb()`.
- All money in integer cents; all IDs from `newId()` (UUIDv7).

## Review Focus

1. **Two runs started at the same moment with 1 credit left** — exactly one succeeds, the other gets `credits_exhausted`; the balance never goes negative. Test: `spendCredits concurrent spends never overdraw` in Task 5.
2. **The same Stripe event delivered twice (Stripe retries)** — credits are granted once, not twice. Test: `invoice.paid delivered twice grants once` in Task 9.
3. **Refund after the bucket it came from has expired** — the user still gets the credits back in a short-lived `bonus` bucket instead of losing them. Test: `refundCredits into expired bucket creates bonus bucket` in Task 5.
4. **Free user's daily cap counted across UTC midnight** — spends before 00:00 UTC do not count toward the next day; refunded runs do not count toward the cap. Tests: `daily cap resets at UTC midnight`, `refunded spend does not count toward daily cap` in Task 5.
5. **Subscription deleted while the workspace has live top-up credits** — downgrade keeps the `topup` bucket, keeps the newest live site, and disables extra editors. Test: `downgradeToFree keeps topups and newest site` in Task 10.

---

## File Structure

```
packages/billing/
  package.json                    deps: @vb/db, @vb/shared, stripe, drizzle-orm
  src/index.ts                    re-exports everything below
  src/plans.ts                    PLANS, PlanLimits, pricePerCreditCents()
  src/model-tiers.ts              MODEL_TIERS
  src/model-prices.ts             MODEL_PRICES, costUsdMicros()
  src/gating.ts                   assertCan(), PlanCheck
  src/credits/buckets.ts          grantCredits(), getBalance(), expireBuckets()
  src/credits/spend.ts            spendCredits(), refundCredits()
  src/credits/daily.ts            startOfUtcDay(), dailySpent()
  src/stripe/lookup-keys.ts       LOOKUP_KEYS, parseLookupKey()
  src/stripe/client.ts            StripeLike type, createStripe()
  src/stripe/sync.ts              syncStripeCatalog()
  src/stripe/webhook.ts           handleStripeEvent()
  src/downgrade.ts                downgradeToFree(), DowngradeHooks
  src/economics.ts                getEconomics()
  src/spend-alarm.ts              checkSpend()
  scripts/sync-stripe.ts          CLI wrapper around syncStripeCatalog
packages/db/src/testing.ts        + seedRun() (seedWorkspace already exists from Phase 0)
packages/db/src/schema/credits.ts credit_buckets, credit_ledger, integration_usage, stripe_events
packages/db/src/schema/workspaces.ts   + workspace_members.disabled_at
apps/agent/src/credits/billing-gate.ts createBillingCreditGate()
apps/agent/src/routes/runs.ts          (modify) tier gating + kill switch
apps/web/src/app/api/billing/checkout/route.ts
apps/web/src/app/api/billing/topup/route.ts
apps/web/src/app/api/billing/portal/route.ts
apps/web/src/app/api/stripe/webhook/route.ts
apps/web/src/app/api/projects/[projectId]/files/route.ts      PUT save code
apps/web/src/app/api/admin/kill-switch/route.ts               DELETE clears kill:free-runs
apps/web/src/lib/api-client.ts          apiFetch() + LimitError event bus
apps/web/src/components/billing/upgrade-dialog.tsx
apps/web/src/components/billing/limit-copy.ts   LIMIT_COPY
apps/web/src/components/editor/code-view.tsx    (modify) editable when allowed
apps/web/src/app/(app)/settings/billing/page.tsx
apps/web/src/app/(admin)/admin/economics/page.tsx
apps/worker/src/jobs/credits-grant.ts
apps/worker/src/jobs/credits-expire.ts
apps/worker/src/jobs/ai-spend-alarm.ts
apps/worker/src/jobs/index.ts           (modify) register + schedule
```

---

### Task 1: Plans, model tiers and model prices

**Files:**
- Create: `packages/billing/src/plans.ts`
- Modify: `packages/billing/src/index.ts` (export plans). `packages/billing` with `model-tiers.ts`, `model-prices.ts`, `MODEL_TIERS`, `MODEL_PRICES` and `costUsdMicros` already exists from Phase 1 Task 2 — keep those files and their tests; only add what is missing.
- Test: `packages/billing/src/plans.test.ts`

**Interfaces:**
- Consumes: `PlanId`, `ModelTier` from `@vb/shared`.
- Produces:

```ts
export type PlanLimits = {
  monthlyCredits: number;
  dailyCreditCap: number | null;
  modelTiers: readonly ModelTier[];
  maxProjects: number | null;          // null = unlimited
  maxPublishedSites: number;
  customDomains: boolean;              // 1 per site when true
  badge: boolean;
  bandwidthGb: number;
  maxEditors: number;
  maxAppRecords: number;
  appStorageMb: number;
  integrationCallsPerMonth: number;
  codeEdit: boolean;
  githubExport: boolean;
  canBuyTopups: boolean;
  sitesSleep: boolean;
  restrictedCsp: boolean;
};
export const PLANS: Record<PlanId, PlanLimits & { id: PlanId; name: string; priceMonthCents: number; priceYearPerMonthCents: number }>;
export const PLAN_ORDER: readonly PlanId[]; // ['free','starter','pro','business']
export function pricePerCreditCents(plan: PlanId, interval: 'month' | 'year'): number; // price / monthlyCredits; 0 for free
export const MODEL_TIERS: Record<ModelTier, { model: string; credits: number; effort: 'low' | 'medium' | 'high'; taskBudget: number; maxTurns: number }>;
export const MODEL_PRICES: Record<string, { inputPerM: number; outputPerM: number; cacheReadPerM: number }>; // USD
export function costUsdMicros(model: string, usage: { input: number; output: number; cacheRead: number; cacheWrite: number }): number; // throws on unknown model
```

- [ ] **Step 1: Scaffold the package**

`package.json` name `@vb/billing`, `"type": "module"`, `"main": "src/index.ts"`, scripts `test: vitest run`, `typecheck: tsc --noEmit`. Dependencies: `@vb/db`, `@vb/shared`, `drizzle-orm`, `stripe`. Dev: `vitest`, `@vb/config`. `tsconfig.json` extends `@vb/config/tsconfig.node.json`.

- [ ] **Step 2: Write the failing tests**

```ts
// packages/billing/src/plans.test.ts
import { describe, expect, it } from 'vitest';
import { PLANS, PLAN_ORDER, pricePerCreditCents, MODEL_TIERS } from './index';

describe('PLANS', () => {
  it('matches spec table 3.1', () => {
    expect(PLAN_ORDER).toEqual(['free', 'starter', 'pro', 'business']);
    expect(PLAN_ORDER.map((p) => PLANS[p].priceMonthCents)).toEqual([0, 1500, 3900, 8900]);
    expect(PLAN_ORDER.map((p) => PLANS[p].priceYearPerMonthCents)).toEqual([0, 1200, 3200, 7400]);
    expect(PLAN_ORDER.map((p) => PLANS[p].monthlyCredits)).toEqual([30, 250, 750, 2000]);
    expect(PLAN_ORDER.map((p) => PLANS[p].dailyCreditCap)).toEqual([5, null, null, null]);
    expect(PLANS.free.modelTiers).toEqual(['fast']);
    expect(PLANS.starter.modelTiers).toEqual(['fast', 'smart']);
    expect(PLANS.pro.modelTiers).toEqual(['fast', 'smart', 'max']);
    expect(PLAN_ORDER.map((p) => PLANS[p].maxProjects)).toEqual([3, null, null, null]);
    expect(PLAN_ORDER.map((p) => PLANS[p].maxPublishedSites)).toEqual([1, 5, 20, 50]);
    expect(PLAN_ORDER.map((p) => PLANS[p].maxEditors)).toEqual([1, 1, 3, 10]);
    expect(PLAN_ORDER.map((p) => PLANS[p].bandwidthGb)).toEqual([2, 50, 150, 400]);
    expect(PLAN_ORDER.map((p) => PLANS[p].maxAppRecords)).toEqual([500, 10_000, 100_000, 500_000]);
    expect(PLAN_ORDER.map((p) => PLANS[p].appStorageMb)).toEqual([100, 2048, 20480, 102400]);
    expect(PLAN_ORDER.map((p) => PLANS[p].integrationCallsPerMonth)).toEqual([50, 1000, 10_000, 40_000]);
    expect(PLAN_ORDER.map((p) => PLANS[p].badge)).toEqual([true, false, false, false]);
    expect(PLAN_ORDER.map((p) => PLANS[p].customDomains)).toEqual([false, true, true, true]);
    expect(PLAN_ORDER.map((p) => PLANS[p].codeEdit)).toEqual([false, true, true, true]);
    expect(PLAN_ORDER.map((p) => PLANS[p].githubExport)).toEqual([false, false, true, true]);
    expect(PLAN_ORDER.map((p) => PLANS[p].canBuyTopups)).toEqual([false, true, true, true]);
    expect(PLAN_ORDER.map((p) => PLANS[p].sitesSleep)).toEqual([true, false, false, false]);
    expect(PLAN_ORDER.map((p) => PLANS[p].restrictedCsp)).toEqual([true, false, false, false]);
  });

  it('prices a starter credit at 6 cents monthly', () => {
    expect(pricePerCreditCents('starter', 'month')).toBe(6);
    expect(pricePerCreditCents('free', 'month')).toBe(0);
  });

  it('matches spec table 3.2', () => {
    expect(MODEL_TIERS.fast).toEqual({ model: 'claude-haiku-5-5', credits: 1, effort: 'medium', taskBudget: 60_000, maxTurns: 25 });
    expect(MODEL_TIERS.smart).toEqual({ model: 'claude-sonnet-5-5', credits: 8, effort: 'medium', taskBudget: 80_000, maxTurns: 25 });
    expect(MODEL_TIERS.max).toEqual({ model: 'claude-opus-5-5', credits: 16, effort: 'medium', taskBudget: 80_000, maxTurns: 25 });
  });
});
```

`packages/billing/src/model-prices.test.ts` already exists from Phase 1 Task 2 and covers `costUsdMicros`. Do not add cost cases here.

- [ ] **Step 3: Run to verify they fail**

Run: `pnpm --filter @vb/billing exec vitest run src/plans.test.ts`
Expected: FAIL — `Cannot find module './index'` / exports missing.

- [ ] **Step 4: Implement `plans.ts`, `model-tiers.ts`, `model-prices.ts`, `index.ts`**

`appStorageMb` uses 1024 per GB. `costUsdMicros` keeps its Phase 1 behavior (`Math.round`); do not change it. `pricePerCreditCents` uses `priceMonthCents` or `priceYearPerMonthCents` divided by `monthlyCredits`, `Math.round`.

- [ ] **Step 5: Run to verify they pass**

Run: `pnpm --filter @vb/billing exec vitest run src/plans.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 6: Commit**

```bash
git add packages/billing pnpm-lock.yaml
git commit -m "billing: add plans, model tiers and model prices"
```

---

### Task 2: Plan gating with `assertCan`

**Files:**
- Create: `packages/billing/src/gating.ts`
- Test: `packages/billing/src/gating.test.ts`

**Interfaces:**
- Consumes: `PLANS`, `PLAN_ORDER` (Task 1); `LimitError`, `LimitCode`, `PlanId`, `ModelTier` from `@vb/shared`.
- Produces: `export type PlanCheck` (exactly spec 8.3) and `export function assertCan(plan: PlanId, check: PlanCheck): void`; also `export function cheapestPlanWhere(pred: (p: PlanLimits) => boolean): PlanId | null` used for `requiredPlan`.

| Check | Fails when | LimitCode |
|---|---|---|
| `modelTier` | tier not in `modelTiers` | `model_tier_locked` |
| `projectCount` | `maxProjects !== null && current >= maxProjects` | `project_limit` |
| `siteCount` | `current >= maxPublishedSites` | `site_limit` |
| `customDomain` | `!customDomains` | `custom_domain_locked` |
| `codeEdit` | `!codeEdit` | `code_edit_locked` |
| `githubExport` | `!githubExport` | `github_export_locked` |
| `editorCount` | `current >= maxEditors` | `editor_limit` |

`requiredPlan` = the first plan in `PLAN_ORDER` above `plan` that passes the same check, or `null` if none does.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest';
import { LimitError } from '@vb/shared';
import { assertCan } from './gating';

const err = (fn: () => void) => { try { fn(); } catch (e) { return e as LimitError; } throw new Error('did not throw'); };

describe('assertCan', () => {
  it('locks smart on free and names starter', () => {
    const e = err(() => assertCan('free', { kind: 'modelTier', tier: 'smart' }));
    expect(e).toBeInstanceOf(LimitError);
    expect(e.code).toBe('model_tier_locked');
    expect(e.requiredPlan).toBe('starter');
  });
  it('locks max on starter and names pro', () => {
    expect(err(() => assertCan('starter', { kind: 'modelTier', tier: 'max' })).requiredPlan).toBe('pro');
  });
  it('allows fast everywhere', () => {
    for (const p of ['free', 'starter', 'pro', 'business'] as const) assertCan(p, { kind: 'modelTier', tier: 'fast' });
  });
  it('limits free to 3 projects', () => {
    assertCan('free', { kind: 'projectCount', current: 2 });
    expect(err(() => assertCan('free', { kind: 'projectCount', current: 3 })).code).toBe('project_limit');
    assertCan('starter', { kind: 'projectCount', current: 10_000 });
  });
  it('limits sites by plan', () => {
    expect(err(() => assertCan('starter', { kind: 'siteCount', current: 5 })).requiredPlan).toBe('pro');
    expect(err(() => assertCan('business', { kind: 'siteCount', current: 50 })).requiredPlan).toBeNull();
  });
  it('gates code edit, custom domain, github export, editors', () => {
    expect(err(() => assertCan('free', { kind: 'codeEdit' })).code).toBe('code_edit_locked');
    expect(err(() => assertCan('free', { kind: 'customDomain' })).requiredPlan).toBe('starter');
    expect(err(() => assertCan('starter', { kind: 'githubExport' })).requiredPlan).toBe('pro');
    expect(err(() => assertCan('pro', { kind: 'editorCount', current: 3 })).requiredPlan).toBe('business');
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @vb/billing exec vitest run src/gating.test.ts`
Expected: FAIL — `assertCan` not exported.

- [ ] **Step 3: Implement `assertCan` and `cheapestPlanWhere` in `gating.ts`**, export from `index.ts`. Messages are plain sentences, e.g. `"The Smart model needs the Starter plan."`

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @vb/billing exec vitest run src/gating.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/billing/src/gating.ts packages/billing/src/gating.test.ts packages/billing/src/index.ts
git commit -m "billing: add plan gating with assertCan"
```

---

### Task 3: Credit tables and `workspace_members.disabled_at`

**Files:**
- Create: `packages/db/src/schema/credits.ts`
- Modify: `packages/db/src/schema/workspaces.ts` (add `disabledAt`), `packages/db/src/schema/index.ts` (export credits)
- Create: migration `packages/db/drizzle/<generated>_credits.sql`
- Modify: `packages/db/src/testing.ts` (add `seedRun`; `seedWorkspace` exists from Phase 0)
- Test: `packages/db/src/schema/credits.test.ts`

**Interfaces:**
- Consumes: `createTestDb`, `newId`, `schema` from `@vb/db`.
- Produces (Drizzle table objects in `schema`): `creditBuckets`, `creditLedger`, `integrationUsage`, `stripeEvents` with columns exactly as spec 7.5 (camelCase in TS, snake_case in SQL). `workspaceMembers.disabledAt` (`timestamptz null`).
  - `credit_buckets`: check constraint `credit_buckets_remaining_nonneg` (`remaining >= 0`); index (`workspace_id`, `expires_at`).
  - `credit_ledger`: index (`workspace_id`, `created_at`), index (`ref_id`).
  - Text unions typed with `.$type<'monthly' | 'topup' | 'bonus'>()` and `.$type<'grant' | 'agent_message' | 'refund' | 'expire' | 'admin' | 'topup'>()`.
- Test helper (used by all later tasks):

```ts
// packages/db/src/testing.ts — seedWorkspace is from Phase 0 (spec 21.1); this task adds seedRun
export function seedWorkspace(db: Db, opts?: { plan?: PlanId; billingInterval?: 'month' | 'year' | null; members?: number }): Promise<{ workspaceId: string; ownerId: string; memberIds: string[] }>;
export function seedRun(db: Db, opts: { workspaceId: string; tier: ModelTier; costUsdMicros: number; creditsCharged: number; creditsRefunded?: number; startedAt?: Date }): Promise<string>; // inserts user, project, chat message, agent_runs row
```

- [ ] **Step 1: Write the failing test**

```ts
// packages/db/src/schema/credits.test.ts
import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createTestDb, schema, newId } from '../index';

describe('credit tables', () => {
  it('rejects a negative remaining balance', async () => {
    const db = await createTestDb();
    const wid = newId();
    await db.execute(sql`insert into "user"(id, name, email, email_verified, created_at, updated_at) values ('u1','U','u@x.com', true, now(), now())`);
    await db.insert(schema.workspaces).values({ id: wid, name: 'W', slug: 'w', ownerUserId: 'u1', nextCreditGrantAt: new Date() });
    await expect(db.insert(schema.creditBuckets).values({ id: newId(), workspaceId: wid, kind: 'monthly', granted: 5, remaining: -1, expiresAt: null, sourceRef: null }))
      .rejects.toThrow(/credit_buckets_remaining_nonneg/);
  });
  it('makes stripe event ids unique', async () => {
    const db = await createTestDb();
    await db.insert(schema.stripeEvents).values({ id: 'evt_1', type: 'invoice.paid', processedAt: new Date() });
    await expect(db.insert(schema.stripeEvents).values({ id: 'evt_1', type: 'invoice.paid', processedAt: new Date() })).rejects.toThrow();
  });
  it('adds disabled_at to workspace_members', async () => {
    const db = await createTestDb();
    const cols = await db.execute(sql`select column_name from information_schema.columns where table_name = 'workspace_members'`);
    expect(cols.rows.map((r: any) => r.column_name)).toContain('disabled_at');
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @vb/db exec vitest run src/schema/credits.test.ts`
Expected: FAIL — `schema.creditBuckets` undefined.

- [ ] **Step 3: Add the schema, then generate the migration**

Run: `pnpm --filter @vb/db generate --name credits`
Expected: a new SQL file under `packages/db/drizzle/` creating 4 tables and `ALTER TABLE "workspace_members" ADD COLUMN "disabled_at"`.

- [ ] **Step 4: Add `seedRun` to `packages/db/src/testing.ts`** (raw inserts through `schema`). If Phase 0's `seedWorkspace` lacks the `billingInterval` or `members` options, add them there.

- [ ] **Step 5: Run to verify it passes**

Run: `pnpm --filter @vb/db exec vitest run src/schema/credits.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add packages/db/src/schema packages/db/drizzle packages/db/src/testing.ts
git commit -m "db: add credit buckets, ledger, integration usage, stripe events"
```

---

### Task 4: Grant credits and read the balance

**Files:**
- Create: `packages/billing/src/credits/buckets.ts`
- Test: `packages/billing/src/credits/buckets.test.ts`

**Interfaces:**
- Consumes: `schema.creditBuckets`, `schema.creditLedger` (Task 3); `seedWorkspace` (Task 3).
- Produces (spec 8.3, exact):
  - `grantCredits(db, { workspaceId, kind, amount, expiresAt, sourceRef }): Promise<string>` — inserts the bucket (`granted = remaining = amount`) and one ledger row (`delta = +amount`, `reason = kind === 'topup' ? 'topup' : kind === 'bonus' ? 'admin' : 'grant'`, `ref_id = sourceRef`). Throws if `amount <= 0`. If `sourceRef` is non-null and a bucket with the same `workspace_id` + `source_ref` + `kind` exists, returns that bucket's ID without inserting (second idempotency layer for webhooks).
  - `getBalance(db, workspaceId, now = new Date())` — sums `remaining` of buckets where `expires_at is null or expires_at > now`.
  - `expireBuckets(db, now = new Date()): Promise<number>` — for buckets with `expires_at <= now and remaining > 0`: ledger row `delta = -remaining`, `reason = 'expire'`, `ref_id = bucket.id`; set `remaining = 0`. Returns the count of buckets expired. One transaction per bucket.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest';
import { createTestDb, schema } from '@vb/db';
import { eq } from 'drizzle-orm';
import { grantCredits, getBalance, expireBuckets } from '../index';
import { seedWorkspace } from '@vb/db/testing';

const day = (n: number) => new Date(Date.UTC(2026, 11, n));

describe('buckets', () => {
  it('sums live buckets by kind', async () => {
    const db = await createTestDb();
    const { workspaceId } = await seedWorkspace(db);
    await grantCredits(db, { workspaceId, kind: 'monthly', amount: 30, expiresAt: day(31), sourceRef: null });
    await grantCredits(db, { workspaceId, kind: 'topup', amount: 100, expiresAt: null, sourceRef: 'cs_1' });
    await grantCredits(db, { workspaceId, kind: 'bonus', amount: 5, expiresAt: day(2), sourceRef: null });
    expect(await getBalance(db, workspaceId, day(10))).toEqual({ total: 130, byKind: { monthly: 30, topup: 100, bonus: 0 } });
  });
  it('is idempotent on sourceRef', async () => {
    const db = await createTestDb();
    const { workspaceId } = await seedWorkspace(db);
    const a = await grantCredits(db, { workspaceId, kind: 'monthly', amount: 250, expiresAt: day(31), sourceRef: 'in_1' });
    const b = await grantCredits(db, { workspaceId, kind: 'monthly', amount: 250, expiresAt: day(31), sourceRef: 'in_1' });
    expect(b).toBe(a);
    expect((await getBalance(db, workspaceId, day(1))).total).toBe(250);
  });
  it('rejects zero and negative grants', async () => {
    const db = await createTestDb();
    const { workspaceId } = await seedWorkspace(db);
    await expect(grantCredits(db, { workspaceId, kind: 'bonus', amount: 0, expiresAt: null, sourceRef: null })).rejects.toThrow();
  });
  it('expires buckets and writes ledger rows', async () => {
    const db = await createTestDb();
    const { workspaceId } = await seedWorkspace(db);
    await grantCredits(db, { workspaceId, kind: 'monthly', amount: 30, expiresAt: day(5), sourceRef: null });
    expect(await expireBuckets(db, day(6))).toBe(1);
    expect(await expireBuckets(db, day(6))).toBe(0);
    const ledger = await db.select().from(schema.creditLedger).where(eq(schema.creditLedger.reason, 'expire'));
    expect(ledger.map((r) => r.delta)).toEqual([-30]);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @vb/billing exec vitest run src/credits/buckets.test.ts`
Expected: FAIL — functions not exported.

- [ ] **Step 3: Implement `buckets.ts`** and export from `index.ts`.

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @vb/billing exec vitest run src/credits/buckets.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/billing/src/credits/buckets.ts packages/billing/src/credits/buckets.test.ts packages/billing/src/index.ts
git commit -m "billing: grant, expire and read credit buckets"
```

---

### Task 5: Spend and refund credits

**Files:**
- Create: `packages/billing/src/credits/spend.ts`, `packages/billing/src/credits/daily.ts`
- Test: `packages/billing/src/credits/spend.test.ts`

**Interfaces:**
- Consumes: Task 3 tables, Task 4 `grantCredits`/`getBalance`, `PLANS`, `LimitError`.
- Produces (spec 8.3, exact):
  - `spendCredits(db, { workspaceId, amount, reason: 'agent_message', refId, plan, now? }): Promise<void>` — throws `LimitError('daily_cap_reached', 'starter', …)` or `LimitError('credits_exhausted', <next plan or null>, …)`. For `credits_exhausted`, `requiredPlan` is `'starter'` on free and `null` on paid plans (paid users are shown top-ups).
  - `refundCredits(db, { workspaceId, refId, amount }): Promise<void>`.
  - `startOfUtcDay(now: Date): Date`; `dailySpent(tx, workspaceId, now): Promise<number>`.

**Spend algorithm (all inside one transaction):**

```
1. SELECT id FROM workspaces WHERE id = $wid FOR UPDATE        -- serializes spends per workspace
2. cap = PLANS[plan].dailyCreditCap
   if cap !== null:
     spentToday = -(SUM(delta) over credit_ledger rows for $wid
                    where reason IN ('agent_message','refund') and created_at >= startOfUtcDay(now))
     if spentToday + amount > cap -> throw daily_cap_reached
3. buckets = SELECT * FROM credit_buckets
             WHERE workspace_id = $wid AND remaining > 0
               AND (expires_at IS NULL OR expires_at > now)
             ORDER BY (expires_at IS NULL) ASC, expires_at ASC, created_at ASC
             FOR UPDATE
4. if SUM(buckets.remaining) < amount -> throw credits_exhausted
5. left = amount
   for b in buckets while left > 0:
     take = min(b.remaining, left)
     UPDATE credit_buckets SET remaining = remaining - take WHERE id = b.id
     INSERT credit_ledger (workspace_id, bucket_id=b.id, delta=-take, reason='agent_message', ref_id=refId)
     left -= take
```

**Refund algorithm (one transaction, same workspace lock):**

```
spent    = ledger rows where ref_id = refId and reason = 'agent_message'   (per bucket)
refunded = SUM(delta) of ledger rows where ref_id = refId and reason = 'refund'
toReturn = min(amount, -SUM(spent.delta) - refunded); if toReturn <= 0 return   -- idempotent, never over-refunds
walk spent rows in reverse creation order, returning up to each row's |delta|:
  if bucket.expires_at is null or > now: UPDATE remaining += part; ledger (bucket_id, +part, 'refund', refId)
  else: grantCredits(kind 'bonus', amount part, expiresAt now + 7 days, sourceRef `refund:${refId}`)
        and ledger row (+part, 'refund', refId, bucket_id = new bonus bucket)   -- the grant's own 'admin' ledger row is skipped for this path
```

Expose an internal flag on `grantCredits` (`opts.silentLedger?: true`) only through a non-exported helper so the refund path writes exactly one `'refund'` row.

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { createTestDb, schema } from '@vb/db';
import { LimitError } from '@vb/shared';
import { eq } from 'drizzle-orm';
import { grantCredits, getBalance, spendCredits, refundCredits } from '../index';
import { seedWorkspace } from '@vb/db/testing';

const at = (d: number, h = 12) => new Date(Date.UTC(2026, 11, d, h));

describe('spendCredits', () => {
  it('spends the bucket that expires first, then top-ups', async () => {
    const db = await createTestDb();
    const { workspaceId } = await seedWorkspace(db, { plan: 'starter' });
    const topup = await grantCredits(db, { workspaceId, kind: 'topup', amount: 100, expiresAt: null, sourceRef: 't' });
    const late = await grantCredits(db, { workspaceId, kind: 'monthly', amount: 10, expiresAt: at(30), sourceRef: 'm' });
    const soon = await grantCredits(db, { workspaceId, kind: 'bonus', amount: 4, expiresAt: at(15), sourceRef: 'b' });
    await spendCredits(db, { workspaceId, amount: 16, reason: 'agent_message', refId: 'run1', plan: 'starter', now: at(10) });
    const rows = await db.select().from(schema.creditBuckets);
    const rem = Object.fromEntries(rows.map((r) => [r.id, r.remaining]));
    expect(rem[soon]).toBe(0);
    expect(rem[late]).toBe(0);
    expect(rem[topup]).toBe(98);
  });

  it('throws credits_exhausted without changing anything', async () => {
    const db = await createTestDb();
    const { workspaceId } = await seedWorkspace(db, { plan: 'free' });
    await grantCredits(db, { workspaceId, kind: 'monthly', amount: 3, expiresAt: at(30), sourceRef: null });
    const e = await spendCredits(db, { workspaceId, amount: 8, reason: 'agent_message', refId: 'r', plan: 'pro', now: at(10) }).catch((x) => x);
    expect(e).toBeInstanceOf(LimitError);
    expect(e.code).toBe('credits_exhausted');
    expect(e.requiredPlan).toBeNull();
    expect((await getBalance(db, workspaceId, at(10))).total).toBe(3);
  });

  it('enforces the free daily cap of 5', async () => {
    const db = await createTestDb();
    const { workspaceId } = await seedWorkspace(db, { plan: 'free' });
    await grantCredits(db, { workspaceId, kind: 'monthly', amount: 30, expiresAt: at(30), sourceRef: null });
    for (let i = 0; i < 5; i++) await spendCredits(db, { workspaceId, amount: 1, reason: 'agent_message', refId: `r${i}`, plan: 'free', now: at(10) });
    const e = await spendCredits(db, { workspaceId, amount: 1, reason: 'agent_message', refId: 'r6', plan: 'free', now: at(10) }).catch((x) => x);
    expect(e.code).toBe('daily_cap_reached');
    expect(e.requiredPlan).toBe('starter');
  });

  it('daily cap resets at UTC midnight', async () => {
    const db = await createTestDb();
    const { workspaceId } = await seedWorkspace(db, { plan: 'free' });
    await grantCredits(db, { workspaceId, kind: 'monthly', amount: 30, expiresAt: at(30), sourceRef: null });
    for (let i = 0; i < 5; i++) await spendCredits(db, { workspaceId, amount: 1, reason: 'agent_message', refId: `a${i}`, plan: 'free', now: at(10, 23) });
    await expect(spendCredits(db, { workspaceId, amount: 1, reason: 'agent_message', refId: 'b', plan: 'free', now: at(11, 0) })).resolves.toBeUndefined();
  });

  it('refunded spend does not count toward daily cap', async () => {
    const db = await createTestDb();
    const { workspaceId } = await seedWorkspace(db, { plan: 'free' });
    await grantCredits(db, { workspaceId, kind: 'monthly', amount: 30, expiresAt: at(30), sourceRef: null });
    for (let i = 0; i < 5; i++) await spendCredits(db, { workspaceId, amount: 1, reason: 'agent_message', refId: `r${i}`, plan: 'free', now: at(10) });
    await refundCredits(db, { workspaceId, refId: 'r4', amount: 1 });
    await expect(spendCredits(db, { workspaceId, amount: 1, reason: 'agent_message', refId: 'r5', plan: 'free', now: at(10) })).resolves.toBeUndefined();
  });

  it('spendCredits concurrent spends never overdraw', async () => {
    const db = await createTestDb();
    const { workspaceId } = await seedWorkspace(db, { plan: 'starter' });
    await grantCredits(db, { workspaceId, kind: 'monthly', amount: 8, expiresAt: at(30), sourceRef: null });
    const results = await Promise.allSettled([
      spendCredits(db, { workspaceId, amount: 8, reason: 'agent_message', refId: 'x', plan: 'starter', now: at(10) }),
      spendCredits(db, { workspaceId, amount: 8, reason: 'agent_message', refId: 'y', plan: 'starter', now: at(10) }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((await getBalance(db, workspaceId, at(10))).total).toBe(0);
  });
});

describe('refundCredits', () => {
  it('returns credits to the same buckets and is idempotent', async () => {
    const db = await createTestDb();
    const { workspaceId } = await seedWorkspace(db, { plan: 'starter' });
    await grantCredits(db, { workspaceId, kind: 'monthly', amount: 10, expiresAt: at(30), sourceRef: null });
    await spendCredits(db, { workspaceId, amount: 8, reason: 'agent_message', refId: 'run', plan: 'starter', now: at(10) });
    await refundCredits(db, { workspaceId, refId: 'run', amount: 8 });
    await refundCredits(db, { workspaceId, refId: 'run', amount: 8 });
    expect((await getBalance(db, workspaceId, at(10))).total).toBe(10);
  });

  it('refundCredits into expired bucket creates bonus bucket', async () => {
    const db = await createTestDb();
    const { workspaceId } = await seedWorkspace(db, { plan: 'starter' });
    await grantCredits(db, { workspaceId, kind: 'monthly', amount: 8, expiresAt: new Date(Date.now() + 60_000), sourceRef: null });
    await spendCredits(db, { workspaceId, amount: 8, reason: 'agent_message', refId: 'run', plan: 'starter' });
    await db.update(schema.creditBuckets).set({ expiresAt: new Date(Date.now() - 1000) });
    await refundCredits(db, { workspaceId, refId: 'run', amount: 8 });
    const bal = await getBalance(db, workspaceId);
    expect(bal.byKind.bonus).toBe(8);
    const refundRows = await db.select().from(schema.creditLedger).where(eq(schema.creditLedger.reason, 'refund'));
    expect(refundRows.reduce((s, r) => s + r.delta, 0)).toBe(8);
  });
});
```

Note on the concurrency test: PGlite runs one connection, so this test proves the logic under serialized execution. Add the same test to `packages/billing/src/credits/spend.pg.test.ts` guarded by `describe.skipIf(!process.env.TEST_PG_URL)`, which uses `createDb(process.env.TEST_PG_URL)` (CI provides a Postgres service; see Task 15 Step 5).

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/billing exec vitest run src/credits/spend.test.ts`
Expected: FAIL — `spendCredits` not exported.

- [ ] **Step 3: Implement `daily.ts` and `spend.ts`** per the algorithms above; export from `index.ts`.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/billing exec vitest run src/credits`
Expected: PASS (all bucket and spend tests).

- [ ] **Step 5: Commit**

```bash
git add packages/billing/src/credits
git commit -m "billing: spend and refund credits with locking, expiry order and daily cap"
```

---

### Task 6: Charge credits and gate tiers in the agent service

**Files:**
- Create: `apps/agent/src/credits/billing-gate.ts`
- Modify: `apps/agent/src/routes/runs.ts`, `apps/agent/src/deps.ts` (swap no-op gate), `apps/agent/src/main.ts`
- Test: `apps/agent/src/credits/billing-gate.test.ts`, `apps/agent/src/routes/runs.gating.test.ts`

**Interfaces:**
- Consumes: Phase 1 `CreditGate` (`apps/agent/src/credits/gate.ts`), `spendCredits`, `refundCredits`, `MODEL_TIERS`, `assertCan` from `@vb/billing`; `LimitError` from `@vb/shared`; `AgentDeps.redis`.
- Produces: `export function createBillingCreditGate(db: Db): CreditGate` — `charge` reads `workspaces.plan`, calls `spendCredits(amount = MODEL_TIERS[tier].credits, refId = runId)`, returns the amount; `refund` calls `refundCredits`. Export `KILL_FREE_RUNS_KEY = 'kill:free-runs'` from `@vb/billing` (`src/spend-alarm.ts`, created early here as a constant).

Run-start route order (`POST /v1/projects/:projectId/runs`), inserted before the existing charge call:
1. Load workspace plan.
2. `assertCan(plan, { kind: 'modelTier', tier })` → 402 via `LimitError`.
3. If `plan === 'free'` and `await redis.get(KILL_FREE_RUNS_KEY)` is non-null → 503 `{ error: { code: 'internal', message: 'Free building is paused for a few minutes. Please try again soon.' } }`.
4. Existing flow: `gate.charge(...)` (now billing-backed; `LimitError` → 402).

- [ ] **Step 1: Write the failing tests**

```ts
// apps/agent/src/credits/billing-gate.test.ts
import { describe, expect, it } from 'vitest';
import { createTestDb } from '@vb/db';
import { grantCredits, getBalance } from '@vb/billing';
import { seedWorkspace } from '@vb/db/testing';
import { createBillingCreditGate } from './billing-gate';

describe('createBillingCreditGate', () => {
  it('charges 8 credits for smart and refunds them', async () => {
    const db = await createTestDb();
    const { workspaceId } = await seedWorkspace(db, { plan: 'starter' });
    await grantCredits(db, { workspaceId, kind: 'monthly', amount: 20, expiresAt: null, sourceRef: null });
    const gate = createBillingCreditGate(db);
    expect(await gate.charge({ workspaceId, tier: 'smart', runId: 'r1' })).toBe(8);
    expect((await getBalance(db, workspaceId)).total).toBe(12);
    await gate.refund({ workspaceId, runId: 'r1', amount: 8 });
    expect((await getBalance(db, workspaceId)).total).toBe(20);
  });
});
```

```ts
// apps/agent/src/routes/runs.gating.test.ts  (uses the Phase 1 test harness makeAgentTestApp())
import { describe, expect, it } from 'vitest';
import { makeAgentTestApp } from '../../test/harness';

describe('run start gating', () => {
  it('returns 402 model_tier_locked for smart on free', async () => {
    const t = await makeAgentTestApp({ plan: 'free', credits: 30 });
    const res = await t.startRun({ prompt: 'hi', tier: 'smart' });
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({ error: { code: 'model_tier_locked', requiredPlan: 'starter' } });
  });
  it('returns 402 credits_exhausted with zero balance', async () => {
    const t = await makeAgentTestApp({ plan: 'free', credits: 0 });
    const res = await t.startRun({ prompt: 'hi', tier: 'fast' });
    expect(res.status).toBe(402);
    expect((await res.json()).error.code).toBe('credits_exhausted');
  });
  it('returns 503 for free runs when kill switch is set, but not for paid', async () => {
    const free = await makeAgentTestApp({ plan: 'free', credits: 30 });
    await free.deps.redis.set('kill:free-runs', '1');
    expect((await free.startRun({ prompt: 'hi', tier: 'fast' })).status).toBe(503);
    const paid = await makeAgentTestApp({ plan: 'starter', credits: 30 });
    await paid.deps.redis.set('kill:free-runs', '1');
    expect((await paid.startRun({ prompt: 'hi', tier: 'fast' })).status).toBe(200);
  });
});
```

If `makeAgentTestApp` from Phase 1 does not accept `plan`/`credits`, extend it in `apps/agent/test/harness.ts`: `plan` sets `workspaces.plan`; `credits` > 0 calls `grantCredits(kind: 'monthly', expiresAt: null)`; it wires `createBillingCreditGate(db)` and the `FakeModelClient`.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/agent exec vitest run src/credits src/routes/runs.gating.test.ts`
Expected: FAIL — `createBillingCreditGate` missing; free smart run returns 200.

- [ ] **Step 3: Implement the gate and route changes.** Replace the no-op gate in `deps.ts`/`main.ts` with `createBillingCreditGate(db)`. Keep `noop-gate.ts` for tests that do not care about credits.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/agent exec vitest run`
Expected: PASS (all agent tests, including Phase 1 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/agent packages/billing/src/spend-alarm.ts packages/billing/src/index.ts
git commit -m "agent: charge credits through billing and gate model tiers"
```

---

### Task 7: Stripe lookup keys, client and catalog sync script

**Files:**
- Create: `packages/billing/src/stripe/lookup-keys.ts`, `packages/billing/src/stripe/client.ts`, `packages/billing/src/stripe/sync.ts`, `packages/billing/scripts/sync-stripe.ts`
- Test: `packages/billing/src/stripe/lookup-keys.test.ts`, `packages/billing/src/stripe/sync.test.ts`

**Interfaces:**
- Produces:

```ts
export const LOOKUP_KEYS = ['starter_month','starter_year','pro_month','pro_year','business_month','business_year','topup_100'] as const;
export type LookupKey = (typeof LOOKUP_KEYS)[number];
export function lookupKeyFor(plan: Exclude<PlanId, 'free'>, interval: 'month' | 'year'): LookupKey;
export function parseLookupKey(key: string): { kind: 'plan'; plan: Exclude<PlanId, 'free'>; interval: 'month' | 'year' } | { kind: 'topup'; credits: 100 } | null;
export const TOPUP = { lookupKey: 'topup_100', credits: 100, amountCents: 1000 } as const;

// A narrow slice of the Stripe SDK so tests can pass a fake.
export type StripeLike = Pick<Stripe, 'products' | 'prices' | 'checkout' | 'billingPortal' | 'customers' | 'subscriptions' | 'webhooks'>;
export function createStripe(secretKey: string): Stripe; // new Stripe(secretKey) with the SDK's pinned apiVersion
export function syncStripeCatalog(stripe: StripeLike): Promise<{ created: LookupKey[]; unchanged: LookupKey[]; replaced: LookupKey[] }>;
```

`syncStripeCatalog`: one product per paid plan (`metadata.vb_plan = plan`) plus product `VirtuosoBuild credits` (`metadata.vb_kind = 'topup'`). For each lookup key, `prices.list({ lookup_keys: [key], active: true })`. Missing → create (`recurring.interval` `month` with `unit_amount = priceMonthCents`; yearly `interval: 'year'`, `unit_amount = priceYearPerMonthCents * 12`; top-up one-time 1000). Existing with a different `unit_amount` → create new price with `transfer_lookup_key: true` and mark it `replaced`. Same amount → `unchanged`. Products found by `products.search({ query: "metadata['vb_plan']:'starter'" })`.

- [ ] **Step 1: Write the failing tests**

```ts
// lookup-keys.test.ts
import { expect, it } from 'vitest';
import { lookupKeyFor, parseLookupKey } from '../index';
it('round-trips plan keys', () => {
  expect(lookupKeyFor('pro', 'year')).toBe('pro_year');
  expect(parseLookupKey('pro_year')).toEqual({ kind: 'plan', plan: 'pro', interval: 'year' });
  expect(parseLookupKey('topup_100')).toEqual({ kind: 'topup', credits: 100 });
  expect(parseLookupKey('free_month')).toBeNull();
  expect(parseLookupKey('nope')).toBeNull();
});
```

```ts
// sync.test.ts — uses an in-memory fake
import { expect, it } from 'vitest';
import { syncStripeCatalog } from '../index';
import { makeFakeStripe } from '../../test/fake-stripe';

it('creates all 7 prices on an empty account, then is unchanged', async () => {
  const fake = makeFakeStripe();
  const first = await syncStripeCatalog(fake);
  expect(first.created.sort()).toEqual(['business_month','business_year','pro_month','pro_year','starter_month','starter_year','topup_100']);
  expect(fake.state.prices.find((p) => p.lookup_key === 'starter_year')).toMatchObject({ unit_amount: 14400, recurring: { interval: 'year' } });
  expect(fake.state.prices.find((p) => p.lookup_key === 'topup_100')).toMatchObject({ unit_amount: 1000, recurring: null });
  const second = await syncStripeCatalog(fake);
  expect(second.unchanged).toHaveLength(7);
});
it('replaces a price whose amount changed', async () => {
  const fake = makeFakeStripe();
  await syncStripeCatalog(fake);
  fake.state.prices.find((p) => p.lookup_key === 'pro_month')!.unit_amount = 3500;
  const res = await syncStripeCatalog(fake);
  expect(res.replaced).toEqual(['pro_month']);
});
```

Create `packages/billing/test/fake-stripe.ts`: `makeFakeStripe()` returns an object satisfying `StripeLike` for the methods used in this phase (`products.search/create`, `prices.list/create`, `checkout.sessions.create`, `billingPortal.sessions.create`, `customers.create`, `subscriptions.retrieve`) backed by `state: { products, prices, checkoutSessions, portalSessions, customers, subscriptions }`, plus `webhooks` from the real SDK (`new Stripe('sk_test_fake').webhooks`) so signing works offline.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/billing exec vitest run src/stripe`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement the three modules and the CLI.** `scripts/sync-stripe.ts` reads `STRIPE_SECRET_KEY`, calls `syncStripeCatalog(createStripe(key))`, prints the result as JSON. Add script `"stripe:sync": "tsx scripts/sync-stripe.ts"` to `packages/billing/package.json`.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/billing exec vitest run src/stripe`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/billing/src/stripe packages/billing/scripts packages/billing/test/fake-stripe.ts packages/billing/package.json
git commit -m "billing: stripe lookup keys and catalog sync script"
```

---

### Task 8: Checkout, top-up and portal routes

**Files:**
- Create: `apps/web/src/app/api/billing/checkout/route.ts`, `apps/web/src/app/api/billing/topup/route.ts`, `apps/web/src/app/api/billing/portal/route.ts`, `apps/web/src/server/billing.ts`
- Modify: `apps/web/src/server/deps.ts` (add `stripe: StripeLike` to `getDeps()`, from `createStripe(STRIPE_SECRET_KEY)`)
- Test: `apps/web/src/server/billing.test.ts`

**Interfaces:**
- Consumes: `requireUser`, `requireWorkspace`, `jsonError`, `getDeps` (spec 8.10); `lookupKeyFor`, `TOPUP`, `PLANS`, `StripeLike` (Task 7).
- Produces (route handlers are thin wrappers over these):

```ts
export async function createCheckoutUrl(deps: { db: Db; stripe: StripeLike; webUrl: string }, args: { workspace: WorkspaceRow; userEmail: string; plan: Exclude<PlanId,'free'>; interval: 'month'|'year' }): Promise<string>;
export async function createTopupUrl(deps, args: { workspace: WorkspaceRow; userEmail: string }): Promise<string>;   // LimitError('credits_exhausted', 'starter') when !PLANS[plan].canBuyTopups
export async function createPortalUrl(deps, args: { workspace: WorkspaceRow }): Promise<string>;                  // 409 conflict when no stripe_customer_id
export async function ensureStripeCustomer(deps, workspace: WorkspaceRow, email: string): Promise<string>;         // creates + stores stripe_customer_id once
```

Checkout session (subscription): `mode: 'subscription'`, `customer`, `client_reference_id: workspace.id`, `line_items: [{ price: <price id from prices.list lookup_keys>, quantity: 1 }]`, `success_url: ${webUrl}/settings/billing?checkout=success`, `cancel_url: ${webUrl}/settings/billing?checkout=cancel`, `subscription_data.metadata.workspace_id`, `allow_promotion_codes: true`. If the workspace already has an active subscription, return the portal URL instead (plan changes happen in the portal). Top-up session: `mode: 'payment'`, `metadata: { workspace_id, kind: 'topup' }`. Routes: `POST` with zod body (`{ plan, interval }` for checkout), respond `{ url }`; only the workspace owner may call them (`ForbiddenError` otherwise).

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { createTestDb, schema } from '@vb/db';
import { eq } from 'drizzle-orm';
import { seedWorkspace } from '@vb/db/testing';
import { makeFakeStripe } from '@vb/billing/test/fake-stripe';
import { syncStripeCatalog } from '@vb/billing';
import { LimitError } from '@vb/shared';
import { createCheckoutUrl, createTopupUrl } from './billing';

async function setup(plan: 'free' | 'starter' = 'free') {
  const db = await createTestDb();
  const stripe = makeFakeStripe();
  await syncStripeCatalog(stripe);
  const { workspaceId } = await seedWorkspace(db, { plan });
  const [workspace] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
  return { db, stripe, workspace, deps: { db, stripe, webUrl: 'https://virtuosobuild.com' } };
}

describe('billing routes', () => {
  it('creates a subscription checkout for pro yearly with the workspace id', async () => {
    const { deps, workspace, stripe, db } = await setup();
    const url = await createCheckoutUrl(deps, { workspace, userEmail: 'a@b.com', plan: 'pro', interval: 'year' });
    expect(url).toMatch(/^https:\/\//);
    const s = stripe.state.checkoutSessions.at(-1)!;
    expect(s).toMatchObject({ mode: 'subscription', client_reference_id: workspace.id });
    expect(stripe.state.prices.find((p) => p.id === s.line_items[0].price)!.lookup_key).toBe('pro_year');
    const [w] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspace.id));
    expect(w.stripeCustomerId).toMatch(/^cus_/);
  });
  it('reuses the stripe customer', async () => {
    const { deps, workspace, stripe } = await setup();
    await createCheckoutUrl(deps, { workspace, userEmail: 'a@b.com', plan: 'starter', interval: 'month' });
    const [w2] = await deps.db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspace.id));
    await createCheckoutUrl(deps, { workspace: w2, userEmail: 'a@b.com', plan: 'pro', interval: 'month' });
    expect(stripe.state.customers).toHaveLength(1);
  });
  it('blocks top-ups on free', async () => {
    const { deps, workspace } = await setup('free');
    await expect(createTopupUrl(deps, { workspace, userEmail: 'a@b.com' })).rejects.toBeInstanceOf(LimitError);
  });
  it('creates a one-time top-up session on starter', async () => {
    const { deps, workspace, stripe } = await setup('starter');
    await createTopupUrl(deps, { workspace, userEmail: 'a@b.com' });
    expect(stripe.state.checkoutSessions.at(-1)).toMatchObject({ mode: 'payment', metadata: { workspace_id: workspace.id, kind: 'topup' } });
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/web exec vitest run src/server/billing.test.ts`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement `server/billing.ts` and the three route files.**

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/web exec vitest run src/server/billing.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/server/billing.ts apps/web/src/server/billing.test.ts apps/web/src/app/api/billing apps/web/src/server/deps.ts
git commit -m "web: stripe checkout, top-up and portal routes"
```

---

### Task 9: Stripe webhook with idempotency

**Files:**
- Create: `packages/billing/src/stripe/webhook.ts`, `apps/web/src/app/api/stripe/webhook/route.ts`
- Test: `packages/billing/src/stripe/webhook.test.ts`

**Interfaces:**
- Consumes: `grantCredits`, `parseLookupKey`, `PLANS`, `TOPUP`, Task 10 `downgradeToFree` (signature below; implement Task 10 first if working out of order, or stub it to throw until Task 10).
- Produces:

```ts
export type WebhookDeps = { db: Db; stripe: StripeLike; downgradeHooks: DowngradeHooks; now?: () => Date };
export async function handleStripeEvent(deps: WebhookDeps, event: Stripe.Event): Promise<'processed' | 'duplicate' | 'ignored'>;
```

Route: read raw body with `await req.text()`, verify with `stripe.webhooks.constructEvent(body, req.headers.get('stripe-signature')!, STRIPE_WEBHOOK_SECRET)`; bad signature → 400. Then `handleStripeEvent`; respond `200 { result }`. Handler errors → 500 so Stripe retries.

Handler (one DB transaction per event; insert into `stripe_events` first — if the insert conflicts, return `'duplicate'`):

| Event | Action |
|---|---|
| `checkout.session.completed` | Find workspace by `client_reference_id` (or `metadata.workspace_id`). Set `stripe_customer_id` if empty. If `mode === 'payment'` and `metadata.kind === 'topup'` and `payment_status === 'paid'`: `grantCredits(kind 'topup', amount 100, expiresAt null, sourceRef session.id)`. |
| `customer.subscription.created` / `.updated` | Workspace by `stripe_customer_id`. `parseLookupKey(sub.items.data[0].price.lookup_key)` → set `plan`, `billing_interval`, `stripe_subscription_id`, `subscription_status = sub.status`, `current_period_end = sub.items.data[0].current_period_end`. If `sub.status` is `canceled`, `incomplete_expired` or `unpaid`, do not change `plan` (deletion handles it). |
| `customer.subscription.deleted` | `downgradeToFree(db, workspaceId, hooks)`; clear `stripe_subscription_id`, set `subscription_status = 'canceled'`, `billing_interval = null`. |
| `invoice.paid` | Workspace by `customer`. Ignore if `amount_paid === 0` and `billing_reason` not `subscription_create`. Look up the subscription line's lookup key. Monthly: `grantCredits(kind 'monthly', amount PLANS[plan].monthlyCredits, expiresAt = line period end, sourceRef invoice.id)`. Yearly: grant the first month with `expiresAt = now + 1 month` and set `next_credit_grant_at = now + 1 month` (later months come from the `credits.grant` cron). Ignore invoices with no subscription line (top-ups are handled by checkout). |
| `invoice.payment_failed` | Email the owner with `templates.paymentFailed(portalUrl)` (add to `@vb/email` templates). |
| anything else | `'ignored'` (still recorded in `stripe_events`). |

- [ ] **Step 1: Write the failing tests**

Helper in the test file builds events with the real SDK so the route path can also be exercised:

```ts
import { describe, expect, it } from 'vitest';
import Stripe from 'stripe';
import { createTestDb, schema } from '@vb/db';
import { eq } from 'drizzle-orm';
import { seedWorkspace } from '@vb/db/testing';
import { makeFakeStripe } from '../../test/fake-stripe';
import { syncStripeCatalog, handleStripeEvent, getBalance } from '../index';

const ev = (id: string, type: string, object: unknown) => ({ id, type, data: { object } }) as unknown as Stripe.Event;

async function setup(plan: 'free' | 'starter' = 'free') {
  const db = await createTestDb();
  const stripe = makeFakeStripe();
  await syncStripeCatalog(stripe);
  const { workspaceId } = await seedWorkspace(db, { plan });
  await db.update(schema.workspaces).set({ stripeCustomerId: 'cus_1' }).where(eq(schema.workspaces.id, workspaceId));
  const hooks = { unpublishSite: async () => {}, removeCustomDomain: async () => {}, refreshHost: async () => {} };
  return { db, stripe, workspaceId, deps: { db, stripe, downgradeHooks: hooks } };
}
const line = (key: string, end = 1_798_000_000) => ({ lines: { data: [{ pricing: { price_details: { price: 'x' } }, price: { lookup_key: key }, period: { end } }] } });

describe('handleStripeEvent', () => {
  it('sets plan from subscription.updated', async () => {
    const { deps, db, workspaceId } = await setup();
    await handleStripeEvent(deps, ev('evt_1', 'customer.subscription.updated', {
      id: 'sub_1', customer: 'cus_1', status: 'active',
      items: { data: [{ price: { lookup_key: 'pro_month' }, current_period_end: 1_798_000_000 }] },
    }));
    const [w] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
    expect(w).toMatchObject({ plan: 'pro', billingInterval: 'month', stripeSubscriptionId: 'sub_1', subscriptionStatus: 'active' });
  });

  it('invoice.paid delivered twice grants once', async () => {
    const { deps, workspaceId } = await setup('starter');
    const inv = { id: 'in_1', customer: 'cus_1', amount_paid: 1500, billing_reason: 'subscription_cycle', subscription: 'sub_1', ...line('starter_month') };
    expect(await handleStripeEvent(deps, ev('evt_2', 'invoice.paid', inv))).toBe('processed');
    expect(await handleStripeEvent(deps, ev('evt_2', 'invoice.paid', inv))).toBe('duplicate');
    expect(await handleStripeEvent(deps, ev('evt_3', 'invoice.paid', inv))).toBe('processed'); // new event id, same invoice
    expect((await getBalance(deps.db, workspaceId, new Date(0))).byKind.monthly).toBe(250);
  });

  it('yearly invoice grants one month and schedules the next', async () => {
    const now = new Date(Date.UTC(2026, 11, 13));
    const { deps, db, workspaceId } = await setup('starter');
    await handleStripeEvent({ ...deps, now: () => now }, ev('evt_4', 'invoice.paid', {
      id: 'in_2', customer: 'cus_1', amount_paid: 14400, billing_reason: 'subscription_create', subscription: 'sub_1', ...line('starter_year'),
    }));
    const [w] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
    expect(w.nextCreditGrantAt.toISOString()).toBe('2027-01-13T00:00:00.000Z');
    expect((await getBalance(db, workspaceId, now)).byKind.monthly).toBe(250);
  });

  it('grants 100 top-up credits on paid checkout', async () => {
    const { deps, workspaceId } = await setup('starter');
    await handleStripeEvent(deps, ev('evt_5', 'checkout.session.completed', {
      id: 'cs_1', mode: 'payment', payment_status: 'paid', customer: 'cus_1', client_reference_id: workspaceId, metadata: { workspace_id: workspaceId, kind: 'topup' },
    }));
    expect((await getBalance(deps.db, workspaceId)).byKind.topup).toBe(100);
  });

  it('ignores unknown events but records them', async () => {
    const { deps, db } = await setup();
    expect(await handleStripeEvent(deps, ev('evt_6', 'charge.refunded', {}))).toBe('ignored');
    expect(await db.select().from(schema.stripeEvents).where(eq(schema.stripeEvents.id, 'evt_6'))).toHaveLength(1);
  });
});
```

Add one route-level test in `apps/web/src/app/api/stripe/webhook/route.test.ts`: sign a payload with `stripe.webhooks.generateTestHeaderString({ payload, secret: 'whsec_test' })`, call the exported `POST` with `STRIPE_WEBHOOK_SECRET=whsec_test` → 200; tamper one byte → 400.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/billing exec vitest run src/stripe/webhook.test.ts && pnpm --filter @vb/web exec vitest run src/app/api/stripe`
Expected: FAIL — `handleStripeEvent` missing.

- [ ] **Step 3: Implement `webhook.ts` and the route.** Read the invoice line's lookup key through `line.price.lookup_key` (fall back to `prices.retrieve` on the fake/real client when only a price ID is present). Add `paymentFailed(portalUrl)` to `@vb/email` `templates`.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/billing exec vitest run src/stripe && pnpm --filter @vb/web exec vitest run src/app/api/stripe`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/billing/src/stripe/webhook.ts packages/billing/src/stripe/webhook.test.ts apps/web/src/app/api/stripe packages/email
git commit -m "billing: stripe webhook handler with idempotent credit grants"
```

---

### Task 10: `downgradeToFree`

**Files:**
- Create: `packages/billing/src/downgrade.ts`
- Test: `packages/billing/src/downgrade.test.ts`

**Interfaces:**
- Produces:

```ts
export type DowngradeHooks = {
  unpublishSite(siteId: string): Promise<void>;           // Phase 3 wires: KV delete for subdomain, sites.status = 'unpublished'
  removeCustomDomain(domainId: string): Promise<void>;    // Phase 3 wires: Cloudflare delete + KV delete, status 'removed'
  refreshHost(siteId: string): Promise<void>;             // Phase 3 wires: kv.putHost with plan 'free' (badge + CSP back)
};
export async function downgradeToFree(db: Db, workspaceId: string, hooks: DowngradeHooks, now?: Date): Promise<{ unpublishedSiteIds: string[]; removedDomainIds: string[]; disabledMemberIds: string[] }>;
export const NOOP_DOWNGRADE_HOOKS: DowngradeHooks; // used until Phase 3
```

Steps inside: set `plan = 'free'`; `monthly` buckets keep their expiry (no early clawback), `topup` buckets untouched; if `sites` table exists (Phase 3), keep the live site with the newest `deploys.finished_at` and call `unpublishSite` for the rest, `removeCustomDomain` for every non-removed domain, `refreshHost` for the kept site; set `disabled_at = now` on every `workspace_members` row except the owner (free allows 1 editor = the owner); set `next_credit_grant_at = now` so the free grant arrives on the next `credits.grant` run. In Phase 2 the `sites` table does not exist yet: guard with a `hasSitesTable(db)` check (query `information_schema.tables`) and skip that part.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest';
import { createTestDb, schema } from '@vb/db';
import { and, eq, isNull } from 'drizzle-orm';
import { seedWorkspace } from '@vb/db/testing';
import { downgradeToFree, grantCredits, getBalance, NOOP_DOWNGRADE_HOOKS } from './index';

describe('downgradeToFree', () => {
  it('downgradeToFree keeps topups and newest site', async () => {
    const db = await createTestDb();
    const { workspaceId, ownerId, memberIds } = await seedWorkspace(db, { plan: 'pro', members: 3 });
    await grantCredits(db, { workspaceId, kind: 'topup', amount: 100, expiresAt: null, sourceRef: 'cs' });
    const res = await downgradeToFree(db, workspaceId, NOOP_DOWNGRADE_HOOKS, new Date(Date.UTC(2026, 11, 13)));
    const [w] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
    expect(w.plan).toBe('free');
    expect(w.nextCreditGrantAt.toISOString()).toBe('2026-12-13T00:00:00.000Z');
    expect((await getBalance(db, workspaceId)).byKind.topup).toBe(100);
    expect(res.disabledMemberIds.sort()).toEqual(memberIds.filter((m) => m !== ownerId).sort());
    const active = await db.select().from(schema.workspaceMembers)
      .where(and(eq(schema.workspaceMembers.workspaceId, workspaceId), isNull(schema.workspaceMembers.disabledAt)));
    expect(active.map((m) => m.userId)).toEqual([ownerId]);
    expect(res.unpublishedSiteIds).toEqual([]); // no sites table before Phase 3
  });
});
```

Phase 3 adds the site case to this file (`keeps the newest live site and unpublishes the rest`).

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @vb/billing exec vitest run src/downgrade.test.ts`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement `downgrade.ts`**; export from `index.ts`. In `apps/web` route wiring, pass `NOOP_DOWNGRADE_HOOKS` through `WebhookDeps.downgradeHooks` until Phase 3.

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @vb/billing exec vitest run`
Expected: PASS (whole package).

- [ ] **Step 5: Commit**

```bash
git add packages/billing/src/downgrade.ts packages/billing/src/downgrade.test.ts packages/billing/src/index.ts
git commit -m "billing: downgrade workspaces to free"
```

---

### Task 11: `credits.grant` and `credits.expire` crons

**Files:**
- Create: `apps/worker/src/jobs/credits-grant.ts`, `apps/worker/src/jobs/credits-expire.ts`
- Modify: `apps/worker/src/jobs/index.ts`
- Test: `apps/worker/src/jobs/credits.test.ts`

**Interfaces:**
- Consumes: `JOBS.creditsGrant`, `JOBS.creditsExpire` (spec 8.10), `grantCredits`, `expireBuckets`, `PLANS`.
- Produces:

```ts
export async function runCreditsGrant(db: Db, now = new Date()): Promise<{ granted: string[] }>; // workspace IDs
export async function runCreditsExpire(db: Db, now = new Date()): Promise<{ expired: number }>;
```

`runCreditsGrant` selects workspaces where `next_credit_grant_at <= now` AND (`plan = 'free'` OR (`billing_interval = 'year'` AND `subscription_status IN ('active','trialing')`)). For each, in its own transaction with `FOR UPDATE SKIP LOCKED`: grant `monthly` with `amount = PLANS[plan].monthlyCredits`, `sourceRef = grant:${workspaceId}:${next_credit_grant_at.toISOString()}` (idempotent through Task 4), `expiresAt` = new `next_credit_grant_at`; advance `next_credit_grant_at` by 30 days (free) or 1 calendar month (yearly, `addMonths` from `date-fns`, clamped to month end). Monthly-billed paid workspaces are skipped (their grants come from `invoice.paid`).

Registration in `registerJobs`: `boss.work(JOBS.creditsGrant, …)`, `boss.schedule(JOBS.creditsGrant, '7 * * * *')`; `boss.work(JOBS.creditsExpire, …)`, `boss.schedule(JOBS.creditsExpire, '17 * * * *')`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest';
import { createTestDb, schema } from '@vb/db';
import { eq } from 'drizzle-orm';
import { getBalance, grantCredits } from '@vb/billing';
import { seedWorkspace } from '@vb/db/testing';
import { runCreditsGrant } from './credits-grant';
import { runCreditsExpire as expire } from './credits-expire';

const d = (y: number, m: number, day: number) => new Date(Date.UTC(y, m, day));

describe('credit crons', () => {
  it('grants free credits every 30 days, once', async () => {
    const db = await createTestDb();
    const { workspaceId } = await seedWorkspace(db, { plan: 'free' });
    await db.update(schema.workspaces).set({ nextCreditGrantAt: d(2026, 11, 1) }).where(eq(schema.workspaces.id, workspaceId));
    expect((await runCreditsGrant(db, d(2026, 11, 2))).granted).toEqual([workspaceId]);
    expect((await runCreditsGrant(db, d(2026, 11, 2))).granted).toEqual([]);
    const [w] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
    expect(w.nextCreditGrantAt.toISOString()).toBe('2026-12-31T00:00:00.000Z');
    expect((await getBalance(db, workspaceId, d(2026, 11, 2))).byKind.monthly).toBe(30);
  });
  it('grants yearly pro monthly and skips monthly-billed starter', async () => {
    const db = await createTestDb();
    const pro = await seedWorkspace(db, { plan: 'pro', billingInterval: 'year' });
    const starter = await seedWorkspace(db, { plan: 'starter', billingInterval: 'month' });
    await db.update(schema.workspaces).set({ nextCreditGrantAt: d(2026, 0, 31), subscriptionStatus: 'active' });
    const res = await runCreditsGrant(db, d(2026, 1, 1));
    expect(res.granted).toEqual([pro.workspaceId]);
    const [w] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, pro.workspaceId));
    expect(w.nextCreditGrantAt.toISOString()).toBe('2026-02-28T00:00:00.000Z');
    expect((await getBalance(db, starter.workspaceId)).total).toBe(0);
  });
  it('expires old monthly credits', async () => {
    const db = await createTestDb();
    const { workspaceId } = await seedWorkspace(db, { plan: 'free' });
    await grantCredits(db, { workspaceId, kind: 'monthly', amount: 30, expiresAt: d(2026, 11, 1), sourceRef: null });
    expect(await expire(db, d(2026, 11, 2))).toEqual({ expired: 1 });
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @vb/worker exec vitest run src/jobs/credits.test.ts`
Expected: FAIL — modules missing.

- [ ] **Step 3: Implement both jobs and register them with schedules.**

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @vb/worker exec vitest run`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/worker/src/jobs
git commit -m "worker: monthly credit grants and expiry crons"
```

---

### Task 12: Upgrade dialog keyed by `LimitCode`

**Files:**
- Create: `apps/web/src/lib/api-client.ts`, `apps/web/src/components/billing/limit-copy.ts`, `apps/web/src/components/billing/upgrade-dialog.tsx`, `apps/web/src/components/billing/upgrade-provider.tsx`
- Modify: `apps/web/src/app/(app)/layout.tsx` (mount `UpgradeProvider`), every client fetch in `apps/web/src/components/editor/**` and `apps/web/src/app/(app)/**` to use `apiFetch`; the editor's SSE client (Phase 1 `useAgentRun`) to call `reportLimit` when the run-start response is 402.
- Test: `apps/web/src/lib/api-client.test.ts`, `apps/web/src/components/billing/upgrade-dialog.test.tsx` (Vitest + `@testing-library/react`, jsdom)

**Interfaces:**
- Consumes: `ApiErrorBody`, `LimitCode`, `PlanId` from `@vb/shared`; `PLANS`, `pricePerCreditCents` from `@vb/billing` (import only constants — no DB code in client bundles; add `@vb/billing/plans` subpath export that re-exports `plans.ts` and `model-tiers.ts` only).
- Produces:

```ts
// api-client.ts
export class ApiError extends Error { constructor(public status: number, public body: ApiErrorBody) }
export async function apiFetch<T>(input: string, init?: RequestInit): Promise<T>; // throws ApiError; on 402 also calls reportLimit(body.error)
export function reportLimit(err: ApiErrorBody['error']): void;
export function onLimit(cb: (err: ApiErrorBody['error']) => void): () => void;

// limit-copy.ts
export const LIMIT_COPY: Record<LimitCode, { title: string; body: string; cta: 'upgrade' | 'topup' | 'verify' | 'wait' }>;
```

`LIMIT_COPY` rows (exact text):

| Code | Title | Body | CTA |
|---|---|---|---|
| `credits_exhausted` | You're out of credits | Your credits refill at the start of your next cycle. Upgrade or buy more to keep building now. | `upgrade` on free, `topup` on paid |
| `daily_cap_reached` | Daily limit reached | Free plans can send 5 messages a day. Upgrade to build without a daily limit. | `upgrade` |
| `model_tier_locked` | This model needs an upgrade | Smart and Max models write better code for bigger projects. | `upgrade` |
| `project_limit` | Project limit reached | Free plans include 3 projects. Upgrade for unlimited projects. | `upgrade` |
| `site_limit` | Site limit reached | Upgrade to publish more sites. | `upgrade` |
| `custom_domain_locked` | Custom domains are a paid feature | Connect your own domain on any paid plan. | `upgrade` |
| `code_edit_locked` | Editing code is a paid feature | You can read the code on Free. Upgrade to edit it by hand. | `upgrade` |
| `github_export_locked` | GitHub export needs Pro | Send your project to your own GitHub repo on Pro or Business. | `upgrade` |
| `editor_limit` | Editor limit reached | Upgrade to add more people to this workspace. | `upgrade` |
| `record_limit` | Your apps are full | Upgrade to store more records. | `upgrade` |
| `storage_limit` | File storage is full | Upgrade for more file storage. | `upgrade` |
| `integration_limit` | Monthly AI and email calls used up | Your apps' AI and email calls reset next month. Upgrade for more. | `upgrade` |
| `email_unverified` | Verify your email first | We sent you a link. Click it, then try again. | `verify` |

The dialog shows the title, body, the `requiredPlan` name and monthly price (`PLANS[requiredPlan].priceMonthCents`), a monthly/yearly switch, and the primary button: `upgrade` → `POST /api/billing/checkout` then `location.assign(url)`; `topup` → `POST /api/billing/topup`; `verify` → `POST /api/auth/send-verification-email` (Better Auth). PostHog event `limit_hit` with `{ code }` fires when the dialog opens.

- [ ] **Step 1: Write the failing tests**

```ts
// api-client.test.ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch, onLimit, ApiError } from './api-client';

afterEach(() => vi.restoreAllMocks());
describe('apiFetch', () => {
  it('reports 402 limit errors and throws ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { code: 'daily_cap_reached', message: 'x', requiredPlan: 'starter' } }), { status: 402 })));
    const seen: string[] = [];
    const off = onLimit((e) => seen.push(e.code));
    await expect(apiFetch('/api/x')).rejects.toBeInstanceOf(ApiError);
    expect(seen).toEqual(['daily_cap_reached']);
    off();
  });
  it('returns JSON on success', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: 1 }), { status: 200 })));
    expect(await apiFetch<{ ok: number }>('/api/x')).toEqual({ ok: 1 });
  });
});
```

```tsx
// upgrade-dialog.test.tsx
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { UpgradeDialog } from './upgrade-dialog';
import { LIMIT_COPY } from './limit-copy';

it('has copy for every LimitCode', () => {
  expect(Object.keys(LIMIT_COPY).sort()).toEqual(['code_edit_locked','credits_exhausted','custom_domain_locked','daily_cap_reached','editor_limit','email_unverified','github_export_locked','integration_limit','model_tier_locked','project_limit','record_limit','site_limit','storage_limit']);
});
it('shows the required plan and price', () => {
  render(<UpgradeDialog open error={{ code: 'model_tier_locked', message: 'x', requiredPlan: 'starter' }} currentPlan="free" onOpenChange={() => {}} />);
  expect(screen.getByText('This model needs an upgrade')).toBeTruthy();
  expect(screen.getByText(/Starter/)).toBeTruthy();
  expect(screen.getByText(/\$15/)).toBeTruthy();
});
it('offers a top-up on paid plans when out of credits', () => {
  render(<UpgradeDialog open error={{ code: 'credits_exhausted', message: 'x' }} currentPlan="pro" onOpenChange={() => {}} />);
  expect(screen.getByRole('button', { name: /buy 100 credits/i })).toBeTruthy();
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/web exec vitest run src/lib/api-client.test.ts src/components/billing`
Expected: FAIL — modules missing.

- [ ] **Step 3: Implement the four files** with shadcn `Dialog`, `Button`, `Switch` from `@vb/ui`. `UpgradeProvider` subscribes with `onLimit` and renders one `UpgradeDialog`; it reads `currentPlan` from a server-provided prop.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/web exec vitest run src/lib src/components/billing`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib apps/web/src/components/billing "apps/web/src/app/(app)/layout.tsx" apps/web/src/components/editor packages/billing/package.json
git commit -m "web: upgrade dialog for every limit code"
```

---

### Task 13: Save code from the Monaco editor (gated by `codeEdit`)

**Files:**
- Create: `apps/web/src/app/api/projects/[projectId]/files/route.ts`, `apps/web/src/server/save-files.ts`
- Modify: `apps/web/src/components/editor/code-view.tsx`
- Test: `apps/web/src/server/save-files.test.ts`

**Interfaces:**
- Consumes: `assertCan` (`codeEdit`), `PLANS`; `getCurrentFiles`, `validatePath`, `putBlobs`, `createVersion`, `PATH_RULES` from `@vb/project-fs`; `requireUser`, `requireWorkspace`, `jsonError`.
- Produces:

```ts
export async function saveFiles(db: Db, args: { projectId: string; userId: string; plan: PlanId; baseVersionId: string; changes: Record<string, string | null> /* null = delete */ }): Promise<{ versionId: string }>;
```

Rules: `assertCan(plan, { kind: 'codeEdit' })` first. `baseVersionId` must equal `projects.current_version_id`, else throw a `conflict` error (409) so a save never overwrites an agent run's result. Every path passes `validatePath(path, 'write')`; file and project size limits from `PATH_RULES` apply (400 with the reason). Creates a version with `source: 'user'`, `summary: 'Edited <n> file(s) by hand'`, updates `projects.current_version_id`. Route: `PUT` body `{ baseVersionId, changes }` (zod) → `{ versionId }`. Also returns 409 while an agent run is `running` for the project.

`code-view.tsx`: accepts `canEdit: boolean`. When false, Monaco is `readOnly` and the toolbar shows a lock icon; clicking "Edit" calls `reportLimit({ code: 'code_edit_locked', message: '', requiredPlan: 'starter' })`. When true, a "Save" button (and Cmd/Ctrl+S) calls `apiFetch('PUT …/files')` with the dirty files, then triggers the Phase 1 preview rebuild.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest';
import { createTestDb, schema } from '@vb/db';
import { eq } from 'drizzle-orm';
import { LimitError } from '@vb/shared';
import { getCurrentFiles } from '@vb/project-fs';
import { seedProjectWithVersion as seedProject } from '@vb/db/testing'; // Phase 1 helper: project with a version
import { saveFiles } from './save-files';

describe('saveFiles', () => {
  it('blocks free plan with code_edit_locked', async () => {
    const db = await createTestDb();
    const p = await seedProject(db, { plan: 'free' });
    await expect(saveFiles(db, { projectId: p.projectId, userId: p.userId, plan: 'free', baseVersionId: p.versionId, changes: { 'src/App.tsx': 'x' } }))
      .rejects.toMatchObject({ code: 'code_edit_locked' });
  });
  it('creates a user version on starter', async () => {
    const db = await createTestDb();
    const p = await seedProject(db, { plan: 'starter' });
    const { versionId } = await saveFiles(db, { projectId: p.projectId, userId: p.userId, plan: 'starter', baseVersionId: p.versionId, changes: { 'src/App.tsx': 'export default () => null', 'src/pages/Home.tsx': null } });
    const cur = await getCurrentFiles(db, p.projectId);
    expect(cur.versionId).toBe(versionId);
    expect(cur.files['src/App.tsx']).toBe('export default () => null');
    expect(cur.files['src/pages/Home.tsx']).toBeUndefined();
    const [v] = await db.select().from(schema.projectVersions).where(eq(schema.projectVersions.id, versionId));
    expect(v.source).toBe('user');
  });
  it('rejects a stale base version', async () => {
    const db = await createTestDb();
    const p = await seedProject(db, { plan: 'starter' });
    await saveFiles(db, { projectId: p.projectId, userId: p.userId, plan: 'starter', baseVersionId: p.versionId, changes: { 'src/a.ts': '1' } });
    await expect(saveFiles(db, { projectId: p.projectId, userId: p.userId, plan: 'starter', baseVersionId: p.versionId, changes: { 'src/a.ts': '2' } }))
      .rejects.toThrow(/changed since/i);
  });
  it('rejects read-only paths', async () => {
    const db = await createTestDb();
    const p = await seedProject(db, { plan: 'starter' });
    await expect(saveFiles(db, { projectId: p.projectId, userId: p.userId, plan: 'starter', baseVersionId: p.versionId, changes: { 'package.json': '{}' } }))
      .rejects.toThrow();
  });
});
```

`seedProjectWithVersion(db, { plan })` comes from `@vb/db/testing` (Phase 1, spec 21.1).

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @vb/web exec vitest run src/server/save-files.test.ts`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement `saveFiles`, the route, and the `code-view.tsx` changes.** Add `ConflictError` to `apps/web/src/server/http.ts` (maps to 409, code `conflict`).

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @vb/web exec vitest run src/server/save-files.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/server apps/web/src/app/api/projects apps/web/src/components/editor/code-view.tsx apps/web/test
git commit -m "web: save hand-edited code on paid plans"
```

---

### Task 14: Usage page and admin economics page

**Files:**
- Create: `packages/billing/src/economics.ts`, `apps/web/src/app/(app)/settings/billing/page.tsx`, `apps/web/src/app/(admin)/admin/economics/page.tsx`, `apps/web/src/server/usage.ts`
- Test: `packages/billing/src/economics.test.ts`, `apps/web/src/server/usage.test.ts`

**Interfaces:**
- Produces:

```ts
// @vb/billing
export type EconomicsRow = { plan: PlanId; tier: ModelTier; runs: number; creditsNet: number; costUsdMicros: number; revenueCents: number; marginPct: number | null };
export async function getEconomics(db: Db, since: Date): Promise<EconomicsRow[]>;
// revenueCents = creditsNet * pricePerCreditCents(plan, 'month'), free = 0; marginPct = null when revenue is 0, else round(100 * (1 - cost/revenue)) with cost in cents
// creditsNet = credits_charged - credits_refunded; plan = the workspace's current plan; grouped by (plan, tier); rows sorted by PLAN_ORDER then tier order

// apps/web/src/server/usage.ts
export type UsageSummary = {
  plan: PlanId; interval: 'month' | 'year' | null; periodEnd: Date | null;
  balance: { total: number; byKind: Record<'monthly' | 'topup' | 'bonus', number> };
  monthlyAllowance: number; usedThisPeriod: number; dailyCap: number | null; usedToday: number;
  recent: { runId: string; projectName: string; tier: ModelTier; credits: number; status: string; at: Date }[]; // last 20
};
export async function getUsageSummary(db: Db, workspaceId: string, now?: Date): Promise<UsageSummary>;
```

`/settings/billing` (server component, `requireUser` + `requireWorkspace`): plan card with price and period end, a credit bar (`usedThisPeriod` / `monthlyAllowance`, plus top-up and bonus balances), the daily bar on free, buttons "Upgrade" (opens `UpgradeDialog` with `credits_exhausted`-style copy via a `requiredPlan` of the next plan), "Buy 100 credits" (paid), "Manage billing" (portal, when a Stripe customer exists), the recent runs table, and a plan comparison table built from `PLANS` (every row of spec table 3.1).

`/admin/economics` (server component, 404 unless `user.role === 'admin'`): range picker (7 / 30 / 90 days, default 30), the `getEconomics` table with total row, cells under 55% margin shown in red (spec goal 4), the current hourly AI spend from `checkSpend(..., { dryRun: true })` (Task 15), and a "Resume free runs" button shown when `kill:free-runs` is set (calls `DELETE /api/admin/kill-switch`).

- [ ] **Step 1: Write the failing tests**

```ts
// economics.test.ts
import { expect, it } from 'vitest';
import { createTestDb } from '@vb/db';
import { seedWorkspace, seedRun } from '@vb/db/testing';
import { getEconomics } from './index';

it('groups runs by plan and tier with margin', async () => {
  const db = await createTestDb();
  const s = await seedWorkspace(db, { plan: 'starter' });
  const f = await seedWorkspace(db, { plan: 'free' });
  await seedRun(db, { workspaceId: s.workspaceId, tier: 'smart', creditsCharged: 8, costUsdMicros: 300_000 });
  await seedRun(db, { workspaceId: s.workspaceId, tier: 'smart', creditsCharged: 8, creditsRefunded: 8, costUsdMicros: 10_000 });
  await seedRun(db, { workspaceId: f.workspaceId, tier: 'fast', creditsCharged: 1, costUsdMicros: 20_000 });
  const rows = await getEconomics(db, new Date(0));
  expect(rows).toEqual([
    { plan: 'free', tier: 'fast', runs: 1, creditsNet: 1, costUsdMicros: 20_000, revenueCents: 0, marginPct: null },
    { plan: 'starter', tier: 'smart', runs: 2, creditsNet: 8, costUsdMicros: 310_000, revenueCents: 48, marginPct: 35 },
  ]);
});
```

```ts
// usage.test.ts
import { expect, it } from 'vitest';
import { createTestDb } from '@vb/db';
import { grantCredits, spendCredits } from '@vb/billing';
import { seedWorkspace } from '@vb/db/testing';
import { getUsageSummary } from './usage';

it('reports balance, period use and today use for free', async () => {
  const db = await createTestDb();
  const { workspaceId } = await seedWorkspace(db, { plan: 'free' });
  const now = new Date(Date.UTC(2026, 11, 13, 12));
  await grantCredits(db, { workspaceId, kind: 'monthly', amount: 30, expiresAt: new Date(Date.UTC(2027, 0, 12)), sourceRef: null });
  await spendCredits(db, { workspaceId, amount: 1, reason: 'agent_message', refId: 'r1', plan: 'free', now });
  const u = await getUsageSummary(db, workspaceId, now);
  expect(u).toMatchObject({ plan: 'free', monthlyAllowance: 30, usedThisPeriod: 1, dailyCap: 5, usedToday: 1, balance: { total: 29 } });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/billing exec vitest run src/economics.test.ts && pnpm --filter @vb/web exec vitest run src/server/usage.test.ts`
Expected: FAIL — functions missing.

- [ ] **Step 3: Implement `getEconomics`, `getUsageSummary` and both pages.** `usedThisPeriod` = credits spent (net of refunds) since the start of the current `monthly` bucket (its `created_at`), or 0 when none is live.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/billing exec vitest run src/economics.test.ts && pnpm --filter @vb/web exec vitest run src/server/usage.test.ts`
Expected: PASS.

- [ ] **Step 5: Check the pages render**

Run: `pnpm --filter @vb/web build`
Expected: build succeeds; `/settings/billing` and `/admin/economics` listed as dynamic routes.

- [ ] **Step 6: Commit**

```bash
git add packages/billing/src/economics.ts packages/billing/src/economics.test.ts apps/web/src/server/usage.ts apps/web/src/server/usage.test.ts "apps/web/src/app/(app)/settings/billing" "apps/web/src/app/(admin)/admin/economics"
git commit -m "web: usage page and admin economics page"
```

---

### Task 15: AI spend alarm and kill switch

**Files:**
- Modify: `packages/billing/src/spend-alarm.ts` (created as a constant in Task 6)
- Create: `apps/worker/src/jobs/ai-spend-alarm.ts`, `apps/web/src/app/api/admin/kill-switch/route.ts`
- Modify: `apps/worker/src/jobs/index.ts`, `apps/worker/src/deps.ts` (add `alarmUsd: number`, `adminEmails: string[]` from `AI_HOURLY_SPEND_ALARM_USD`, `ADMIN_ALERT_EMAILS`), `packages/email` templates (`spendAlarm`)
- Test: `packages/billing/src/spend-alarm.test.ts`

**Interfaces:**
- Produces:

```ts
export const KILL_FREE_RUNS_KEY = 'kill:free-runs';
export type SpendLevel = 'ok' | 'alarm' | 'kill';
export async function checkSpend(deps: { db: Db; redis: Redis; mailer: Mailer | null; alarmUsd: number; adminEmails: string[] }, opts?: { now?: Date; dryRun?: boolean }): Promise<{ hourUsd: number; level: SpendLevel }>;
```

Logic: `hourUsd` = `SUM(cost_usd_micros) / 1e6` over `agent_runs` with `started_at > now - 1h`. `level` = `kill` if `hourUsd > 2 * alarmUsd`, `alarm` if `> alarmUsd`, else `ok`. Unless `dryRun`: on `alarm` or `kill`, send `templates.spendAlarm(hourUsd, level)` to every admin email at most once per clock hour (Redis `SET alarm:sent:<YYYY-MM-DDTHH> 1 NX EX 3600`); on `kill`, `SET kill:free-runs 1` (no expiry — an admin clears it). The flag is never cleared automatically. Worker: `boss.work(JOBS.aiSpendAlarm, …)`, `boss.schedule(JOBS.aiSpendAlarm, '*/15 * * * *')`. Route `DELETE /api/admin/kill-switch`: admin only, `redis.del(KILL_FREE_RUNS_KEY)`, returns `{ ok: true }`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest';
import { createTestDb, createRedis } from '@vb/db';
import { createMailer, readTestInbox } from '@vb/email';
import { seedWorkspace, seedRun } from '@vb/db/testing';
import { checkSpend, KILL_FREE_RUNS_KEY } from './index';

async function setup(costs: number[]) {
  const db = await createTestDb();
  const redis = createRedis('memory://');
  const mailer = createMailer({ transport: 'memory', redis });
  const { workspaceId } = await seedWorkspace(db);
  for (const c of costs) await seedRun(db, { workspaceId, tier: 'fast', creditsCharged: 1, costUsdMicros: c, startedAt: new Date() });
  return { db, redis, mailer, deps: { db, redis, mailer, alarmUsd: 10, adminEmails: ['ops@virtuosobuild.com'] } };
}

describe('checkSpend', () => {
  it('is ok under the alarm', async () => {
    const { deps } = await setup([5_000_000]);
    expect(await checkSpend(deps)).toEqual({ hourUsd: 5, level: 'ok' });
  });
  it('alarms once per hour without killing', async () => {
    const { deps, redis } = await setup([12_000_000]);
    expect((await checkSpend(deps)).level).toBe('alarm');
    await checkSpend(deps);
    expect(await readTestInbox(redis, 'ops@virtuosobuild.com')).toHaveLength(1);
    expect(await redis.get(KILL_FREE_RUNS_KEY)).toBeNull();
  });
  it('sets the kill flag above twice the alarm', async () => {
    const { deps, redis } = await setup([21_000_000]);
    expect((await checkSpend(deps)).level).toBe('kill');
    expect(await redis.get(KILL_FREE_RUNS_KEY)).toBe('1');
  });
  it('dry run changes nothing', async () => {
    const { deps, redis } = await setup([21_000_000]);
    await checkSpend(deps, { dryRun: true });
    expect(await redis.get(KILL_FREE_RUNS_KEY)).toBeNull();
    expect(await readTestInbox(redis, 'ops@virtuosobuild.com')).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @vb/billing exec vitest run src/spend-alarm.test.ts`
Expected: FAIL — `checkSpend` missing.

- [ ] **Step 3: Implement `checkSpend`, the worker job, the admin route and the email template.**

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @vb/billing exec vitest run src/spend-alarm.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Add the real-Postgres concurrency run to CI**

In `.github/workflows/ci.yml`, add a `postgres:17` service and env `TEST_PG_URL=postgres://postgres:postgres@localhost:5432/postgres` for the test step, so `spend.pg.test.ts` (Task 5) runs against real row locks.

- [ ] **Step 6: Run the full phase check**

Run: `pnpm turbo typecheck test --filter=@vb/billing --filter=@vb/db --filter=@vb/agent --filter=@vb/worker --filter=@vb/web`
Expected: all tasks pass.

- [ ] **Step 7: Commit**

```bash
git add packages/billing/src/spend-alarm.ts packages/billing/src/spend-alarm.test.ts apps/worker apps/web/src/app/api/admin packages/email .github/workflows/ci.yml
git commit -m "billing: hourly AI spend alarm with free-run kill switch"
```

---

## Phase exit checklist

- [ ] `pnpm --filter @vb/billing stripe:sync` run against the Stripe test account; 7 prices exist with the right lookup keys.
- [ ] Stripe CLI `stripe listen --forward-to localhost:3000/api/stripe/webhook` + test checkout for Starter monthly → workspace shows Starter and 250 credits.
- [ ] Free account: sixth message in a day shows the "Daily limit reached" dialog.
- [ ] Choosing Smart on Free shows "This model needs an upgrade".
- [ ] Cancel the test subscription in the portal → workspace returns to Free at period end; top-up credits remain.
- [ ] `/admin/economics` shows the test runs with cost and margin.
