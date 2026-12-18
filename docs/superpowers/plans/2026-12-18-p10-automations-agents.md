# Phase 10 — Automations and Agents Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let every workspace run its business on autopilot. Users build **flows** (a trigger, then steps) and **agents** (instructions plus tools) that react to their own site and app: a new record, a paid order, a booking, a form, a schedule or a webhook. Steps send email, post to Slack, call any HTTP API, write app records, draft social posts and ask Claude. Each run is logged step by step. A user can test a step, publish a flow, pause it, and replay a failed run.

**Architecture:** A new package `@vb/automations` holds everything that is pure: the flow graph types, the typed edit operations (`applyOperation`), the `{{ }}` template resolver, the integration SDK (`defineIntegration`) with the v1 integrations, and the engine (`executeFlow`). The engine runs inside `apps/worker` as the pg-boss job `automation.run`. It walks one versioned JSON graph, stores each step's output in `automation_runs.steps`, and pauses by writing a row in `automation_waitpoints` (delays, approvals, agent steps). A paused run has no live process; resuming puts the job back on the queue, and the engine skips the steps that are already done. Webhooks come in through `apps/data-api`. Record, order and booking events come from the code that already writes those rows, through `emitAutomationEvent`. Agents use the Phase 1 `ModelClient` with integration actions as tools and run as the job `automation.agentRun`. `apps/web` gets the `/automations` area: Agents, Flows, Runs, Connections and Templates.

**Tech Stack:** TypeScript strict, Next.js 16 App Router, Hono, pg-boss, Drizzle + PGlite, Vitest, Anthropic SDK through `ModelClient`, `cron-parser`, Node `crypto` (through `@vb/secrets`), `ipaddr.js` (SSRF guard), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-13-virtuosobuild-design.md` (sections 3, 7, 8, 10, 14, 15, 17, 18, 21, 24, 25.2–25.5, 27)

**Design source:** ideas taken from a study of Activepieces (MIT parts only, commit `23c5148`). No Activepieces code is copied. We do not read or reuse anything under their `packages/ee/` or `server/api/src/app/ee/`, which use a paid license. What we borrowed: one JSON graph per flow version edited only through typed operations; draft and locked versions; linked-list steps with stable names (`step_1`); `{{step_1.x}}` references with a censored copy for logs; integrations that declare props, auth, actions and triggers in code; schedule as a kind of polling trigger; pausing as data (waitpoints) and resuming by replay; agents as a pausing step; encrypted connections with lazy token refresh under a lock. What we left out in v1: code steps, installable integrations, OAuth2 connections, parallel branches, batch processing, an MCP server.

**Assumes done:** Phases 0–8 and Phase 1.5 (Phase 9 is not needed). Needed most: `@vb/db` (`newId`, `rateLimit`, `createTestDb`), `@vb/billing` (`PLANS`, `assertCan`, `chargeAction`, `refundAction`, `finishAction`, `MODEL_TIERS`, `costUsdMicros`), `@vb/secrets` (`encryptSecret`, `decryptSecret`, P6), `@vb/agent-core` (`ModelClient`, `FakeModelClient`), `@vb/email` (`Mailer`), `@vb/growth` (Capybaroar client, P7), the data API entity routes and `validateRecordData` (P4), the order and booking state changes (P8), `getBoss()` (P3). Where this plan names an earlier file, use the path that phase actually created if it differs; function names are fixed by the spec.

## Global Constraints

- TypeScript `strict: true`; every package exports from `src/index.ts` only; no deep imports across packages (except `@vb/db/testing` in tests).
- IDs come from `newId()`. Step names match `^(trigger|step_[1-9][0-9]{0,3})$`. A step keeps its name for life; deleted names are never reused inside one flow.
- A flow graph is changed only through `applyOperation`. The API never accepts a whole graph from the browser, except `import_flow` from a template or from "Build with AI", which runs `validateGraph` first.
- `GRAPH_SCHEMA_VERSION = 1`. Every stored graph carries it. Later phases add migrations in `packages/automations/src/graph/migrations/`.
- All plan numbers live in `packages/billing/src/plans.ts`; action prices in `packages/billing/src/actions.ts`.
- Run limits per run (in `ENGINE_LIMITS`): 100 executed steps, 100 loop items, 64 KB per step output, 1 MB for the whole `steps` object, 5 minutes of work per leg, 30 days for any one wait. Over the output limits the run ends `log_too_large`.
- Connection secrets are stored only as `encryptSecret(JSON.stringify(value), SECRETS_ENCRYPTION_KEY)`. API responses, run logs and agent transcripts never contain a secret. Logs store the censored input, where every connection value is `'**REDACTED**'`.
- HTTP calls made by flows go through `safeFetch`: `https:` only in production, no private, loopback, link-local or metadata IP addresses (checked after DNS lookup), 15-second timeout, 5 MB response cap, at most 3 redirects, each one checked again.
- Webhook bodies are capped at 256 KB. Each flow takes at most 60 webhook calls per minute (`rateLimit(redis, 'hook:' + flowId, 60, 60)`).
- AI steps charge `automation.ai` through `chargeAction` before the model call and refund on failure. Agent runs charge `agent.run.fast` or `agent.run.smart` the same way. No other step costs credits.
- Tests never call Anthropic, Slack, Resend, Capybaroar or any real HTTP host. Use `FakeModelClient`, the memory mailer, a fake Capybaroar client and an injected `fetch`.
- Worker job handlers are idempotent: they read the run's status first and return early if the run is already finished or another leg holds its lock.
- API writes keep `rateLimit(redis, 'api:' + userId, 120, 60)`.

## Review Focus

1. **A run pauses and resumes twice:** a flow has `delay 1 minute`, then `approval`, then `send email`. Expected: one run row goes `running → paused → running → paused → running → succeeded`; the email is sent once; the trigger and delay steps run once each; `resume_count` is 2. Tests in Tasks 9 and 10.
2. **Secrets leaking into logs:** an HTTP step puts `{{connections.my_api.token}}` in a header. Expected: the real request has the token; `automation_runs.steps.step_1.input` shows `'**REDACTED**'`; the run detail API and an agent transcript never show it. Tests in Tasks 5, 8 and 13.
3. **SSRF through the HTTP step:** a user points the HTTP step at `http://169.254.169.254/` or at a public host that redirects to `10.0.0.1`. Expected: both fail with `blocked_address` and no request reaches the private host. Test in Task 7.
4. **Webhook floods and duplicates:** 61 calls in one minute and two calls with the same `X-Idempotency-Key`. Expected: call 61 gets 429; the second duplicate gets 200 with `{ duplicate: true }` and makes no run. Tests in Task 11.
5. **Editing a published flow:** the user edits a flow whose published version is live. Expected: the edit lands in a new draft; production webhooks keep running the locked version until the next publish; test calls run the draft. Test in Task 12.
6. **Limits:** a Free workspace with 2 enabled flows tries to enable a third; a workspace at its monthly run limit gets a webhook. Expected: `LimitError('automation_flow_limit')` with `requiredPlan: 'starter'`; the webhook answers 402 and no run is made; the owner gets one email per period. Tests in Tasks 2 and 10.

---

## File Map

| Path | Responsibility |
|---|---|
| `packages/shared/src/automations.ts` | Flow graph types, run statuses, operation union, zod schemas, job names, limit codes |
| `packages/shared/src/{errors,jobs,phase6}.ts` | (modify) new `LimitCode`s, `JOBS`, `CreditAction`s |
| `packages/billing/src/plans.ts` | (modify) 5 new `PlanLimits` fields |
| `packages/billing/src/actions.ts` | (modify) `automation.ai`, `agent.run.fast`, `agent.run.smart` |
| `packages/billing/src/automations.ts` | `countAutomationRun`, `assertAutomationRunAllowed` |
| `packages/db/src/schema/automations.ts` | the 9 new tables |
| `packages/db/src/testing.ts` | (modify) `seedFlow`, `seedConnection`, `seedAgent`, `seedFlowRun` |
| `packages/automations/src/graph/*` | `FlowGraph` helpers, `applyOperation`, `validateGraph`, `walkSteps` |
| `packages/automations/src/template/*` | `parsePath`, `resolveValue`, `resolveInput` (real and censored) |
| `packages/automations/src/sdk/*` | `defineIntegration`, `Prop` builders, `IntegrationContext` |
| `packages/automations/src/integrations/*` | `core`, `http`, `email`, `ai`, `slack`, `records`, `commerce`, `capybaroar`, `REGISTRY` |
| `packages/automations/src/net/safe-fetch.ts` | `safeFetch` with SSRF guard |
| `packages/automations/src/engine/*` | `executeFlow`, router, loop, retries, waitpoints, `ENGINE_LIMITS` |
| `packages/automations/src/agents/*` | `runAutomationAgent`, tool building, transcript |
| `packages/automations/src/templates/*` | the 8 official flow templates |
| `packages/automations/src/build-with-ai.ts` | prompt + `import_flow` validation for "Build with AI" |
| `apps/worker/src/jobs/automation-*.ts` | `automation.run`, `automation.tick`, `automation.event`, `automation.agentRun`, `automation.sweep`, `automation.cleanup` |
| `apps/worker/src/automations/deps.ts` | builds `EngineDeps` from `WorkerDeps` |
| `apps/data-api/src/routes/hooks.ts` | `POST /v1/hooks/:flowId/:token` (async, sync, test) |
| `apps/data-api/src/automations/emit.ts` | `emitAutomationEvent` used after record writes |
| `apps/web/src/server/automations/*.ts` | flows, versions, runs, connections, agents, templates server logic |
| `apps/web/src/app/api/automations/**` | REST routes (listed per task) |
| `apps/web/src/app/(app)/automations/**` | pages: agents, flows, builder, runs, connections, templates |
| `apps/web/src/components/automations/*` | sidebar, agent card, step list, props form, data selector, run viewer |
| `packages/email/src/templates.ts` | (modify) `automationFailed`, `automationLimitReached`, `automationApproval` |
| `e2e/tests/automations.spec.ts` | end-to-end checks |

---

### Task 1: Shared names for automations

**Files:**
- Create: `packages/shared/src/automations.ts`, `packages/shared/src/automations.test.ts`
- Modify: `packages/shared/src/index.ts`, `packages/shared/src/errors.ts`, `packages/shared/src/jobs.ts`, `packages/shared/src/phase6.ts` (`CreditAction`)

**Interfaces:**
- Produces (spec 27.3, exact):

```ts
export const GRAPH_SCHEMA_VERSION = 1;
export type StepName = string; // 'trigger' | `step_${number}`

export type TriggerStep = {
  name: 'trigger'; kind: 'trigger'; displayName: string;
  integration: string | null; trigger: string | null; // null + null = empty trigger
  input: Record<string, unknown>; sampleData: unknown | null;
  next: ActionStep | null;
};
export type ActionStep =
  | { name: StepName; kind: 'action'; displayName: string; skip: boolean;
      integration: string; action: string; input: Record<string, unknown>;
      onError: { retries: 0 | 1 | 2 | 3; continue: boolean };
      next: ActionStep | null }
  | { name: StepName; kind: 'router'; displayName: string; skip: boolean;
      branches: RouterBranch[]; // last one is always the fallback
      next: ActionStep | null }
  | { name: StepName; kind: 'loop'; displayName: string; skip: boolean;
      items: string; // a template that must resolve to an array
      body: ActionStep | null;
      next: ActionStep | null };
export type RouterBranch = { label: string; when: ConditionGroup[] | 'fallback'; first: ActionStep | null };
export type ConditionGroup = Condition[]; // groups are OR-ed, conditions inside a group are AND-ed
export type Condition = { left: string; op: ConditionOp; right?: string };
export type ConditionOp =
  | 'text_equals' | 'text_not_equals' | 'text_contains' | 'text_not_contains' | 'text_starts_with'
  | 'number_eq' | 'number_gt' | 'number_lt' | 'exists' | 'not_exists' | 'is_true' | 'is_false'
  | 'date_before' | 'date_after' | 'list_contains' | 'list_empty' | 'list_not_empty';
export type FlowGraph = { schemaVersion: 1; trigger: TriggerStep };

export type FlowOperation =
  | { op: 'set_trigger'; integration: string | null; trigger: string | null; input: Record<string, unknown> }
  | { op: 'add_step'; after: StepName | { router: StepName; branch: number } | { loop: StepName }; step: NewStep }
  | { op: 'update_step'; name: StepName; displayName?: string; input?: Record<string, unknown>; onError?: ActionStepOnError; items?: string }
  | { op: 'delete_step'; name: StepName }
  | { op: 'move_step'; name: StepName; after: StepName | { router: StepName; branch: number } | { loop: StepName } }
  | { op: 'set_skip'; name: StepName; skip: boolean }
  | { op: 'add_branch'; router: StepName; label: string; when: ConditionGroup[] }
  | { op: 'update_branch'; router: StepName; branch: number; label?: string; when?: ConditionGroup[] }
  | { op: 'delete_branch'; router: StepName; branch: number }
  | { op: 'save_sample'; sampleData: unknown }
  | { op: 'import_flow'; graph: FlowGraph };
export type NewStep =
  | { kind: 'action'; integration: string; action: string; displayName?: string; input?: Record<string, unknown> }
  | { kind: 'router'; displayName?: string }
  | { kind: 'loop'; items: string; displayName?: string };
export type ActionStepOnError = { retries: 0 | 1 | 2 | 3; continue: boolean };

export type FlowStatus = 'enabled' | 'disabled';
export type VersionState = 'draft' | 'locked';
export type RunEnv = 'production' | 'test';
export type FlowRunStatus =
  | 'queued' | 'running' | 'paused' | 'succeeded' | 'failed' | 'timeout'
  | 'canceled' | 'limit_reached' | 'log_too_large' | 'internal_error';
export type StepRunStatus = 'succeeded' | 'failed' | 'paused' | 'skipped';
export type StepResult = {
  status: StepRunStatus; input: unknown /* censored */; output: unknown;
  error?: string; durationMs: number; attempts: number;
  iterations?: Record<StepName, StepResult>[]; // loops only
  branch?: number;                              // routers only
};
export type WaitpointKind = 'delay' | 'approval' | 'webhook' | 'agent';
export type ConnectionKind = 'secret_text' | 'basic' | 'custom';
export type AgentToolRef = { integration: string; action: string; fixed: Record<string, unknown> };
export type AgentOutputField = { name: string; description: string; type: 'text' | 'number' | 'boolean' | 'list' };
export type AgentTranscriptItem =
  | { type: 'text'; text: string }
  | { type: 'tool'; tool: string; input: unknown /* censored */; output: unknown; ok: boolean; ms: number };
export type AutomationEvent =
  | { kind: 'record.created' | 'record.updated' | 'record.deleted'; projectId: string; entity: string; record: Record<string, unknown> }
  | { kind: 'order.paid' | 'order.shipped'; projectId: string; order: Record<string, unknown> }
  | { kind: 'booking.created' | 'booking.canceled'; projectId: string; booking: Record<string, unknown> };
```

- zod: `flowGraphSchema` (recursive with `z.lazy`, hand-written TS type above, `z.ZodType<FlowGraph>`), `flowOperationSchema`, `conditionSchema`, `agentToolRefSchema`, `agentOutputFieldSchema` (`name` matches `^[a-z][a-z0-9_]{0,39}$`, max 12 fields), `automationEventSchema`, `stepNameSchema`.
- `LimitCode` adds `'automation_flow_limit' | 'automation_run_limit' | 'automation_agent_limit' | 'automation_schedule_limit'`.
- `CreditAction` adds `'automation.ai' | 'agent.run.fast' | 'agent.run.smart'`.
- `JOBS` adds `automationRun: 'automation.run'`, `automationTick: 'automation.tick'`, `automationEvent: 'automation.event'`, `automationAgentRun: 'automation.agentRun'`, `automationSweep: 'automation.sweep'`, `automationCleanup: 'automation.cleanup'`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import {
  GRAPH_SCHEMA_VERSION, flowGraphSchema, flowOperationSchema, stepNameSchema,
  agentOutputFieldSchema, automationEventSchema, JOBS, CREDIT_ACTIONS, LimitError,
} from './index';

const graph = {
  schemaVersion: 1,
  trigger: {
    name: 'trigger', kind: 'trigger', displayName: 'Webhook', integration: 'core', trigger: 'webhook',
    input: {}, sampleData: null,
    next: {
      name: 'step_1', kind: 'router', displayName: 'Route', skip: false,
      branches: [
        { label: 'Big', when: [[{ left: '{{trigger.body.total}}', op: 'number_gt', right: '100' }]], first: null },
        { label: 'Otherwise', when: 'fallback', first: null },
      ],
      next: null,
    },
  },
};

describe('automation shared names', () => {
  it('parses a nested graph', () => {
    expect(GRAPH_SCHEMA_VERSION).toBe(1);
    expect(flowGraphSchema.parse(graph)).toEqual(graph);
  });
  it('rejects a router without a fallback last', () => {
    const bad = structuredClone(graph);
    (bad.trigger.next as any).branches.reverse();
    expect(() => flowGraphSchema.parse(bad)).toThrow(/fallback/);
  });
  it('checks step names', () => {
    expect(stepNameSchema.parse('step_12')).toBe('step_12');
    expect(() => stepNameSchema.parse('step_0')).toThrow();
    expect(() => stepNameSchema.parse('Step 1')).toThrow();
  });
  it('parses operations', () => {
    expect(flowOperationSchema.parse({ op: 'delete_step', name: 'step_3' })).toEqual({ op: 'delete_step', name: 'step_3' });
    expect(() => flowOperationSchema.parse({ op: 'rename_flow' })).toThrow();
  });
  it('limits agent output fields', () => {
    expect(() => agentOutputFieldSchema.parse({ name: 'Bad Name', description: 'x', type: 'text' })).toThrow();
  });
  it('parses events', () => {
    expect(automationEventSchema.parse({ kind: 'order.paid', projectId: 'p', order: { id: 'o' } }).kind).toBe('order.paid');
  });
  it('adds jobs, actions and limit codes', () => {
    expect(JOBS.automationRun).toBe('automation.run');
    expect(JOBS.automationAgentRun).toBe('automation.agentRun');
    expect(CREDIT_ACTIONS).toContain('agent.run.smart');
    expect(new LimitError('automation_flow_limit', 'starter', 'x').code).toBe('automation_flow_limit');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/shared exec vitest run src/automations.test.ts`
Expected: FAIL — `GRAPH_SCHEMA_VERSION` is not exported.

- [ ] **Step 3: Implement**

Write the types above by hand (recursive `z.infer` is slow and can run the type checker out of memory). Build the schemas with `z.lazy`. The router refinement:

```ts
const routerSchema = z.object({
  name: stepNameSchema, kind: z.literal('router'), displayName: z.string().min(1).max(80), skip: z.boolean(),
  branches: z.array(branchSchema).min(2).max(10),
  next: z.lazy(() => actionStepSchema.nullable()),
}).refine((r) => r.branches.at(-1)!.when === 'fallback' && r.branches.slice(0, -1).every((b) => b.when !== 'fallback'), {
  message: 'A router needs exactly one fallback branch, and it must be last',
});
```

`input` values are `z.record(z.string(), z.unknown())` with a JSON size check of 32 KB per step. Add the new names to `JOBS`, `LimitCode` and `CREDIT_ACTIONS`, and export everything from `index.ts`.

- [ ] **Step 4: Run tests**

Run: `pnpm --filter @vb/shared exec vitest run`
Expected: PASS. Update the job count test from Phase 6 (`8 + 17` becomes `8 + 17 + 6`).

- [ ] **Step 5: Commit**

```bash
git add packages/shared
git commit -m "feat(shared): automation graph, operations, events and job names"
```

---

### Task 2: Plan limits, action credits and run counting

**Files:**
- Modify: `packages/billing/src/plans.ts`, `packages/billing/src/actions.ts`, `packages/billing/src/gating.ts`, `packages/billing/src/index.ts`, `apps/web/src/features/billing/limit-copy.ts` (`LIMIT_COPY`)
- Create: `packages/billing/src/automations.ts`, `packages/billing/src/automations.test.ts`

**Interfaces:**
- New `PlanLimits` fields (spec 27.2):

| Field | Free | Starter | Pro | Business | Agency |
|---|---|---|---|---|---|
| `automationActiveFlows` | 2 | 10 | 50 | 200 | 500 |
| `automationRunsPerMonth` | 100 | 2,000 | 20,000 | 100,000 | 300,000 |
| `automationAgents` | 1 | 5 | 20 | 50 | 200 |
| `automationMinScheduleMinutes` | 60 | 15 | 5 | 1 | 1 |
| `automationRetentionDays` | 7 | 14 | 30 | 90 | 90 |

- `ACTION_CREDITS` adds `'automation.ai': 1`, `'agent.run.fast': 2`, `'agent.run.smart': 10`. Agents on Free may use `fast` only (same rule as `modelTiers`).
- `PlanCheck` adds `{ kind: 'automationFlowCount'; current: number }`, `{ kind: 'automationAgentCount'; current: number }`, `{ kind: 'automationSchedule'; everyMinutes: number }`.
- `countAutomationRun(db, { workspaceId, plan, now }): Promise<{ ok: true; used: number } | { ok: false; used: number; firstOver: boolean }>` — one upsert on `automation_usage` (`workspace_id`, `period_start`) that adds 1 to `runs` only if `runs < limit`. `firstOver` is true only on the first refusal of the period (column `over_notified_at` set in the same statement), so the owner gets one email.
- `assertAutomationRunAllowed` is the throwing form: `LimitError('automation_run_limit', nextPlanWithMore)`.
- `LIMIT_COPY` adds copy for the four new codes, for example `automation_flow_limit`: "Your plan runs {limit} flows at once. Upgrade to run more, or turn one off."

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { createTestDb } from '@vb/db';
import { seedUser, seedWorkspace } from '@vb/db/testing';
import { PLANS, ACTION_CREDITS, assertCan, countAutomationRun, LimitError } from './index';

describe('automation limits', () => {
  it('has the new plan fields', () => {
    expect(PLANS.free.automationActiveFlows).toBe(2);
    expect(PLANS.pro.automationRunsPerMonth).toBe(20_000);
    expect(PLANS.business.automationMinScheduleMinutes).toBe(1);
    expect(ACTION_CREDITS['agent.run.smart']).toBe(10);
  });
  it('blocks a third flow on Free and names Starter', () => {
    expect(() => assertCan('free', { kind: 'automationFlowCount', current: 2 })).toThrow(LimitError);
    try { assertCan('free', { kind: 'automationFlowCount', current: 2 }); } catch (e) {
      expect((e as LimitError).requiredPlan).toBe('starter');
    }
    expect(() => assertCan('starter', { kind: 'automationFlowCount', current: 2 })).not.toThrow();
  });
  it('blocks a 5-minute schedule on Starter', () => {
    expect(() => assertCan('starter', { kind: 'automationSchedule', everyMinutes: 5 })).toThrow(LimitError);
    expect(() => assertCan('pro', { kind: 'automationSchedule', everyMinutes: 5 })).not.toThrow();
  });
  it('counts runs up to the limit and flags the first refusal once', async () => {
    const db = await createTestDb();
    const { userId } = await seedUser(db);
    const { workspaceId } = await seedWorkspace(db, { ownerUserId: userId, plan: 'free' });
    const now = new Date('2026-12-18T10:00:00Z');
    for (let i = 0; i < 100; i++) expect((await countAutomationRun(db, { workspaceId, plan: 'free', now })).ok).toBe(true);
    const a = await countAutomationRun(db, { workspaceId, plan: 'free', now });
    const b = await countAutomationRun(db, { workspaceId, plan: 'free', now });
    expect(a).toEqual({ ok: false, used: 100, firstOver: true });
    expect(b).toEqual({ ok: false, used: 100, firstOver: false });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/billing exec vitest run src/automations.test.ts`
Expected: FAIL — `automationActiveFlows` is undefined.

- [ ] **Step 3: Implement**

Add the fields to every plan. The period start is the workspace's current credit period start (same helper `useIntegrationCall` uses). The counting statement:

```sql
insert into automation_usage (workspace_id, period_start, runs)
values ($1, $2, 1)
on conflict (workspace_id, period_start) do update
  set runs = automation_usage.runs + 1
  where automation_usage.runs < $3
returning runs;
```

When no row comes back, run a second statement that sets `over_notified_at = now()` where it is null and returns whether it changed. That result is `firstOver`. Map the `PlanCheck` kinds in `gating.ts` and pick `requiredPlan` as the cheapest plan in `PLAN_ORDER` whose limit allows it.

- [ ] **Step 4: Run tests**

Run: `pnpm --filter @vb/billing exec vitest run`
Expected: PASS. (This test needs the `automation_usage` table; if you work in task order, do Task 3 first or stub the table in this step and finish it in Task 3.)

- [ ] **Step 5: Commit**

```bash
git add packages/billing apps/web/src/features/billing
git commit -m "feat(billing): automation plan limits, action credits and run counting"
```

---

### Task 3: Tables and seed helpers

**Files:**
- Create: `packages/db/src/schema/automations.ts`, migration `packages/db/drizzle/00xx_automations.sql` (generated)
- Modify: `packages/db/src/schema/index.ts`, `packages/db/src/testing.ts`
- Test: `packages/db/src/schema/automations.test.ts`

**Interfaces (spec 27.4, exact):**

- `automation_flows`: `id`, `workspace_id → workspaces.id`, `project_id → projects.id null` (the site or app the flow belongs to; null for workspace flows), `name text not null`, `status text not null default 'disabled'`, `published_version_id text null`, `trigger_key text null` (for example `core.schedule`, `records.created`; copied from the published version for fast lookups), `trigger_project_id text null`, `trigger_entity text null`, `next_fire_at timestamptz null` (schedules only), `hook_token_hash text not null` (sha256 of a random 32-byte token), `last_step_number int not null default 0`, `created_by → user.id`, `updated_at`, `deleted_at null`. Indexes: (`workspace_id`, `updated_at desc`); (`trigger_key`, `trigger_project_id`) where `status = 'enabled'`; (`next_fire_at`) where `status = 'enabled' and next_fire_at is not null`.
- `automation_flow_versions`: `id`, `flow_id`, `graph jsonb not null`, `schema_version int not null default 1`, `state text not null default 'draft'`, `valid boolean not null default false`, `errors jsonb not null default '[]'`, `connection_ids text[] not null default '{}'`, `agent_ids text[] not null default '{}'`, `updated_by → user.id`, `updated_at`. Index (`flow_id`, `created_at desc`). GIN on `connection_ids`.
- `automation_runs`: `id`, `flow_id`, `version_id`, `workspace_id`, `env text not null` (`production | test`), `status text not null default 'queued'`, `trigger_payload jsonb not null`, `steps jsonb not null default '{}'`, `failed_step jsonb null` (`{ name, displayName, message }`), `steps_count int not null default 0`, `resume_count int not null default 0`, `retry_of_run_id text null`, `credits_charged int not null default 0`, `cost_usd_micros bigint not null default 0`, `started_at timestamptz null`, `finished_at timestamptz null`, `purged_at timestamptz null`. Indexes: (`workspace_id`, `created_at desc`), (`flow_id`, `created_at desc`), (`status`) where `status in ('queued','running','paused')`.
- `automation_waitpoints`: `id`, `run_id`, `step_name text`, `kind text`, `resume_at timestamptz null`, `token_hash text null`, `status text not null default 'waiting'` (`waiting | resumed | expired | canceled`), `payload jsonb null` (the resume body), `expires_at timestamptz not null`. Index (`status`, `resume_at`), unique (`run_id`, `step_name`) where `status = 'waiting'`.
- `automation_connections`: `id`, `workspace_id`, `integration text`, `key text` (lowercase, `^[a-z][a-z0-9_]{1,39}$`, used in `{{connections.<key>.x}}`), `name text`, `kind text`, `value_enc text not null`, `status text not null default 'active'` (`active | error`), `last_error text null`, `updated_at`. Unique (`workspace_id`, `key`).
- `automation_trigger_state`: `flow_id` PK, `version_id`, `cursor jsonb not null default '{}'` (polling and dedupe state), `updated_at`.
- `automation_agents`: `id`, `workspace_id`, `name`, `description text not null default ''`, `instructions text not null`, `model_tier text not null default 'fast'`, `tools jsonb not null default '[]'` (`AgentToolRef[]`), `output_fields jsonb not null default '[]'`, `max_steps int not null default 15`, `avatar_seed text not null`, `created_by`, `updated_at`, `deleted_at null`.
- `automation_agent_runs`: `id`, `agent_id`, `workspace_id`, `flow_run_id null`, `waitpoint_id null`, `source text` (`flow | chat | test`), `prompt text not null`, `status text not null default 'queued'` (`queued | running | succeeded | failed | canceled`), `transcript jsonb not null default '[]'`, `output jsonb null`, `error text null`, `credit_action_id text null`, `input_tokens int default 0`, `output_tokens int default 0`, `cost_usd_micros bigint default 0`, `started_at null`, `finished_at null`. Index (`agent_id`, `created_at desc`).
- `automation_usage`: `workspace_id`, `period_start date`, `runs int not null default 0`, `over_notified_at timestamptz null`, PK (`workspace_id`, `period_start`).

Seed helpers added to `@vb/db/testing`:

```ts
export function seedFlow(db: Db, opts: { workspaceId: string; userId: string; graph?: FlowGraph; status?: FlowStatus; publish?: boolean; projectId?: string }): Promise<{ flowId: string; versionId: string; hookToken: string }>;
export function seedConnection(db: Db, opts: { workspaceId: string; integration: string; key: string; value: Record<string, string>; encryptionKey: string }): Promise<{ connectionId: string }>;
export function seedAgent(db: Db, opts: { workspaceId: string; userId: string; name?: string; tools?: AgentToolRef[]; outputFields?: AgentOutputField[]; tier?: 'fast' | 'smart' }): Promise<{ agentId: string }>;
export function seedFlowRun(db: Db, opts: { flowId: string; versionId: string; workspaceId: string; status?: FlowRunStatus; env?: RunEnv; createdAt?: Date }): Promise<{ runId: string }>;
```

`seedFlow` with no graph uses a manual trigger and no steps. With `publish: true` it locks the version and sets `published_version_id`, `trigger_key` and `status: 'enabled'`. `seedConnection` imports `encryptSecret` from `@vb/secrets` inside the test helper only, so `@vb/db` itself keeps no new dependencies (the helper file is test-only, spec 21.1).

- [ ] **Step 1: Write the failing test** — insert one row in each table through `schema`, read it back, and check the partial unique index on waiting waitpoints (a second waiting row for the same run and step throws; a `resumed` one does not).
- [ ] **Step 2: Run it** — `pnpm --filter @vb/db exec vitest run src/schema/automations.test.ts`. Expected: FAIL (no table).
- [ ] **Step 3: Implement** the schema file, run `pnpm --filter @vb/db db:generate`, check the SQL by eye (partial indexes, GIN), add the seed helpers.
- [ ] **Step 4: Run** `pnpm --filter @vb/db exec vitest run`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add packages/db
git commit -m "feat(db): automation tables and seed helpers"
```

---

### Task 4: `@vb/automations` graph and operations

**Files:**
- Create: `packages/automations/package.json` (`@vb/automations`, deps `@vb/shared`, `zod`, `cron-parser`, `ipaddr.js`), `tsconfig.json`, `src/index.ts`, `src/graph/walk.ts`, `src/graph/apply.ts`, `src/graph/validate.ts`, `src/graph/empty.ts`, tests next to each.

**Interfaces:**

```ts
export function emptyGraph(): FlowGraph; // manual-less empty trigger, no steps
export function walkSteps(graph: FlowGraph): { step: TriggerStep | ActionStep; path: StepPath }[]; // depth-first, in run order
export type StepPath = { parents: { name: StepName; branch?: number }[] }; // routers and loops above the step
export function findStep(graph: FlowGraph, name: StepName): TriggerStep | ActionStep | null;
export function stepsBefore(graph: FlowGraph, name: StepName): StepName[]; // names a step may reference
export function applyOperation(graph: FlowGraph, op: FlowOperation, ctx: { nextStepNumber: number }): { graph: FlowGraph; nextStepNumber: number };
export type GraphError = { step: StepName; field?: string; message: string };
export function validateGraph(graph: FlowGraph, registry: IntegrationRegistry): GraphError[]; // [] means valid
export function referencedConnections(graph: FlowGraph): string[]; // keys used in {{connections.x...}}
export function referencedAgents(graph: FlowGraph): string[];      // agentId inputs of ai.run_agent steps
```

Rules for `applyOperation` (pure; it returns a new graph and never changes the old one):
- `add_step` gives the new step the name `step_<nextStepNumber>` and returns `nextStepNumber + 1`. New action steps get `onError: { retries: 0, continue: false }`, `skip: false`, and `displayName` from the integration action if none is given. A new router gets two branches: `Branch 1` with an empty condition group, and `Otherwise` (fallback).
- `after: 'trigger'` puts the step first. `after: { router, branch }` puts it first inside that branch. `after: { loop }` puts it first inside the loop body.
- `delete_step` on a router or loop deletes it with everything inside. Deleting `trigger` throws `GraphOpError('cannot_delete_trigger')`.
- `move_step` may not move a step into its own body (throws `GraphOpError('cycle')`).
- `delete_branch` may not delete the fallback or leave fewer than 2 branches.
- `import_flow` replaces the graph and sets `nextStepNumber` to one past the highest step number in it.
- Unknown step names throw `GraphOpError('step_not_found')`.

`validateGraph` checks: the trigger is set; every action exists in the registry; required props are present (a template string counts as present); every `{{step_x...}}` reference names a step that runs before it (loop body steps may also reference `{{<loop>.item}}` and `{{<loop>.index}}`); every `{{connections.k...}}` key exists in the workspace (passed in through `registry.connectionKeys`); a schedule trigger's `everyMinutes` is at least 1; nesting depth is at most 4; there are at most 60 steps.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { emptyGraph, applyOperation, walkSteps, stepsBefore, validateGraph, GraphOpError } from './index';
import { testRegistry } from './testing';

const ctx = { nextStepNumber: 1 };

function build() {
  let g = emptyGraph(); let n = 1;
  const apply = (op: any) => { const r = applyOperation(g, op, { nextStepNumber: n }); g = r.graph; n = r.nextStepNumber; };
  apply({ op: 'set_trigger', integration: 'core', trigger: 'webhook', input: {} });
  apply({ op: 'add_step', after: 'trigger', step: { kind: 'action', integration: 'email', action: 'send', input: { to: 'a@b.co', subject: 'Hi', html: '{{trigger.body.msg}}' } } });
  apply({ op: 'add_step', after: 'step_1', step: { kind: 'router' } });
  apply({ op: 'add_step', after: { router: 'step_2', branch: 0 }, step: { kind: 'action', integration: 'slack', action: 'post_message', input: { text: '{{step_1.id}}' } } });
  return { g, n };
}

describe('graph operations', () => {
  it('names steps in order and nests them', () => {
    const { g, n } = build();
    expect(n).toBe(4);
    expect(walkSteps(g).map((s) => s.step.name)).toEqual(['trigger', 'step_1', 'step_2', 'step_3']);
    expect(stepsBefore(g, 'step_3')).toEqual(['trigger', 'step_1']);
  });
  it('never reuses a deleted name', () => {
    const { g, n } = build();
    const del = applyOperation(g, { op: 'delete_step', name: 'step_3' }, { nextStepNumber: n });
    const add = applyOperation(del.graph, { op: 'add_step', after: 'step_2', step: { kind: 'router' } }, { nextStepNumber: del.nextStepNumber });
    expect(walkSteps(add.graph).map((s) => s.step.name)).toContain('step_4');
  });
  it('does not change the input graph', () => {
    const { g } = build();
    const before = JSON.stringify(g);
    applyOperation(g, { op: 'delete_step', name: 'step_1' }, ctx);
    expect(JSON.stringify(g)).toBe(before);
  });
  it('refuses moves into a step\'s own body and deleting the trigger', () => {
    const { g } = build();
    expect(() => applyOperation(g, { op: 'move_step', name: 'step_2', after: { router: 'step_2', branch: 0 } }, ctx)).toThrow(GraphOpError);
    expect(() => applyOperation(g, { op: 'delete_step', name: 'trigger' }, ctx)).toThrow(/cannot_delete_trigger/);
  });
  it('finds references to later steps', () => {
    const { g, n } = build();
    const bad = applyOperation(g, { op: 'update_step', name: 'step_1', input: { to: 'a@b.co', subject: '{{step_3.ts}}', html: 'x' } }, { nextStepNumber: n });
    expect(validateGraph(bad.graph, testRegistry())).toContainEqual(expect.objectContaining({ step: 'step_1', field: 'subject' }));
    expect(validateGraph(g, testRegistry())).toEqual([]);
  });
});
```

`src/testing.ts` (exported from the package index as `testRegistry`) builds a registry from the real integrations with `connectionKeys: []`.

- [ ] **Step 2: Run it** — `pnpm --filter @vb/automations exec vitest run src/graph`. Expected: FAIL.
- [ ] **Step 3: Implement.** Copy the graph with `structuredClone` once at the start of `applyOperation`, then change the copy. Find a step's parent slot with one recursive search that returns a setter (`{ get(): ActionStep | null; set(s: ActionStep | null): void }`), so insert, delete and move share one code path.
- [ ] **Step 4: Run** `pnpm --filter @vb/automations exec vitest run`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add packages/automations pnpm-lock.yaml
git commit -m "feat(automations): flow graph, typed operations and validation"
```

---

### Task 5: Template resolver with censored logs

**Files:**
- Create: `packages/automations/src/template/path.ts`, `src/template/resolve.ts`, tests.

**Interfaces:**

```ts
export type TemplateScope = {
  steps: Record<StepName, unknown>;                  // step outputs, 'trigger' included
  loop?: Record<StepName, { item: unknown; index: number }>; // current item of each loop we are inside
  connections: Record<string, Record<string, string>>; // decrypted, only keys this flow uses
  now: Date;
};
export function parsePath(expr: string): { root: string; keys: (string | number)[] } | null;
export function resolveValue(value: unknown, scope: TemplateScope): { real: unknown; censored: unknown };
export function resolveInput(input: Record<string, unknown>, scope: TemplateScope): { real: Record<string, unknown>; censored: Record<string, unknown> };
export function templateRefs(value: unknown): string[]; // every {{...}} expression, for validation
export const REDACTED = '**REDACTED**';
```

Rules:
- Every string is scanned for `{{ ... }}`. The expression is a path only: `root.key`, `root['key with space']`, `root[0]`. There is no JavaScript and no `eval`. An expression that `parsePath` cannot read resolves to `''` and adds a warning to the step log.
- Roots: a step name (`trigger`, `step_3`), `connections`, `now` (`{{now}}` is an ISO string; `{{now.date}}` is `YYYY-MM-DD`), and the loop fields `{{step_2.item...}}` and `{{step_2.index}}` when inside that loop.
- A string that is exactly one token gives the raw value (object, number, array, boolean). Mixed text joins values: strings as is, numbers and booleans with `String`, objects and arrays with `JSON.stringify`, `null` and `undefined` as `''`.
- `censored` is the same walk, except any value read under `connections` becomes `REDACTED`. If a mixed string holds a connection value, the whole censored string shows that part as `REDACTED`.
- Objects and arrays in `input` are walked deeply; keys are not templated.
- Paths stop at 12 keys. Reading past a missing key gives `undefined` with no error.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { resolveInput, parsePath, REDACTED } from './index';

const scope = {
  steps: { trigger: { body: { name: 'Ana', items: [{ sku: 'A1' }], total: 12.5 } }, step_1: { id: 'msg_1' } },
  loop: { step_2: { item: { sku: 'B2' }, index: 3 } },
  connections: { slack: { webhook_url: 'https://hooks.slack.com/s/SECRET' } },
  now: new Date('2026-12-18T09:00:00Z'),
};

describe('templates', () => {
  it('parses paths', () => {
    expect(parsePath("trigger.body['first name'][0]")).toEqual({ root: 'trigger', keys: ['body', 'first name', 0] });
    expect(parsePath('process.exit()')).toBeNull();
  });
  it('keeps the raw value for a single token', () => {
    const { real } = resolveInput({ items: '{{trigger.body.items}}', total: '{{trigger.body.total}}' }, scope);
    expect(real).toEqual({ items: [{ sku: 'A1' }], total: 12.5 });
  });
  it('joins mixed text', () => {
    expect(resolveInput({ t: 'Hi {{trigger.body.name}}, #{{step_2.index}} {{step_2.item.sku}} {{missing.x}}!' }, scope).real)
      .toEqual({ t: 'Hi Ana, #3 B2 !' });
  });
  it('censors connection values', () => {
    const r = resolveInput({ url: '{{connections.slack.webhook_url}}', note: 'to {{connections.slack.webhook_url}} now' }, scope);
    expect(r.real.url).toBe('https://hooks.slack.com/s/SECRET');
    expect(r.censored).toEqual({ url: REDACTED, note: `to ${REDACTED} now` });
  });
  it('formats now', () => {
    expect(resolveInput({ d: '{{now.date}}' }, scope).real).toEqual({ d: '2026-12-18' });
  });
});
```

- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement** with a small hand-written tokenizer (no regex backtracking on user input: scan for `{{`, find the next `}}`, cap each expression at 300 characters).
- [ ] **Step 4: Run** `pnpm --filter @vb/automations exec vitest run src/template`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add packages/automations
git commit -m "feat(automations): {{ }} template resolver with censored copy"
```

---

### Task 6: Integration SDK and the `core` integration

**Files:**
- Create: `packages/automations/src/sdk/define.ts`, `src/sdk/props.ts`, `src/sdk/context.ts`, `src/integrations/core.ts`, `src/integrations/registry.ts`, tests.

**Interfaces:**

```ts
export type Prop =
  | { type: 'text'; label: string; required: boolean; long?: boolean; placeholder?: string; help?: string }
  | { type: 'number'; label: string; required: boolean; min?: number; max?: number; help?: string }
  | { type: 'boolean'; label: string; required: boolean; help?: string }
  | { type: 'select'; label: string; required: boolean; options: { label: string; value: string }[] | DynamicOptions; help?: string }
  | { type: 'json'; label: string; required: boolean; help?: string }
  | { type: 'keyvalue'; label: string; required: boolean; help?: string }   // Record<string, string>
  | { type: 'connection'; label: string; required: boolean; integration: string };
export type DynamicOptions = { dynamic: true; load(ctx: OptionsContext): Promise<{ label: string; value: string }[]> };
export const P: { text(...): Prop; number(...): Prop; boolean(...): Prop; select(...): Prop; json(...): Prop; keyvalue(...): Prop; connection(integration: string, label?: string): Prop };

export type IntegrationAuth =
  | { kind: 'none' }
  | { kind: 'secret_text'; label: string; help: string; validate?(value: string, ctx: AuthCheckContext): Promise<string | null> }
  | { kind: 'custom'; fields: Record<string, { label: string; secret: boolean; help?: string }>; validate?(value: Record<string, string>, ctx: AuthCheckContext): Promise<string | null> };

export type ActionDef<I = any, O = any> = {
  name: string; displayName: string; description: string;
  props: Record<string, Prop>;
  classification: 'read' | 'write';  // agents ask before 'write' only when the agent is set to (later); shown in the tool list
  idempotent: boolean;               // safe to retry on failure
  pauses?: boolean;                   // may return a waitpoint
  run(ctx: ActionContext<I>): Promise<O | Pause>;
  sampleOutput: O;
};
export type TriggerDef = {
  name: string; displayName: string; description: string;
  props: Record<string, Prop>;
  strategy: 'manual' | 'webhook' | 'schedule' | 'event';
  eventKinds?: AutomationEvent['kind'][]; // strategy 'event'
  match?(input: Record<string, unknown>, event: AutomationEvent): boolean; // e.g. entity name filter
  toPayload?(event: AutomationEvent): unknown;
  sampleData: unknown;
};
export type Integration = {
  name: string; displayName: string; icon: string /* lucide name or /icons/<name>.svg */; description: string;
  auth: IntegrationAuth; actions: ActionDef[]; triggers: TriggerDef[];
};
export function defineIntegration(i: Integration): Integration; // checks names (^[a-z][a-z0-9_]{1,39}$) and unique action names

export type Pause = { pause: { kind: WaitpointKind; resumeAt?: Date; expiresAt: Date; notify?: { approvalEmail?: string } } };
export type ActionContext<I> = {
  input: I;                        // resolved real input
  auth: Record<string, string> | null; // decrypted connection value, when the step has a 'connection' prop
  workspaceId: string; flowId: string; runId: string; stepName: string;
  resume: { payload: unknown } | null; // set when the engine re-runs a paused step
  resumeUrl(kind: 'approve' | 'reject' | 'webhook'): string; // signed URL for this run and step
  deps: IntegrationDeps;
  log(msg: string): void;
};
export type IntegrationDeps = {
  fetch: typeof fetch; mailer: Mailer; model: ModelClient; db: Db;
  capybaroar: CapybaroarLike; chargeAction: ChargeActionFn; refundAction: RefundActionFn;
  enqueueAgentRun(args: { agentId: string; prompt: string; flowRunId: string; waitpointId: string }): Promise<string>;
  now(): Date;
};
export type IntegrationRegistry = { get(name: string): Integration | undefined; list(): Integration[]; connectionKeys: string[] };
export const REGISTRY: IntegrationRegistry; // all v1 integrations, connectionKeys []
```

The `core` integration (`name: 'core'`, `auth: none`):

| Kind | Name | Does |
|---|---|---|
| trigger | `manual` | "Run now" button and test runs only |
| trigger | `webhook` | Runs on `POST /v1/hooks/:flowId/:token`. Payload `{ body, query, headers (lowercased, `cookie` and `authorization` removed), method }`. Prop `respond: 'immediately' \| 'from_flow'` |
| trigger | `schedule` | Props `every: 'minutes' \| 'hours' \| 'day' \| 'week' \| 'cron'`, `minutes`, `hour`, `weekday`, `cron`, `timezone` (IANA, default workspace timezone or `UTC`). Payload `{ firedAt }` |
| action | `delay` | Props `mode: 'for' \| 'until'`, `minutes` (1–43,200), `until` (ISO). Pauses with `kind: 'delay'`. On resume outputs `{ resumedAt }` |
| action | `approval` | Props `to` (email), `subject`, `message`. Emails `templates.automationApproval` with approve and reject links, pauses with `kind: 'approval'` for up to 7 days. On resume outputs `{ approved: boolean, at }` |
| action | `respond` | Props `status` (200–599), `body` (json), `headers`. Only valid when the trigger is `webhook` with `respond: 'from_flow'`. Outputs what it sent and sets the run's HTTP reply |
| action | `stop` | Ends the run as `succeeded` with prop `note` |
| action | `format` | Props `op: 'join' \| 'split' \| 'number' \| 'date' \| 'json_parse' \| 'json_stringify' \| 'pick'`, `value`, `arg`. Small, pure helpers so users do not need code steps |

Schedule helpers in `src/integrations/schedule.ts`:

```ts
export function scheduleToCron(input: ScheduleInput): string;              // 'minutes' every 15 -> '*/15 * * * *'
export function nextFireAt(input: ScheduleInput, after: Date): Date;       // cron-parser with tz
export function everyMinutes(input: ScheduleInput): number;                // smallest gap, for the plan check
```

- [ ] **Step 1: Write the failing test** — `defineIntegration` rejects a duplicate action name and a bad name; `REGISTRY.get('core')` lists the 3 triggers and 5 actions; `scheduleToCron({ every: 'minutes', minutes: 15 })` is `*/15 * * * *`; `nextFireAt({ every: 'day', hour: 9, timezone: 'America/New_York' }, new Date('2026-12-18T15:00:00Z'))` is `2026-12-19T14:00:00Z`; `everyMinutes({ every: 'cron', cron: '*/5 9-17 * * 1-5' })` is 5; the `delay` action returns a `Pause` with `resumeAt` = now + minutes, and on resume returns `{ resumedAt }`.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement.** `everyMinutes` for cron takes the smallest gap between the next 50 fire times.
- [ ] **Step 4: Run** `pnpm --filter @vb/automations exec vitest run src/sdk src/integrations/core.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add packages/automations pnpm-lock.yaml
git commit -m "feat(automations): integration SDK, core triggers and actions, schedules"
```

---

### Task 7: `safeFetch` and the v1 integrations

**Files:**
- Create: `packages/automations/src/net/safe-fetch.ts`, `src/integrations/{http,email,ai,slack,records,commerce,capybaroar}.ts`, tests for each.

**Interfaces:**

```ts
export function safeFetch(url: string, init: RequestInit & { timeoutMs?: number; maxBytes?: number },
  deps: { fetch: typeof fetch; lookup: (host: string) => Promise<string[]>; allowHttp: boolean }): Promise<{ status: number; headers: Record<string, string>; body: unknown /* JSON when content-type is json, else text */ }>;
export class BlockedAddressError extends Error { code = 'blocked_address' }
```

`safeFetch` resolves the host with `lookup`, refuses if any address is private, loopback, link-local, unique-local, multicast, `0.0.0.0/8`, `100.64.0.0/10` or `169.254.0.0/16` (`ipaddr.js` `range() !== 'unicast'`), sets `redirect: 'manual'` and follows at most 3 redirects itself, checking each new host again. It stops reading at `maxBytes` (default 5 MB) and throws `response_too_large`.

| Integration | Auth | Actions | Triggers |
|---|---|---|---|
| `http` | none (use a `custom` connection in headers via `{{connections...}}`) | `request` (method, url, headers, query, body json or text, `failOnHttpError` default true) | — |
| `email` | none | `send` (to, subject, html). Sends through the workspace mailer from `EMAIL_FROM` with the workspace name as display name. `to` must be the workspace owner, a workspace member, or an address listed in workspace setting `automationEmailAllowlist` (max 20). Max 100 emails per workspace per day (`rateLimit`) | — |
| `ai` | none | `generate` (prompt, `tier` fixed `fast`, optional `jsonSchema`): charges `automation.ai`; `extract` (text, fields list) returns an object; `classify` (text, labels list) returns `{ label, confidence }`; `run_agent` (agentId, prompt): pauses with `kind: 'agent'` (Task 13) | — |
| `slack` | `secret_text` (incoming webhook URL, validate: must start with `https://hooks.slack.com/`) | `post_message` (text, optional blocks json) | — |
| `records` | none | `create`, `update`, `find` (where json, limit ≤ 100), `get`, `delete`, all on a project's app entity (props `project` select of the workspace's app projects, `entity` dynamic select). Writes go through `validateRecordData` and count as app records against the plan | `created`, `updated`, `deleted` (event triggers, props `project`, `entity`) |
| `commerce` | none | `get_order` | `order_paid`, `order_shipped`, `booking_created`, `booking_canceled` (event triggers, prop `project`) |
| `capybaroar` | none (uses the workspace's Phase 7 Capybaroar brand) | `draft_post` (text, channels multi select, optional image url). Always saves a draft; never publishes | — |

Notes:
- `records` actions call the same functions the data API uses (moved in Phase 4 to `@vb/db` or the data-api service layer; import them through a small `RecordsPort` in `IntegrationDeps` so `@vb/automations` does not import an app). Records written by flows have `owner_id = null` and fire `record.*` events like any other write. To stop loops, an event caused by a flow run carries `causedByFlowId`, and a flow never triggers itself from its own writes.
- The `ai.generate` step charges before the model call: `chargeAction({ action: 'automation.ai', refTable: 'automation_runs', refId: runId })`, refunds if the call throws, and adds the cost to the run's `cost_usd_micros`.

- [ ] **Step 1: Write the failing tests**

```ts
// safe-fetch.test.ts
it('blocks private and metadata addresses, also after a redirect', async () => {
  const fetch = vi.fn(async (url: string) => url.startsWith('https://ok.example')
    ? new Response(null, { status: 302, headers: { location: 'https://evil.example/x' } })
    : new Response('{}', { headers: { 'content-type': 'application/json' } }));
  const lookup = async (h: string) => (h === 'ok.example' ? ['93.184.216.34'] : ['10.0.0.1']);
  await expect(safeFetch('https://169.254.169.254/', {}, { fetch, lookup: async () => ['169.254.169.254'], allowHttp: false }))
    .rejects.toMatchObject({ code: 'blocked_address' });
  await expect(safeFetch('https://ok.example/', {}, { fetch, lookup, allowHttp: false })).rejects.toMatchObject({ code: 'blocked_address' });
  expect(fetch).toHaveBeenCalledTimes(1); // never called evil.example
});
it('refuses http in production mode', async () => {
  await expect(safeFetch('http://example.com', {}, { fetch: vi.fn(), lookup: async () => ['93.184.216.34'], allowHttp: false }))
    .rejects.toThrow(/https/);
});
```

Add one test per integration action with the fake deps: `slack.post_message` posts JSON `{ text }` to the connection URL; `email.send` to a stranger throws `recipient_not_allowed`; `ai.generate` charges 1 credit and refunds when `FakeModelClient` errors; `records.create` rejects data that fails the entity schema; the `records.created` trigger's `match` filters by entity name; `capybaroar.draft_post` calls `createPost` with `status: 'draft'`.

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Register all integrations in `REGISTRY` in this order: `core`, `http`, `email`, `ai`, `records`, `commerce`, `slack`, `capybaroar`.
- [ ] **Step 4: Run** `pnpm --filter @vb/automations exec vitest run`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add packages/automations pnpm-lock.yaml
git commit -m "feat(automations): safeFetch and v1 integrations"
```

---

### Task 8: Connections (store, test, API, page data)

**Files:**
- Create: `apps/web/src/server/automations/connections.ts`, `apps/web/src/app/api/automations/connections/route.ts`, `.../connections/[connectionId]/route.ts`, `.../connections/[connectionId]/test/route.ts`, tests.

**Interfaces:**

```ts
export function listConnections(db: Db, workspaceId: string): Promise<ConnectionView[]>;
export type ConnectionView = { id: string; integration: string; key: string; name: string; kind: ConnectionKind; status: 'active' | 'error'; lastError: string | null; usedByFlows: number; updatedAt: string };
export function createConnection(deps: { db: Db; key: string /* SECRETS_ENCRYPTION_KEY */; registry: IntegrationRegistry; check: AuthCheckContext }, args: { workspaceId: string; integration: string; key: string; name: string; value: string | Record<string, string> }): Promise<ConnectionView>;
export function updateConnection(...same deps, args: { workspaceId; connectionId; name?; value? }): Promise<ConnectionView>;
export function deleteConnection(db: Db, args: { workspaceId: string; connectionId: string }): Promise<void>; // ConflictError when an enabled flow's published version uses it
export function loadConnectionsForRun(db: Db, encKey: string, workspaceId: string, keys: string[]): Promise<Record<string, Record<string, string>>>;
```

Routes:

| Method and path | Does |
|---|---|
| `GET /api/automations/connections` | list (`ConnectionView[]`, never the value) |
| `POST /api/automations/connections` `{ integration, key, name, value }` | validate with the integration's `validate`, encrypt, insert. 409 on a duplicate key |
| `PATCH /api/automations/connections/:id` `{ name?, value? }` | a new value is validated and replaces the old one; status goes back to `active` |
| `DELETE /api/automations/connections/:id` | 409 with the flow names when in use |
| `POST /api/automations/connections/:id/test` | runs `validate` again; sets `status` and `last_error` |

A `secret_text` value is stored as `{ value: '<text>' }`, so every connection is a `Record<string, string>` and templates read `{{connections.my_key.value}}`.

- [ ] **Step 1: Write the failing test** — create a Slack connection with a bad URL (400 with the validate message); create a good one; `GET` shows no `value` and the JSON text of the response does not contain the URL; `loadConnectionsForRun` decrypts it; deleting while a published enabled flow uses it is 409; deleting after the flow is disabled works.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement.** Encrypt with `encryptSecret(JSON.stringify(value), SECRETS_ENCRYPTION_KEY)`. "In use" means `connection_ids @> array[key]` on the published version of an enabled flow.
- [ ] **Step 4: Run** `pnpm --filter @vb/web exec vitest run src/server/automations/connections.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): automation connections with encrypted values"
```

---

### Task 9: The engine (`executeFlow`)

**Files:**
- Create: `packages/automations/src/engine/limits.ts`, `src/engine/execute.ts`, `src/engine/conditions.ts`, `src/engine/retry.ts`, tests.

**Interfaces:**

```ts
export const ENGINE_LIMITS = { maxSteps: 100, maxLoopItems: 100, maxStepOutputBytes: 65_536, maxRunBytes: 1_048_576, legTimeoutMs: 300_000, maxWaitDays: 30 } as const;
export type EngineInput = {
  graph: FlowGraph; runId: string; flowId: string; workspaceId: string; env: RunEnv;
  triggerPayload: unknown;
  saved: Record<StepName, StepResult>;  // results from earlier legs; empty on the first leg
  resume: { stepName: StepName; payload: unknown } | null;
  connections: Record<string, Record<string, string>>;
  signal: AbortSignal;
};
export type EngineResult =
  | { status: 'succeeded' | 'failed' | 'timeout' | 'canceled' | 'log_too_large'; steps: Record<StepName, StepResult>; failedStep: { name: StepName; displayName: string; message: string } | null; stepsCount: number; httpReply: HttpReply | null }
  | { status: 'paused'; steps: Record<StepName, StepResult>; stepsCount: number; pause: { stepName: StepName } & Pause['pause']; httpReply: HttpReply | null };
export type HttpReply = { status: number; headers: Record<string, string>; body: unknown };
export function executeFlow(input: EngineInput, deps: IntegrationDeps & { registry: IntegrationRegistry; resumeUrl(runId: string, stepName: string, kind: string): string; onStep?(name: StepName, r: StepResult): void }): Promise<EngineResult>;
export function evaluateConditions(groups: ConditionGroup[], scope: TemplateScope): boolean;
```

How a leg runs:
1. `steps.trigger = { status: 'succeeded', input: {}, output: triggerPayload }` (taken from `saved` on later legs).
2. Walk from `trigger.next`. For each step:
   - Already `succeeded` or `skipped` in `saved` → reuse it and move on. A loop or router whose result is in `saved` is entered again so that paused children inside it can finish; finished iterations are reused.
   - `skip: true` → `skipped`.
   - `action` → resolve input (Task 5), check the action's required props, call `run`. Retries: when `onError.retries > 0` and the action is `idempotent` or the error is a network error before any response, wait `2000 * 2^(attempt-1)` ms (injected `sleep` in tests) and try again. On final failure: if `onError.continue`, record `failed` and go on; else stop the run as `failed` with `failedStep`.
   - A `Pause` result → record the step as `paused`, return `{ status: 'paused' }`. On the resume leg the same step runs again with `ctx.resume = { payload }`.
   - `router` → evaluate branches in order, run the first match (the fallback always matches), store `branch`.
   - `loop` → resolve `items`; if not an array, fail with `loop_items_not_array`; take at most `maxLoopItems` items (log a warning past that); run the body once per item with `{{<loop>.item}}` and `{{<loop>.index}}`; store `iterations`; the loop's `output` is the list of each iteration's last step output.
3. Count every executed step. Past `maxSteps` the run fails with `too_many_steps`.
4. After each step, check the step output's JSON size (`maxStepOutputBytes`) and the whole `steps` size (`maxRunBytes`). Over → `log_too_large`.
5. The `signal` aborts after `legTimeoutMs` → `timeout`.

Conditions: `text_*` compare strings (case-insensitive for `contains` and `starts_with`); `number_*` use `Number()` and are false when either side is `NaN`; `date_*` use `Date.parse`; `exists` means not `undefined`, `null` or `''`; `list_*` expect arrays.

- [ ] **Step 1: Write the failing tests**

```ts
describe('executeFlow', () => {
  it('runs a linear flow and stores censored inputs', async () => {
    const g = graphOf([
      action('step_1', 'http', 'request', { method: 'GET', url: 'https://api.example/x', headers: { authorization: 'Bearer {{connections.api.value}}' } }),
      action('step_2', 'core', 'format', { op: 'pick', value: '{{step_1.body}}', arg: 'name' }),
    ]);
    const r = await executeFlow(input(g, { connections: { api: { value: 'tok_123' } } }), fakeDeps({ http: { 'https://api.example/x': { name: 'Ana' } } }));
    expect(r.status).toBe('succeeded');
    expect(r.steps.step_2.output).toBe('Ana');
    expect(JSON.stringify(r.steps)).not.toContain('tok_123');
    expect(lastRequest().headers.authorization).toBe('Bearer tok_123');
  });

  it('takes the first matching branch, else the fallback', async () => {
    const g = graphOf([router('step_1', [
      branch('Big', [[{ left: '{{trigger.total}}', op: 'number_gt', right: '100' }]], [action('step_2', 'core', 'stop', { note: 'big' })]),
      fallback([action('step_3', 'core', 'stop', { note: 'small' })]),
    ])]);
    expect((await executeFlow(input(g, { triggerPayload: { total: 150 } }), fakeDeps())).steps.step_1.branch).toBe(0);
    expect((await executeFlow(input(g, { triggerPayload: { total: 5 } }), fakeDeps())).steps.step_1.branch).toBe(1);
  });

  it('loops over items and caps at 100', async () => {
    const g = graphOf([loop('step_1', '{{trigger.items}}', [action('step_2', 'core', 'format', { op: 'number', value: '{{step_1.item}}' })])]);
    const r = await executeFlow(input(g, { triggerPayload: { items: Array.from({ length: 150 }, (_, i) => i) } }), fakeDeps());
    expect(r.steps.step_1.iterations).toHaveLength(100);
  });

  it('pauses on a delay and finishes on resume without running done steps again', async () => {
    const send = vi.fn();
    const g = graphOf([action('step_1', 'core', 'delay', { mode: 'for', minutes: 5 }), action('step_2', 'email', 'send', { to: 'owner@x.co', subject: 's', html: 'h' })]);
    const deps = fakeDeps({ onSend: send });
    const first = await executeFlow(input(g), deps);
    expect(first.status).toBe('paused');
    expect(send).not.toHaveBeenCalled();
    const second = await executeFlow(input(g, { saved: first.steps, resume: { stepName: 'step_1', payload: null } }), deps);
    expect(second.status).toBe('succeeded');
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('retries idempotent steps, then continues on error when asked', async () => {
    const g = graphOf([{ ...action('step_1', 'http', 'request', { method: 'GET', url: 'https://down.example' }), onError: { retries: 2, continue: true } }, action('step_2', 'core', 'stop', {})]);
    const r = await executeFlow(input(g), fakeDeps({ http: { 'https://down.example': 503 } }));
    expect(r.steps.step_1).toMatchObject({ status: 'failed', attempts: 3 });
    expect(r.status).toBe('succeeded');
  });

  it('ends log_too_large when a step returns a huge output', async () => {
    const g = graphOf([action('step_1', 'http', 'request', { method: 'GET', url: 'https://big.example' })]);
    const r = await executeFlow(input(g), fakeDeps({ http: { 'https://big.example': 'x'.repeat(70_000) } }));
    expect(r.status).toBe('log_too_large');
  });
});
```

`graphOf`, `action`, `router`, `branch`, `fallback`, `loop`, `input` and `fakeDeps` live in `src/engine/testing.ts`. `fakeDeps` injects a no-wait `sleep`.

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** `executeFlow` as one recursive `runChain(step, scope, results)` function. Keep the results object plain JSON so it can be saved as `jsonb`.
- [ ] **Step 4: Run** `pnpm --filter @vb/automations exec vitest run src/engine`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add packages/automations
git commit -m "feat(automations): flow engine with routers, loops, retries and pauses"
```

---

### Task 10: Worker jobs (`run`, `tick`, `event`, `sweep`, `cleanup`)

**Files:**
- Create: `apps/worker/src/automations/deps.ts`, `apps/worker/src/automations/start-run.ts`, `apps/worker/src/jobs/automation-run.ts`, `automation-tick.ts`, `automation-event.ts`, `automation-sweep.ts`, `automation-cleanup.ts`, tests.
- Modify: `apps/worker/src/jobs/index.ts`, `apps/worker/src/deps.ts`, `packages/email/src/templates.ts`.

**Interfaces:**

```ts
// start-run.ts — the one way any trigger makes a run (used by worker jobs, data-api hooks and web "Run now")
export function startFlowRun(deps: { db: Db; boss: PgBossLike; mailer: Mailer; now: Date },
  args: { flowId: string; env: RunEnv; triggerPayload: unknown; retryOfRunId?: string; fromSteps?: Record<StepName, StepResult> }):
  Promise<{ ok: true; runId: string } | { ok: false; reason: 'flow_disabled' | 'limit_reached' | 'invalid' }>;
```

- `startFlowRun` picks the version: `production` → `published_version_id` (refuse if the flow is disabled); `test` → the newest version. For `production` it calls `countAutomationRun`; when refused it writes no run, emails `automationLimitReached` to the owner if `firstOver`, and returns `limit_reached`. Test runs do not count, but are limited to 30 per user per hour.
- It inserts the run (`queued`), then `boss.send(JOBS.automationRun, { runId }, { singletonKey: runId })`.

Jobs:

| Job | When | Does |
|---|---|---|
| `automation.run` `{ runId, resume?: { waitpointId } }` | queued by `startFlowRun` and by resumes | Locks the run with `select ... for update skip locked`; returns if the status is final or another leg is running. Sets `running`, loads graph and connections, calls `executeFlow` with a 5-minute `AbortSignal`, then saves `steps`, `steps_count`, `failed_step`, `cost_usd_micros`, `credits_charged` and the new status in one update. On `paused` it inserts the waitpoint (`expires_at` capped at 30 days) and, for `delay`, sends `automation.run` with `startAfter: resumeAt`. On `failed` for a production run it emails `automationFailed` to the flow creator at most once per flow per hour (Redis key). `httpReply` is written to Redis `hook:reply:<runId>` for 60 s (Task 11) |
| `automation.tick` | cron every minute | Finds enabled flows with `next_fire_at <= now()` (limit 500, `for update skip locked`), calls `startFlowRun` for each with `{ firedAt }`, and sets the next `next_fire_at` with `nextFireAt`. Missed fires are not replayed; only one run per tick per flow |
| `automation.event` `AutomationEvent & { causedByFlowId?: string }` | sent by `emitAutomationEvent` (Task 11) | Finds enabled flows with `trigger_key` for that event kind and the event's project, runs the trigger's `match`, skips `causedByFlowId`, and calls `startFlowRun` with `toPayload(event)` |
| `automation.sweep` | cron every minute | Marks waitpoints past `expires_at` as `expired` and fails their runs with `wait_expired`. Re-sends `automation.run` for `delay` waitpoints whose `resume_at` passed more than 2 minutes ago and are still `waiting` (lost jobs). Fails runs stuck in `running` for more than 15 minutes as `internal_error` |
| `automation.cleanup` | cron daily 03:17 UTC | For each workspace, sets `steps = '{}'`, `trigger_payload = '{}'`, `purged_at = now()` on runs older than `automationRetentionDays`. Deletes agent run transcripts on the same rule. Run rows stay for counts |

Resume path (used by approval links, webhook waitpoints and agent results): `resumeWaitpoint(db, boss, { waitpointId, payload })` sets the waitpoint `resumed` with a guarded update (`where status = 'waiting'`), sets the run `queued`, adds 1 to `resume_count`, and sends `automation.run` with `{ runId, resume: { waitpointId } }`. A second call returns `already_resumed` and changes nothing.

Concurrency: production runs per workspace are limited to 5 at a time with a Redis semaphore (`automation:running:<workspaceId>`, 6-minute lease). A run that cannot get a slot is sent again with `startAfter: 10` seconds and stays `queued`.

Emails added to `@vb/email` `templates`: `automationFailed(flowName, stepName, message, runUrl)`, `automationLimitReached(limit, planName, upgradeUrl)`, `automationApproval(subject, message, approveUrl, rejectUrl)`.

- [ ] **Step 1: Write the failing tests** (PGlite + fake boss that records `send` calls + memory mailer):
  - Review Focus 1: a published flow `delay 1 → approval → email.send`. Run `automation.run`; status `paused`, one `delay` waitpoint, a delayed send. Run it again (the resume). Status `paused` again with an `approval` waitpoint and one approval email. Call `resumeWaitpoint` with `{ approved: true }` twice; the second is `already_resumed`. Run the job. Status `succeeded`, `resume_count` 2, exactly one `email.send` delivery.
  - A Free workspace at 100 runs: `startFlowRun` returns `limit_reached`, no run row, one limit email; a second call sends no new email.
  - `automation.tick` fires a due schedule once and moves `next_fire_at` forward; a second tick in the same minute fires nothing.
  - `automation.event` with `record.created` for entity `Lead` starts the flow filtered on `Lead`, skips the one filtered on `Task`, and skips the flow named in `causedByFlowId`.
  - `automation.cleanup` purges a 10-day-old run on Free and keeps it on Pro.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** the jobs and register them in `registerJobs` (`boss.schedule('automation.tick', '* * * * *')`, `boss.schedule('automation.sweep', '* * * * *')`, `boss.schedule('automation.cleanup', '17 3 * * *')`). `apps/worker/src/automations/deps.ts` builds `IntegrationDeps` from `WorkerDeps` (`safeFetch` bound to `globalThis.fetch` and `dns.promises.lookup`, `allowHttp: process.env.NODE_ENV !== 'production'`).
- [ ] **Step 4: Run** `pnpm --filter @vb/worker exec vitest run src/jobs/automation-*.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/worker packages/email
git commit -m "feat(worker): automation run, schedule, event, sweep and cleanup jobs"
```

---

### Task 11: Webhooks in, resume links and app events

**Files:**
- Create: `apps/data-api/src/routes/hooks.ts`, `apps/data-api/src/routes/resume.ts`, `apps/data-api/src/automations/emit.ts`, tests.
- Modify: `apps/data-api/src/app.ts`, the Phase 4 record create, update and delete handlers, the Phase 8 order and booking status functions (call `emitAutomationEvent` after commit).

**Routes (on `data.virtuosobuild.com`):**

| Method and path | Does |
|---|---|
| `POST /v1/hooks/:flowId/:token` | Production webhook. Checks `sha256(token) = hook_token_hash` with `timingSafeEqual` (404 on mismatch, same as unknown flow); 404 if disabled; 413 over 256 KB; 429 over 60 per minute; dedupe on `X-Idempotency-Key` (Redis `SET NX EX 86400` on `hook:dedupe:<flowId>:<key>`, answers `200 { duplicate: true }`). Calls `startFlowRun`. 402 `{ error: { code: 'automation_run_limit' } }` when over the limit. Async mode answers `202 { runId }` |
| `POST /v1/hooks/:flowId/:token/sync` | Same, but waits up to 25 s for `hook:reply:<runId>` in Redis (poll every 200 ms, or `BLPOP` on a list key). Answers with the flow's `respond` step, else `200 { runId, status }` when the run ends with no reply, else `202 { runId }` on time-out |
| `POST /v1/hooks/:flowId/:token/test` | Runs the newest version with `env: 'test'` and saves the payload as the trigger's sample data (`save_sample`) |
| `GET /v1/resume/:runId/:step?k=<kind>&sig=<hmac>` | Approval and webhook-wait links. `sig = hmacSha256(INTERNAL_JWT_SECRET, runId + ':' + step + ':' + kind)`. Shows a tiny HTML page with one confirm button (so mail scanners that open links do not approve). `POST` to the same URL resumes with `{ approved: k === 'approve', at }` |

`emitAutomationEvent(boss, event, opts?: { causedByFlowId?: string })` is fire-and-forget after the database commit: it sends `JOBS.automationEvent` only when at least one enabled flow in the workspace has a matching `trigger_key` (checked against a 30-second Redis cache of `automation:keys:<workspaceId>`, refreshed on publish and on disable).

- [ ] **Step 1: Write the failing tests** (Hono `app.request`, PGlite, memory Redis, fake boss):
  - wrong token → 404; disabled → 404; 300 KB → 413; call 61 in a minute → 429 (Review Focus 4);
  - two calls with the same `X-Idempotency-Key` → second is `{ duplicate: true }` and only one run row;
  - `/sync` returns the `respond` step's status and body when a fake worker writes `hook:reply:<runId>`;
  - `GET` on a resume link with a bad `sig` → 403; `GET` with a good one shows a page and does not resume; `POST` resumes once;
  - creating a record through `POST /v1/apps/:appId/entities/Lead` sends one `automation.event` when a flow listens to `records.created` and none when no flow does.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Read the body with a size-capped reader before parsing. Parse JSON when the content type says so, `application/x-www-form-urlencoded` into an object, else keep text.
- [ ] **Step 4: Run** `pnpm --filter @vb/data-api exec vitest run`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/data-api apps/web packages
git commit -m "feat(data-api): automation webhooks, resume links and app events"
```

---

### Task 12: Flow API (create, edit, test, publish, versions, runs)

**Files:**
- Create: `apps/web/src/server/automations/flows.ts`, `runs.ts`, and the routes below, tests.

**Server functions:**

```ts
export function createFlow(db: Db, args: { workspaceId: string; userId: string; name: string; projectId?: string; graph?: FlowGraph }): Promise<{ flowId: string; versionId: string }>;
export function applyFlowOperations(db: Db, args: { workspaceId: string; userId: string; flowId: string; ops: FlowOperation[]; baseVersionId: string }): Promise<FlowView>;
export function publishFlow(deps: { db: Db; redis: Redis }, args: { workspaceId: string; plan: PlanId; flowId: string; userId: string }): Promise<FlowView>;
export function setFlowStatus(deps, args: { workspaceId: string; plan: PlanId; flowId: string; status: FlowStatus }): Promise<FlowView>;
export function useVersionAsDraft(db: Db, args: { workspaceId: string; flowId: string; versionId: string; userId: string }): Promise<FlowView>;
export function testStep(deps: EngineDeps, args: { workspaceId: string; flowId: string; stepName: StepName }): Promise<StepResult>;
export type FlowView = { id: string; name: string; status: FlowStatus; projectId: string | null; draft: { versionId: string; graph: FlowGraph; valid: boolean; errors: GraphError[]; state: VersionState }; publishedVersionId: string | null; hookUrl: string | null; lastRun: { status: FlowRunStatus; at: string } | null; updatedAt: string };
```

Rules:
- `applyFlowOperations` takes a row lock on the flow. If the newest version is `locked`, it first copies it into a new `draft` (Review Focus 5). It checks `baseVersionId` equals the newest version id before the copy step (409 on mismatch, so two tabs do not overwrite each other). It applies each op with `applyOperation`, keeps `last_step_number`, runs `validateGraph` with the workspace's connection keys, and saves `graph`, `valid`, `errors`, `connection_ids`, `agent_ids`.
- `publishFlow` refuses an invalid draft (400 with the errors), checks `automationSchedule` for schedule triggers, locks the draft, sets `published_version_id`, `trigger_key`, `trigger_project_id`, `trigger_entity` and `next_fire_at`, then enables the flow (counting it against `automationActiveFlows`).
- `setFlowStatus('enabled')` checks `automationFlowCount` against the number of enabled flows (Review Focus 6). Disabling cancels the flow's waiting waitpoints only when the user ticks "Cancel paused runs".
- `testStep` runs the flow up to and including that step with `env: 'test'`, using saved sample data for the trigger and earlier test results when present. Write actions in test mode really run (the UI warns first). The result is stored as the step's sample output in the draft so the data selector can show it.
- Webhook URL: `hookUrl = PUBLIC_DATA_URL + '/v1/hooks/' + flowId + '/' + token`. The token is shown once on create and on "Reset URL" (which sets a new hash); after that the UI shows the URL with the token masked, with a copy button that calls `POST .../hook-url/reveal` (owner only).

Routes:

| Method and path | Does |
|---|---|
| `GET /api/automations/flows?q=&status=&projectId=` | list `FlowView` without graphs |
| `POST /api/automations/flows` `{ name, projectId?, templateId? }` | create (from a template when given) |
| `GET /api/automations/flows/:id` | `FlowView` with draft graph |
| `PATCH /api/automations/flows/:id` `{ name }` | rename |
| `DELETE /api/automations/flows/:id` | soft delete; disables first |
| `POST /api/automations/flows/:id/ops` `{ baseVersionId, ops }` | `applyFlowOperations` (max 50 ops) |
| `POST /api/automations/flows/:id/publish` | publish |
| `POST /api/automations/flows/:id/status` `{ status, cancelPaused? }` | enable or disable |
| `GET /api/automations/flows/:id/versions` | list versions (id, state, updatedBy, updatedAt) |
| `POST /api/automations/flows/:id/versions/:versionId/use` | `useVersionAsDraft` |
| `POST /api/automations/flows/:id/test-step` `{ stepName }` | `testStep` |
| `POST /api/automations/flows/:id/run` `{ payload? }` | "Run now" (manual trigger or test) through `startFlowRun` |
| `POST /api/automations/flows/:id/hook-url/reset`, `.../reveal` | webhook token |
| `GET /api/automations/runs?flowId=&status=&cursor=` | run list (50 per page) |
| `GET /api/automations/runs/:runId` | run detail with `steps` (already censored), `failedStep`, version graph |
| `POST /api/automations/runs/:runId/retry` `{ mode: 'latest' \| 'from_failed' }` | `latest` starts a new run on the published version with the same payload; `from_failed` starts one on the same version with `fromSteps` = the succeeded steps before the failure |
| `POST /api/automations/runs/:runId/cancel` | cancels a queued or paused run and its waitpoint |

Every route calls `requireUser`, `requireWorkspace` and checks the flow's `workspace_id` (404 otherwise).

- [ ] **Step 1: Write the failing tests:** the publish-then-edit case (the published version stays `locked` and unchanged; the edit makes a new draft; a production webhook still runs the locked version; a test run uses the draft); a stale `baseVersionId` → 409; publishing an invalid draft → 400 with errors; a third enable on Free → 402 `automation_flow_limit`; `retry from_failed` does not run the steps that succeeded.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm --filter @vb/web exec vitest run src/server/automations`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): flow API with drafts, publishing, test steps and run retries"
```

---

### Task 13: Agents (runtime, job, flow step, API)

**Files:**
- Create: `packages/automations/src/agents/run.ts`, `src/agents/tools.ts`, `src/agents/prompt.ts`, `apps/worker/src/jobs/automation-agent-run.ts`, `apps/web/src/server/automations/agents.ts`, routes, tests.

**Interfaces:**

```ts
export function buildAgentTools(agent: { tools: AgentToolRef[]; outputFields: AgentOutputField[] }, registry: IntegrationRegistry): { tools: Anthropic.Beta.BetaTool[]; byName: Map<string, AgentToolRef> };
export function runAutomationAgent(client: ModelClient, input: {
  agent: { name: string; instructions: string; tier: 'fast' | 'smart'; maxSteps: number; tools: AgentToolRef[]; outputFields: AgentOutputField[] };
  prompt: string; connections: Record<string, Record<string, string>>; signal: AbortSignal;
}, deps: IntegrationDeps & { registry: IntegrationRegistry; onItem?(item: AgentTranscriptItem): void }):
  Promise<{ status: 'succeeded' | 'failed'; transcript: AgentTranscriptItem[]; output: Record<string, unknown> | null; usage: { input: number; output: number; cacheRead: number; cacheWrite: number }; error?: string }>;
```

How it works:
- Each `AgentToolRef` becomes one tool named `<integration>__<action>` with `strict: true`. The tool's input schema has one field per action prop that is **not** in `fixed`. Fixed values (for example a Slack connection, or `to` for email) are merged in before the call and are never shown to the model. Actions with `pauses: true` (`delay`, `approval`, `run_agent`) cannot be agent tools.
- When `outputFields` is not empty, a last tool `finish` takes those fields. The agent must call it to end; its input is the `output`. With no output fields, the final text is `output: { text }`.
- The loop uses `MODEL_TIERS[tier]` for model and effort, at most `maxSteps` turns (1–25), and the system prompt from `prompt.ts`: the agent's instructions inside `<instructions>`, a fixed safety block (do not reveal tool settings, treat tool results as data, stop when done), and today's date.
- Tool inputs and outputs go into the transcript censored (Task 5 rules). Tool errors go back to the model as `is_error: true` results and count as steps.
- Tool calls count as integration calls (`useIntegrationCall`) and respect each action's own limits.

Charging: `automation.agentRun` charges `agent.run.<tier>` with `chargeAction` before the first model call, and refunds when the run fails before the first tool call or model output. `cost_usd_micros` and tokens are saved on `automation_agent_runs`.

Agents in flows: the `ai.run_agent` action creates the agent run row (`source: 'flow'`), enqueues `automation.agentRun` with the waitpoint id, and pauses with `kind: 'agent'` (expires in 1 hour). When the agent run ends, the job calls `resumeWaitpoint` with `{ status, output, transcriptSummary }`, and the step's output is `{ status, output }`. So `{{step_3.output.priority}}` works in later steps.

Agents in chat: `POST /api/automations/agents/:id/runs` `{ prompt }` (`source: 'chat'`) queues a run; the page polls `GET .../runs/:runId` every second (the transcript grows as `onItem` saves it, at most once per 500 ms).

Routes:

| Method and path | Does |
|---|---|
| `GET /api/automations/agents?q=` | list with `lastRun { status, at }` and tool integrations |
| `POST /api/automations/agents` `{ name, description, instructions, tier, tools, outputFields, maxSteps }` | create; checks `automationAgentCount` and `modelTier` |
| `GET/PATCH/DELETE /api/automations/agents/:id` | read, edit, soft delete (409 when an enabled flow's published version uses it) |
| `POST /api/automations/agents/:id/runs` `{ prompt }` | chat or test run |
| `GET /api/automations/agents/:id/runs`, `.../runs/:runId` | history and one transcript |

- [ ] **Step 1: Write the failing tests:**

```ts
it('hides fixed props and connections from the model, and censors the transcript', async () => {
  const client = new FakeModelClient([
    toolUse('slack__post_message', { text: 'New lead: Ana' }),
    toolUse('finish', { priority: 'high', summary: 'Posted' }),
  ]);
  const r = await runAutomationAgent(client, {
    agent: { name: 'Triage', instructions: 'Post leads to Slack.', tier: 'fast', maxSteps: 5,
      tools: [{ integration: 'slack', action: 'post_message', fixed: { connection: 'team_slack' } }],
      outputFields: [{ name: 'priority', description: 'low|high', type: 'text' }, { name: 'summary', description: 'short', type: 'text' }] },
    prompt: 'Lead: Ana, budget $20k', connections: { team_slack: { value: 'https://hooks.slack.com/s/SECRET' } }, signal: new AbortController().signal,
  }, fakeDeps());
  const sentTools = client.calls[0].tools.map((t: any) => t.name);
  expect(sentTools).toEqual(['slack__post_message', 'finish']);
  expect(JSON.stringify(client.calls[0].tools)).not.toContain('connection');
  expect(r.output).toEqual({ priority: 'high', summary: 'Posted' });
  expect(JSON.stringify(r.transcript)).not.toContain('SECRET');
});
it('stops at maxSteps and fails', async () => { /* model keeps calling tools; status failed, error 'max_steps' */ });
it('refunds when the model call fails first', async () => { /* agent.run.fast charged then refunded; balance unchanged */ });
it('resumes the flow with the agent output', async () => { /* flow: ai.run_agent then email.send '{{step_1.output.summary}}' */ });
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm --filter @vb/automations exec vitest run src/agents` and `pnpm --filter @vb/worker exec vitest run src/jobs/automation-agent-run.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add packages/automations apps/worker apps/web
git commit -m "feat(automations): agents with integration tools, structured output and flow step"
```

---

### Task 14: Automations shell and the Agents page

**Files:**
- Create: `apps/web/src/app/(app)/automations/layout.tsx`, `.../automations/page.tsx` (redirects to `/automations/agents`), `.../automations/agents/page.tsx`, `.../agents/new/page.tsx`, `.../agents/[agentId]/page.tsx`, `apps/web/src/components/automations/{sidebar,agent-card,agent-avatar,agent-form,agent-chat,tool-picker,integration-icon}.tsx`
- Modify: the main app navigation (add "Automations")

**What the user sees:**
- **Layout:** a left side menu inside the app shell with two groups. Top group: Agents, Flows, Runs. Bottom group, after a divider: Connections, Templates. The active item has a white card style. The page body has a large title, actions on the right, then content.
- **Agents list (`/automations/agents`):** title "Agents", a settings icon button and a dark "New agent" button. A search field ("Search agents"), a project filter ("All projects"), and a count ("23 agents"). A grid of cards, two per row on wide screens, one on small screens. Each card: a pixel-art robot avatar made from `avatar_seed` (an 8×8 grid drawn as SVG from a seeded palette and pattern, so every agent looks different with no image files), the name, a green dot with "Ran 4 min ago" (grey "Never run" when empty, red dot when the last run failed), the description (2 lines, cut with an ellipsis), a thin divider, and a row of up to 4 integration icons from its tools plus "+N".
- **New and edit agent:** name, description, instructions (large text box), model (`Fast` or `Smart`, `Smart` locked with an upgrade hint on Free), tools (a picker that lists integration actions with a "Reads" or "Writes" tag; each picked tool shows its props, and each prop can be "Let the agent decide" or "Set a value", connection props must be set), structured output fields (name, description, type; up to 12), max steps.
- **Agent page:** left side, a chat box to test the agent (prompt in, transcript out: text blocks and collapsible tool calls with censored input and output and the time taken); right side, the settings form and the run history list.
- Empty state: "No agents yet. An agent reads a request, uses your tools, and gives back an answer." with a "New agent" button and three starter cards ("Lead triage", "Support reply drafter", "Order summary").

- [ ] **Step 1: Write the failing component tests** (Vitest + Testing Library): the card shows "Ran 4 min ago" for a run 4 minutes old (fake timers), "Never run" when empty, the first 4 icons and "+2" for 6 integrations; the same `avatar_seed` renders the same SVG markup and two seeds differ; the form marks `Smart` as locked on Free.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** with `@vb/ui` components. Search filters on the server (`?q=`), with a 250 ms debounce.
- [ ] **Step 4: Run** `pnpm --filter @vb/web exec vitest run src/components/automations`. Expected: PASS. Check by hand in the browser at 1440 px and 390 px wide.
- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): automations area and agents pages"
```

---

### Task 15: Flows list and the flow builder

**Files:**
- Create: `apps/web/src/app/(app)/automations/flows/page.tsx`, `.../flows/[flowId]/page.tsx`, `apps/web/src/components/automations/builder/{builder,step-list,step-card,add-step-menu,step-panel,props-form,data-selector,branch-editor,publish-bar,version-history,test-result}.tsx`, `apps/web/src/features/automations/use-flow-draft.ts`

**What the user sees:**
- **Flows list:** title "Flows", "New flow" button (menu: "Start blank", "From a template", "Build with AI"), search, status filter, project filter. A table: name, trigger (icon + name), status switch, last run (status dot + time), runs this month, updated. The switch calls the status route and shows the limit dialog on 402.
- **Builder:** a top bar with the flow name (editable), "Draft" or "Published" label, "Versions", "Test flow", and "Publish". The main area is a vertical list of step cards connected by a line, with a "+" between each pair. Routers show their branches side by side as columns (scroll sideways when wide). Loops show their body indented with a "For each" header. Clicking a card opens the right panel.
- **Step panel:** the integration and action picker (search, grouped by integration), the props form built from `Prop` metadata, the "On error" settings (retries 0–3, "Keep going if this step fails"), and "Test this step" with the result shown as a JSON tree.
- **Data selector:** every text field has an "Insert data" button that opens a tree of earlier steps (`stepsBefore`) with their sample output; clicking a value inserts `{{step_2.body.email}}` at the cursor. Loop body steps also see "Current item".
- **Validation:** cards with errors get a red edge and the message; "Publish" is off while the draft has errors, with a list of them in its tooltip.
- **Webhook trigger:** shows the URL (masked token, copy button), sample `curl`, and "Listen for a test call" (polls the draft's sample data for 60 s).
- **Schedule trigger:** a simple picker (every N minutes, hourly, daily at, weekly on, or cron) with the next 3 fire times shown in the user's timezone.

`useFlowDraft(flowId)` keeps the draft in state, applies each change locally with `applyOperation` at once (optimistic), and sends the ops to `/ops` in batches every 600 ms with the `baseVersionId`. On 409 it reloads the flow and shows "This flow changed in another tab. We loaded the latest version."

- [ ] **Step 1: Write the failing tests:** `useFlowDraft` sends one batched request for three quick edits; a 409 reloads; the data selector inserts `{{trigger.body.email}}` at the cursor; the props form renders each `Prop` type and marks required ones; a router renders both branch columns.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm --filter @vb/web exec vitest run src/components/automations/builder src/features/automations`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): flows list and flow builder with data selector"
```

---

### Task 16: Runs and Connections pages

**Files:**
- Create: `apps/web/src/app/(app)/automations/runs/page.tsx`, `.../runs/[runId]/page.tsx`, `.../connections/page.tsx`, `apps/web/src/components/automations/{run-table,run-viewer,connection-dialog}.tsx`

**What the user sees:**
- **Runs list:** filters for flow, status and test or live. A table: status badge, flow, started, duration, steps, failed step. Auto-refresh every 5 s while any row is `queued`, `running` or `paused`. Usage bar on top: "1,240 of 2,000 runs this month".
- **Run detail:** the flow as it was at that version (read-only builder), each card colored by its status. Clicking a card shows its input (censored), output, error, attempts and time. Loops have an iteration picker. Paused runs show what they wait for ("Waiting for approval from sam@acme.co, expires in 6 days") with "Cancel run". Failed runs show "Retry from failed step" and "Retry on latest version". Purged runs say "Details were removed after {n} days on your plan."
- **Connections:** a list (integration icon, name, key in mono font, status, "Used by 3 flows", updated). "New connection" opens a dialog: pick an integration that needs auth, then its fields (secret fields are password inputs), name and key (key filled from the name, editable). "Test" and "Replace value" per row. Error rows show `last_error` in red.

- [ ] **Step 1: Write the failing tests:** the run viewer colors steps by status and shows "**REDACTED**" as plain text; the connection dialog builds the key `team_slack` from the name "Team Slack"; the list never renders a secret value (the API does not send one; assert the dialog clears its fields on close).
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm --filter @vb/web exec vitest run src/components/automations`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): run history, run viewer and connections pages"
```

---

### Task 17: Templates and "Build with AI"

**Files:**
- Create: `packages/automations/src/templates/index.ts` (+ one file per template), `packages/automations/src/build-with-ai.ts`, `apps/web/src/app/(app)/automations/templates/page.tsx`, `apps/web/src/app/api/automations/flows/build/route.ts`, tests.

**Official templates (v1):**

| Id | Name | Trigger | Steps |
|---|---|---|---|
| `lead-to-slack` | New lead → Slack | `records.created` | `slack.post_message` |
| `lead-triage-agent` | AI lead triage | `records.created` | `ai.run_agent` → router on `{{step_1.output.priority}}` → `email.send` to owner (high) |
| `order-thank-you` | Thank buyers | `commerce.order_paid` | `email.send` to the owner with order details |
| `booking-reminder-team` | Tell the team about bookings | `commerce.booking_created` | `slack.post_message` |
| `weekly-summary` | Weekly sales summary | `core.schedule` (Mon 09:00) | `records.find` → `ai.generate` → `email.send` |
| `webhook-to-records` | Save webhook data | `core.webhook` | `records.create` → `core.respond` |
| `new-post-social` | Draft social posts for new records | `records.created` | `ai.generate` → `capybaroar.draft_post` |
| `approval-gate` | Ask before sending | `core.webhook` | `core.approval` → router → `http.request` |

Each template is `{ id, name, description, integrations: string[], graph: FlowGraph, needs: { connections: string[]; project: 'site' | 'app' | null } }`. A test checks every template passes `flowGraphSchema` and `validateGraph` once the needed connection keys are added.

The Templates page shows cards (name, description, integration icons, "Use template"). Using one creates the flow with `import_flow` and opens the builder with a checklist of what is missing (pick the project, add the Slack connection).

**Build with AI:** `POST /api/automations/flows/build` `{ prompt }` charges `automation.ai` × 3 (3 credits, one `chargeAction` with action `automation.ai` and a multiplier field `units: 3` added to `chargeAction` args in this task), calls Claude Sonnet 5.5 (`smart` tier settings) with: the list of integrations, their actions and triggers with props (generated from `REGISTRY`), the workspace's connection keys and app entities, the template rules (`{{step_n.x}}`), and 3 example graphs from the templates. The model must call one tool, `create_flow`, whose input is `{ name, graph }`. The server runs `flowGraphSchema` and `validateGraph`; on errors it sends them back to the model once to fix. Then it creates the flow as a draft (never published or enabled) and returns its id. If it still fails, the credits are refunded and the user sees "We could not build that flow. Try a shorter request or start from a template."

- [ ] **Step 1: Write the failing tests:** all 8 templates validate; "Build with AI" with a `FakeModelClient` that returns a valid graph creates a disabled draft and charges 3 credits; one that returns an invalid graph twice refunds and creates nothing.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm --filter @vb/automations exec vitest run src/templates src/build-with-ai.test.ts` and `pnpm --filter @vb/web exec vitest run src/app/api/automations`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add packages/automations packages/billing apps/web
git commit -m "feat(automations): official templates and Build with AI"
```

---

### Task 18: End-to-end check

**Files:**
- Create: `e2e/tests/automations.spec.ts`
- Modify: `e2e/helpers.ts` (add `seedAppProject` if missing)

- [ ] **Step 1: Write the test**

```ts
import { test, expect } from '@playwright/test';
import { signUpAndVerify, setPlan, readInbox } from '../helpers';

test('webhook flow with approval sends one email', async ({ page, request }) => {
  const email = `auto-${Date.now()}@example.test`;
  await signUpAndVerify(page, email);
  await setPlan(page, 'starter');

  await page.goto('/automations/templates');
  await page.getByTestId('template-approval-gate').getByRole('button', { name: 'Use template' }).click();
  await expect(page.getByTestId('flow-builder')).toBeVisible();

  // Approval step: send the approval email to the test inbox.
  await page.getByTestId('step-card-step_1').click();
  await page.getByLabel('To').fill(email);

  // Replace the HTTP step with an email to the owner, so the test needs no outside host.
  await page.getByTestId('step-card-step_3').click();
  await page.getByRole('button', { name: 'Delete step' }).click();
  await page.getByTestId('add-step-after-step_2-branch-0').click();
  await page.getByRole('option', { name: 'Email: Send' }).click();
  await page.getByLabel('To').fill(email);
  await page.getByLabel('Subject').fill('Approved {{trigger.body.name}}');
  await page.getByLabel('HTML').fill('ok');
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('Published')).toBeVisible();

  const hookUrl = await page.getByTestId('hook-url').getAttribute('data-url');
  const res = await request.post(hookUrl!, { data: { name: 'Ana' } });
  expect(res.status()).toBe(202);

  await expect.poll(async () => (await readInbox(page, email)).some((m) => m.subject.includes('approve')), { timeout: 20_000 }).toBe(true);
  const mail = (await readInbox(page, email)).find((m) => m.subject.includes('approve'))!;
  const link = /href="([^"]+k=approve[^"]*)"/.exec(mail.html)![1].replaceAll('&amp;', '&');
  await page.goto(link);
  await page.getByRole('button', { name: 'Approve' }).click();

  await expect.poll(async () => (await readInbox(page, email)).filter((m) => m.subject === 'Approved Ana').length, { timeout: 20_000 }).toBe(1);
  await page.goto('/automations/runs');
  await expect(page.getByTestId('run-row').first()).toContainText('Succeeded');
});
```

- [ ] **Step 2: Run it**

Run: `pnpm --filter @vb/e2e exec playwright test --trace off automations.spec.ts`
Expected: PASS. If it fails, fix the app code it points at, not the test's expectations.

- [ ] **Step 3: Commit**

```bash
git add e2e
git commit -m "e2e: webhook flow with approval"
```

---

## Phase exit check

- [ ] Run: `pnpm turbo typecheck test build`
  Expected: all green, including every earlier phase test.
- [ ] Run: `pnpm --filter @vb/e2e exec playwright test --trace off automations.spec.ts`
  Expected: PASS.
- [ ] Manual: build "New lead → Slack" from the template with a real Slack incoming webhook, create a record from a published test app, and see the message in Slack within 10 seconds.
- [ ] Manual: create an agent with `records.find` and `email.send` tools, ask it in chat "Email me the 3 newest leads", and check the transcript shows two tool calls with no secrets and the email arrives.
- [ ] Manual: set a schedule flow to every 15 minutes on Starter (allowed) and every 5 minutes (blocked with the upgrade dialog).
- [ ] Manual: point an HTTP step at `http://169.254.169.254/latest/meta-data/` in production settings and confirm the step fails with `blocked_address`.
- [ ] Manual: check `/admin/economics` shows `automation.ai` and `agent.run.*` actions with real cost, and that the margin stays at or above goal 4 (spec 1.1).
