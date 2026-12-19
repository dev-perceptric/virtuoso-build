# P0 Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A working monorepo where a person can sign up, verify their email, sign in, and land on an empty dashboard for their personal Free workspace, with CI, local dev and a deploy to our OVH server in place.

**Architecture:** pnpm + Turborepo monorepo. `apps/web` (Next.js 16) hosts auth (Better Auth) and the dashboard. `apps/agent` (Hono) and `apps/worker` (pg-boss) start as skeletons with health checks and token checks so later phases only add routes and jobs. Shared code lives in `@vb/*` packages that export from `src/index.ts` only.

**Tech Stack:** Node 24, pnpm 10, Turborepo, TypeScript 5 (strict), Biome, Vitest, Next.js 16, React 19, Tailwind v4, shadcn/ui, Better Auth, Drizzle ORM + node-postgres + PGlite, ioredis + ioredis-mock, Resend, jose, Hono, pg-boss, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-13-virtuosobuild-design.md` (sections 2, 5, 6, 7.1, 7.2, 8.1, 8.2, 8.10, 17, 20, 21)

## Global Constraints

- Node `24.x` (`.nvmrc` = `24`), pnpm `10.x` (`packageManager` field pinned to the exact version installed at start).
- Every dependency is pinned to an exact version (`.npmrc`: `save-exact=true`).
- TypeScript `strict: true`, `noUncheckedIndexedAccess: true`, `verbatimModuleSyntax: true`, `module: "NodeNext"` for packages and services; Next.js uses its own `bundler` resolution.
- Package scope `@vb/*`. Each package exports only from `src/index.ts`. No deep imports across packages.
- Dependency direction: `apps/*` → `packages/*`. `@vb/shared` and `@vb/config` import no internal package. `@vb/db` imports only `@vb/shared`.
- IDs are UUIDv7 strings from `newId()`.
- Every table has `created_at timestamptz not null default now()`.
- No secrets in the repo. Every env var name from spec section 20 that this phase uses appears in `.env.example`.
- Biome is the only linter and formatter (`biome.json` at root: 2-space indent, single quotes, line width 110, `organizeImports` on).
- Tests: Vitest. DB tests use `createTestDb()`. Playwright runs with `--trace off`.
- Commit messages: imperative, lower case, prefixed with the area (`db: add workspaces schema`).

## Review Focus

1. **Signing up twice with the same email** — second attempt must fail with a clear message and must not create a second workspace. Test added in Task 6.
2. **Two users whose names make the same workspace slug** ("Sam Lee" twice) — the second slug gets a numeric suffix and both signups succeed. Test added in Task 6.
3. **Visiting `/dashboard` while signed out or with an expired session** — redirect to `/login?next=/dashboard`, never a 500. Test added in Task 12 (end-to-end).
4. **Internal token used against the wrong service or after 5 minutes** — rejected with 401. Tests added in Tasks 6 and 9.
5. **Test inbox route reachable in production** — must return 404 when `NODE_ENV=production` or `EMAIL_TRANSPORT` is not `memory`. Test added in Task 8.

---

### Task 1: Monorepo scaffold, tooling and CI

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `biome.json`, `.npmrc`, `.nvmrc`, `.gitignore`, `.editorconfig`
- Create: `packages/config/package.json`, `packages/config/tsconfig.base.json`, `packages/config/tsconfig.node.json`, `packages/config/tsconfig.react.json`
- Create: `.github/workflows/ci.yml`
- Create: `README.md` (what the project is, link to the spec, dev setup filled in Task 11)

**Interfaces:**
- Produces: root scripts `pnpm lint` (`biome ci .`), `pnpm format` (`biome format --write .`), `pnpm typecheck` / `pnpm test` / `pnpm build` (`turbo run <task>`), `pnpm dev` (`turbo run dev --parallel`). Every package defines `typecheck` (`tsc --noEmit`), `test` (`vitest run`), and `build` where it produces output.
- Produces: `@vb/config` with `tsconfig.base.json` (strict settings from Global Constraints), `tsconfig.node.json` (extends base, `module`/`moduleResolution` `NodeNext`, `target` `ES2023`), `tsconfig.react.json` (extends base, `jsx: react-jsx`, `lib` with `DOM`).

- [ ] **Step 1: Create root files**

`pnpm-workspace.yaml` lists `apps/*` and `packages/*`. `turbo.json` tasks: `build` (dependsOn `^build`, outputs `dist/**`, `.next/**`, excluding `.next/cache/**`), `typecheck` (dependsOn `^build`), `test` (dependsOn `^build`), `dev` (cache false, persistent true). `.gitignore` covers `node_modules`, `dist`, `.next`, `.turbo`, `.env*` except `.env.example`, `coverage`, `playwright-report`, `test-results`.

- [ ] **Step 2: Verify tooling runs on the empty repo**

Run: `pnpm install && pnpm lint && pnpm typecheck`
Expected: all three exit 0 (turbo reports "0 packages" or no tasks).

- [ ] **Step 3: Add CI workflow**

`.github/workflows/ci.yml` on `push` and `pull_request`: checkout, `pnpm/action-setup`, `actions/setup-node` with `node-version-file: .nvmrc` and pnpm cache, `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`. Services: `postgres:17` (user/pass/db `vb`/`vb`/`vb_test`, port 5432) and `valkey/valkey:8` (port 6379) for later integration tests. Env: `DATABASE_URL_TEST=postgres://vb:vb@localhost:5432/vb_test`, `REDIS_URL_TEST=redis://localhost:6379`.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "repo: scaffold pnpm turborepo with biome, tsconfig bases and ci"
```

---

### Task 2: `@vb/shared` — shared types, event schema and errors

**Files:**
- Create: `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/vitest.config.ts`
- Create: `packages/shared/src/index.ts`, `packages/shared/src/types.ts`, `packages/shared/src/events.ts`, `packages/shared/src/errors.ts`, `packages/shared/src/jobs.ts`
- Test: `packages/shared/src/events.test.ts`, `packages/shared/src/errors.test.ts`

**Interfaces:**
- Consumes: nothing internal. External: `zod` (v4).
- Produces (exactly spec 8.1, plus `JOBS` from spec 8.10): `JOBS` and `type JobName` in `src/jobs.ts`, `PlanId`, `ModelTier`, `ProjectKind`, `AgentToolName`, `AgentEvent`, `agentEventSchema`, `LimitCode`, `LimitError`, `ApiErrorBody`. Also `PLAN_IDS: readonly PlanId[]` (`['free','starter','pro','business']`), `MODEL_TIERS_LIST: readonly ModelTier[]` (`['fast','smart','max']`), `isLimitError(e: unknown): e is LimitError`.

- [ ] **Step 1: Write the failing tests**

```ts
// events.test.ts
import { describe, expect, it } from 'vitest';
import { agentEventSchema } from './index';

describe('agentEventSchema', () => {
  it('parses every event type', () => {
    const samples = [
      { type: 'run.started', runId: 'r1', creditsCharged: 1 },
      { type: 'text.delta', text: 'hi' },
      { type: 'tool.started', toolUseId: 't1', name: 'write_file', path: 'src/App.tsx' },
      { type: 'file.delta', toolUseId: 't1', path: 'src/App.tsx', content: 'export' },
      { type: 'tool.finished', toolUseId: 't1', name: 'write_file', ok: true, summary: 'wrote 10 lines' },
      { type: 'version.created', versionId: 'v1', summary: 'Added hero' },
      { type: 'run.finished', runId: 'r1', status: 'done', creditsRefunded: 0 },
    ];
    for (const s of samples) expect(agentEventSchema.parse(s)).toEqual(s);
  });
  it('rejects an unknown type', () => {
    expect(() => agentEventSchema.parse({ type: 'run.exploded' })).toThrow();
  });
  it('rejects an unknown tool name', () => {
    expect(() => agentEventSchema.parse({ type: 'tool.started', toolUseId: 't', name: 'rm_rf' })).toThrow();
  });
});

// errors.test.ts
import { describe, expect, it } from 'vitest';
import { LimitError, isLimitError } from './index';

describe('LimitError', () => {
  it('keeps code and required plan', () => {
    const e = new LimitError('site_limit', 'starter', 'Free plan allows 1 published site');
    expect(e.code).toBe('site_limit');
    expect(e.requiredPlan).toBe('starter');
    expect(e.message).toBe('Free plan allows 1 published site');
    expect(isLimitError(e)).toBe(true);
    expect(isLimitError(new Error('x'))).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/shared test`
Expected: FAIL — cannot resolve `./index` exports.

- [ ] **Step 3: Implement the types, `agentEventSchema` (zod discriminated union on `type`), `LimitError` (sets `name = 'LimitError'`), and `isLimitError`**

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/shared test && pnpm --filter @vb/shared typecheck`
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
git add packages/shared
git commit -m "shared: add plan, tier and agent event types with zod schema and LimitError"
```

---

### Task 3: `@vb/db` — client, test DB, IDs, auth and workspace schema

**Files:**
- Create: `packages/db/package.json`, `packages/db/tsconfig.json`, `packages/db/vitest.config.ts`, `packages/db/drizzle.config.ts`
- Create: `packages/db/src/index.ts`, `packages/db/src/client.ts`, `packages/db/src/test-db.ts`, `packages/db/src/id.ts`
- Create: `packages/db/src/schema/index.ts`, `packages/db/src/schema/auth.ts`, `packages/db/src/schema/workspaces.ts`
- Create: `packages/db/drizzle/0000_init.sql` (generated), `packages/db/scripts/migrate.ts`
- Create: `packages/db/src/testing.ts` (test seed helpers, exported as the `@vb/db/testing` subpath; spec 21.1)
- Test: `packages/db/src/test-db.test.ts`, `packages/db/src/id.test.ts`

**Interfaces:**
- Consumes: `@vb/shared` (`PlanId`).
- Produces: `Db`, `createDb(url)`, `createTestDb()`, `schema`, `newId()` (spec 8.2). Tables `user`, `session`, `account`, `verification` (Better Auth shape plus `role`, `signupIpHash`), `workspaces`, `workspaceMembers` with every column in spec 7.1 and 7.2 except the columns marked "added in Phase 2/3".
- Produces (`@vb/db/testing`, spec 21.1): `seedUser(db, opts?: { email?: string; name?: string; emailVerified?: boolean; role?: 'user' | 'admin' }): Promise<{ userId: string; email: string }>` (defaults: unique email `user-<n>@example.com`, verified `true`, role `user`); `seedAdmin(db)` (= `seedUser` with role `admin`); `seedWorkspace(db, opts?: { plan?: PlanId; billingInterval?: 'month' | 'year' | null; members?: number }): Promise<{ workspaceId: string; ownerId: string; memberIds: string[] }>` (creates the owner and `members` extra editor users). `package.json` `exports` adds `"./testing": "./src/testing.ts"` — the one allowed subpath besides `@vb/ui/styles.css`, and only test files may import it.
- Produces: scripts `pnpm --filter @vb/db generate` (`drizzle-kit generate`) and `pnpm --filter @vb/db migrate` (runs `scripts/migrate.ts` against `DATABASE_URL`). Later phases add one schema file and one generated migration each.

- [ ] **Step 1: Write the failing tests**

```ts
// id.test.ts
import { expect, it } from 'vitest';
import { newId } from './index';

it('makes time-ordered UUIDv7 strings', () => {
  const a = newId();
  const b = newId();
  expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(a < b).toBe(true);
});

// test-db.test.ts
import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { createTestDb, newId, schema } from './index';

it('applies migrations and round-trips a workspace', async () => {
  const db = await createTestDb();
  const userId = newId();
  await db.insert(schema.user).values({ id: userId, name: 'Sam', email: 'sam@example.com', emailVerified: false });
  const wsId = newId();
  await db.insert(schema.workspaces).values({ id: wsId, name: 'Sam', slug: 'sam', ownerUserId: userId, nextCreditGrantAt: new Date() });
  const [ws] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, wsId));
  expect(ws?.plan).toBe('free');
  expect(ws?.createdAt).toBeInstanceOf(Date);
});

it('seeds a workspace with an owner and editors', async () => {
  const { seedWorkspace } = await import('./testing');
  const db = await createTestDb();
  const s = await seedWorkspace(db, { plan: 'pro', members: 2 });
  const members = await db.select().from(schema.workspaceMembers);
  expect(members).toHaveLength(3);
  expect(members.filter((m) => m.role === 'owner').map((m) => m.userId)).toEqual([s.ownerId]);
  const [ws] = await db.select().from(schema.workspaces);
  expect(ws?.plan).toBe('pro');
});

it('gives each call its own empty database', async () => {
  const db = await createTestDb();
  expect(await db.select().from(schema.workspaces)).toEqual([]);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/db test`
Expected: FAIL — module exports missing.

- [ ] **Step 3: Write the schema files**

`auth.ts`: generate the four tables with `pnpm dlx @better-auth/cli generate --config ../auth/src/schema-config.ts --output src/schema/auth.ts` (a throwaway config created in Task 6 Step 1; until then hand-write the Better Auth v1 default columns), then add `role text not null default 'user'` and `signupIpHash text`. `workspaces.ts`: columns from spec 7.2 with `plan` typed as `PlanId` through `.$type<PlanId>()`, unique index on `slug`, PK (`workspace_id`, `user_id`) on members.

- [ ] **Step 4: Implement `createDb(url)` (node-postgres `Pool`, max 10), `createTestDb()` (new `PGlite()` per call, then `migrate(db, { migrationsFolder })` from `drizzle-orm/pglite/migrator`), and `newId()` (the `uuidv7` package)**

- [ ] **Step 5: Generate the migration**

Run: `pnpm --filter @vb/db generate`
Expected: `packages/db/drizzle/0000_*.sql` created with 6 tables.

- [ ] **Step 6: Run tests to verify they pass**

Run: `pnpm --filter @vb/db test && pnpm --filter @vb/db typecheck`
Expected: PASS, 4 tests.

- [ ] **Step 7: Commit**

```bash
git add packages/db
git commit -m "db: add drizzle client, pglite test db, uuidv7 ids, auth and workspace schema"
```

---

### Task 4: `@vb/db` — Redis client and rate limiter

**Files:**
- Create: `packages/db/src/redis.ts`, `packages/db/src/rate-limit.ts`
- Modify: `packages/db/src/index.ts` (export both)
- Test: `packages/db/src/rate-limit.test.ts`

**Interfaces:**
- Produces: `createRedis(url: string): Redis` — `memory://` returns an `ioredis-mock` instance, anything else a real `ioredis` client with `maxRetriesPerRequest: 3`. `rateLimit(redis, key, limit, windowSec): Promise<{ ok: boolean; retryAfterSec: number }>`.

- [ ] **Step 1: Write the failing test**

```ts
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRedis, rateLimit } from './index';

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-13T00:00:00Z') }));
afterEach(() => vi.useRealTimers());

it('allows up to the limit then blocks with a retry time', async () => {
  const redis = createRedis('memory://');
  for (let i = 0; i < 3; i++) expect((await rateLimit(redis, 'k', 3, 60)).ok).toBe(true);
  const blocked = await rateLimit(redis, 'k', 3, 60);
  expect(blocked.ok).toBe(false);
  expect(blocked.retryAfterSec).toBeGreaterThan(0);
  expect(blocked.retryAfterSec).toBeLessThanOrEqual(60);
});

it('frees a slot once the oldest hit leaves the window', async () => {
  const redis = createRedis('memory://');
  for (let i = 0; i < 3; i++) await rateLimit(redis, 'k2', 3, 60);
  vi.advanceTimersByTime(61_000);
  expect((await rateLimit(redis, 'k2', 3, 60)).ok).toBe(true);
});

it('keeps keys separate', async () => {
  const redis = createRedis('memory://');
  for (let i = 0; i < 3; i++) await rateLimit(redis, 'a', 3, 60);
  expect((await rateLimit(redis, 'b', 3, 60)).ok).toBe(true);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/db test rate-limit`
Expected: FAIL — `createRedis` not exported.

- [ ] **Step 3: Implement**

Sliding window on a sorted set at key `rl:{key}`, run as one `MULTI`:

```
ZREMRANGEBYSCORE rl:{key} 0 (now - windowMs)
ZCARD rl:{key}
→ if count >= limit: read oldest score with ZRANGE rl:{key} 0 0 WITHSCORES,
   retryAfterSec = ceil((oldest + windowMs - now) / 1000), return ok:false (do not add)
→ else ZADD rl:{key} now "{now}-{random}", PEXPIRE rl:{key} windowMs, return ok:true, retryAfterSec:0
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/db test`
Expected: PASS, 6 tests.

- [ ] **Step 5: Commit**

```bash
git add packages/db
git commit -m "db: add redis client factory and sliding window rate limiter"
```

---

### Task 5: `@vb/email` — mailer, test inbox and verify-email template

**Files:**
- Create: `packages/email/package.json`, `packages/email/tsconfig.json`, `packages/email/src/index.ts`, `packages/email/src/mailer.ts`, `packages/email/src/templates.ts`, `packages/email/src/layout.ts`
- Test: `packages/email/src/mailer.test.ts`, `packages/email/src/templates.test.ts`

**Interfaces:**
- Consumes: `@vb/db` (`Redis` type re-exported from `createRedis`). External: `resend`.
- Produces (spec 8.10): `Mailer`, `createMailer`, `readTestInbox`, `templates.verifyEmail(url)`. Memory transport writes JSON to Redis list `test-inbox:{to lowercased}` and keeps the last 20 messages for 1 hour.

- [ ] **Step 1: Write the failing tests**

```ts
// mailer.test.ts
import { createRedis } from '@vb/db';
import { expect, it, vi } from 'vitest';
import { createMailer, readTestInbox } from './index';

const send = vi.fn().mockResolvedValue({ data: { id: 'e1' }, error: null });
vi.mock('resend', () => ({ Resend: vi.fn(() => ({ emails: { send } })) }));

it('stores mail in the test inbox with the memory transport', async () => {
  const redis = createRedis('memory://');
  const mailer = createMailer({ transport: 'memory', redis });
  await mailer.send({ to: 'Sam@Example.com', subject: 'Hi', html: '<p>Hi</p>' });
  expect(await readTestInbox(redis, 'sam@example.com')).toEqual([{ subject: 'Hi', html: '<p>Hi</p>' }]);
});

it('sends through Resend with the from address', async () => {
  const mailer = createMailer({ transport: 'resend', apiKey: 're_test', from: 'VirtuosoBuild <hi@virtuosobuild.com>' });
  await mailer.send({ to: 'a@b.com', subject: 'S', html: '<p>H</p>' });
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ from: 'VirtuosoBuild <hi@virtuosobuild.com>', to: 'a@b.com', subject: 'S' }));
});

it('throws when Resend returns an error', async () => {
  send.mockResolvedValueOnce({ data: null, error: { message: 'bad domain' } });
  const mailer = createMailer({ transport: 'resend', apiKey: 're_test', from: 'x@y.com' });
  await expect(mailer.send({ to: 'a@b.com', subject: 'S', html: 'H' })).rejects.toThrow('bad domain');
});

// templates.test.ts
import { expect, it } from 'vitest';
import { templates } from './index';

it('builds the verify email with the link', () => {
  const t = templates.verifyEmail('https://virtuosobuild.com/api/auth/verify-email?token=abc');
  expect(t.subject).toBe('Confirm your email for VirtuosoBuild');
  expect(t.html).toContain('href="https://virtuosobuild.com/api/auth/verify-email?token=abc"');
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/email test`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `createMailer`, `readTestInbox`, `layout(bodyHtml)` (simple table layout, brand name, footer), and `templates.verifyEmail` (subject exactly `Confirm your email for VirtuosoBuild`, one button "Confirm email")**

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/email test`
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
git add packages/email
git commit -m "email: add resend and memory mailers with verify email template"
```

---

### Task 6: `@vb/auth` — Better Auth config, personal workspace, internal tokens

**Files:**
- Create: `packages/auth/package.json`, `packages/auth/tsconfig.json`, `packages/auth/src/index.ts`, `packages/auth/src/auth.ts`, `packages/auth/src/workspace.ts`, `packages/auth/src/slug.ts`, `packages/auth/src/internal-token.ts`, `packages/auth/src/schema-config.ts`
- Test: `packages/auth/src/workspace.test.ts`, `packages/auth/src/internal-token.test.ts`, `packages/auth/src/auth.test.ts`

**Interfaces:**
- Consumes: `@vb/db` (`Db`, `schema`, `newId`, `createTestDb`), `@vb/email` (`Mailer`, `templates`). External: `better-auth`, `jose`.
- Produces (spec 8.10): `createAuth(deps): Auth`, `type Auth = ReturnType<typeof createAuth>`, `createPersonalWorkspace(db, user)`, `signInternalToken`, `verifyInternalToken`. Also `slugify(name: string): string` (lowercase, `a-z0-9-`, max 40 chars, fallback `workspace`).

- [ ] **Step 1: Write the failing tests**

```ts
// workspace.test.ts
import { createTestDb, newId, schema } from '@vb/db';
import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { createPersonalWorkspace, slugify } from './index';

async function addUser(db: Awaited<ReturnType<typeof createTestDb>>, name: string, email: string) {
  const id = newId();
  await db.insert(schema.user).values({ id, name, email, emailVerified: false });
  return { id, name, email };
}

it('slugifies names', () => {
  expect(slugify('Sam Lee!')).toBe('sam-lee');
  expect(slugify('***')).toBe('workspace');
});

it('creates a free workspace with the user as owner', async () => {
  const db = await createTestDb();
  const u = await addUser(db, 'Sam Lee', 'sam@example.com');
  const { workspaceId } = await createPersonalWorkspace(db, u);
  const [ws] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
  expect(ws?.plan).toBe('free');
  expect(ws?.slug).toBe('sam-lee');
  const members = await db.select().from(schema.workspaceMembers).where(eq(schema.workspaceMembers.workspaceId, workspaceId));
  expect(members).toEqual([expect.objectContaining({ userId: u.id, role: 'owner' })]);
});

it('adds a suffix when the slug is taken', async () => {
  const db = await createTestDb();
  const a = await createPersonalWorkspace(db, await addUser(db, 'Sam Lee', 'a@example.com'));
  const b = await createPersonalWorkspace(db, await addUser(db, 'Sam Lee', 'b@example.com'));
  const rows = await db.select().from(schema.workspaces);
  expect(rows.map((r) => r.slug).sort()).toEqual(['sam-lee', 'sam-lee-2']);
  expect(a.workspaceId).not.toBe(b.workspaceId);
});

// internal-token.test.ts
import { afterEach, expect, it, vi } from 'vitest';
import { signInternalToken, verifyInternalToken } from './index';

const SECRET = 'x'.repeat(32);
afterEach(() => vi.useRealTimers());

it('round-trips claims for the right audience', async () => {
  const t = await signInternalToken({ sub: 'u1', wid: 'w1', pid: 'p1' }, SECRET, 'agent');
  expect(await verifyInternalToken(t, SECRET, 'agent')).toEqual({ sub: 'u1', wid: 'w1', pid: 'p1' });
});

it('rejects the wrong audience', async () => {
  const t = await signInternalToken({ sub: 'u1', wid: 'w1' }, SECRET, 'agent');
  await expect(verifyInternalToken(t, SECRET, 'data-api')).rejects.toThrow();
});

it('rejects after 5 minutes', async () => {
  vi.useFakeTimers({ now: new Date('2026-12-13T00:00:00Z') });
  const t = await signInternalToken({ sub: 'u1', wid: 'w1' }, SECRET, 'agent');
  vi.setSystemTime(new Date('2026-12-13T00:05:01Z'));
  await expect(verifyInternalToken(t, SECRET, 'agent')).rejects.toThrow();
});

// auth.test.ts
import { createRedis, createTestDb, schema } from '@vb/db';
import { createMailer, readTestInbox } from '@vb/email';
import { expect, it } from 'vitest';
import { createAuth } from './index';

async function setup() {
  const db = await createTestDb();
  const redis = createRedis('memory://');
  const auth = createAuth({ db, secret: 's'.repeat(32), baseUrl: 'http://localhost:3000', google: null, mailer: createMailer({ transport: 'memory', redis }) });
  return { db, redis, auth };
}

it('signup creates one workspace and sends a verify email', async () => {
  const { db, redis, auth } = await setup();
  await auth.api.signUpEmail({ body: { name: 'Sam', email: 'sam@example.com', password: 'correct-horse-9' } });
  expect(await db.select().from(schema.workspaces)).toHaveLength(1);
  const inbox = await readTestInbox(redis, 'sam@example.com');
  expect(inbox[0]?.subject).toBe('Confirm your email for VirtuosoBuild');
});

it('a second signup with the same email fails and makes no second workspace', async () => {
  const { db, auth } = await setup();
  await auth.api.signUpEmail({ body: { name: 'Sam', email: 'sam@example.com', password: 'correct-horse-9' } });
  await expect(auth.api.signUpEmail({ body: { name: 'Sam2', email: 'sam@example.com', password: 'correct-horse-9' } })).rejects.toThrow();
  expect(await db.select().from(schema.workspaces)).toHaveLength(1);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/auth test`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `slugify`, `createPersonalWorkspace` (try `slug`, then `slug-2`, `slug-3`… up to 50 inside one transaction; `nextCreditGrantAt = now`), and the token helpers (`jose` `SignJWT` HS256, `setIssuer('vb-web')`, `setAudience(audience)`, `setExpirationTime('5m')`; verify checks issuer and audience and returns only `sub`, `wid`, `pid`)**

- [ ] **Step 4: Implement `createAuth`**

Better Auth with `drizzleAdapter(db, { provider: 'pg', schema })`, `emailAndPassword: { enabled: true, minPasswordLength: 10, requireEmailVerification: false }`, `emailVerification: { sendOnSignUp: true, autoSignInAfterVerification: true, sendVerificationEmail: ({ user, url }) => mailer.send({ to: user.email, ...templates.verifyEmail(url) }) }`, `socialProviders.google` only when `google` is set, `user.additionalFields.role` (`type: 'string'`, `defaultValue: 'user'`, `input: false`), `databaseHooks.user.create.after` → `createPersonalWorkspace(db, user)`, `advanced.database.generateId: () => newId()`. Email verification is required later for AI runs and publishing (spec 4.1), so sign-in stays allowed before it.

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm --filter @vb/auth test && pnpm --filter @vb/auth typecheck`
Expected: PASS, 8 tests.

- [ ] **Step 6: Regenerate the auth schema from the real config and check for drift**

Run: `pnpm dlx @better-auth/cli generate --config packages/auth/src/schema-config.ts --output /tmp/auth-schema.ts && diff <(grep -o "'[a-z_]*'" /tmp/auth-schema.ts | sort -u) <(grep -o "'[a-z_]*'" packages/db/src/schema/auth.ts | sort -u)`
Expected: only `role` and `signup_ip_hash` lines differ (ours has extra). If other columns differ, update `packages/db/src/schema/auth.ts`, run `pnpm --filter @vb/db generate`, re-run tests.

- [ ] **Step 7: Commit**

```bash
git add packages/auth packages/db
git commit -m "auth: add better auth config, personal workspace on signup, internal tokens"
```

---

### Task 7: `@vb/ui` — design tokens and base components

**Files:**
- Create: `packages/ui/package.json`, `packages/ui/tsconfig.json`, `packages/ui/vitest.config.ts`, `packages/ui/components.json`
- Create: `packages/ui/src/index.ts`, `packages/ui/src/styles.css`, `packages/ui/src/lib/cn.ts`
- Create: `packages/ui/src/components/{button,input,label,card,dialog,dropdown-menu,avatar,sonner,separator,skeleton,badge}.tsx` (shadcn/ui, copied with the CLI, imports rewritten to local paths)
- Test: `packages/ui/src/components/button.test.tsx`

**Interfaces:**
- Produces: `cn(...classes)`, every component above as a named export, and `@vb/ui/styles.css` (Tailwind v4 `@import "tailwindcss"`, `@theme` tokens: `--color-brand: oklch(0.55 0.22 275)`, neutral scale, `--radius: 0.6rem`, fonts `Inter` for UI and `JetBrains Mono` for code). The `styles.css` path is the one allowed non-`index.ts` export (CSS, via `exports` in package.json).

- [ ] **Step 1: Write the failing test**

```tsx
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Button } from '../index';

it('renders a button with the brand variant classes', () => {
  render(<Button>Publish</Button>);
  const b = screen.getByRole('button', { name: 'Publish' });
  expect(b.className).toContain('bg-primary');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/ui test`
Expected: FAIL — `Button` not exported.

- [ ] **Step 3: Add components with `pnpm dlx shadcn@latest add <names>` into `src/components`, map `--primary` to `--color-brand` in `styles.css`, export all from `src/index.ts`**

Vitest uses `environment: 'jsdom'`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/ui test && pnpm --filter @vb/ui typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/ui
git commit -m "ui: add tailwind v4 tokens and shadcn base components"
```

---

### Task 8: `apps/web` — Next.js app with auth pages, server helpers and dashboard shell

**Files:**
- Create: `apps/web/package.json`, `apps/web/next.config.ts`, `apps/web/tsconfig.json`, `apps/web/vitest.config.ts`, `apps/web/postcss.config.mjs`
- Create: `apps/web/src/server/deps.ts`, `apps/web/src/server/session.ts`, `apps/web/src/server/workspace.ts`, `apps/web/src/server/http.ts`, `apps/web/src/server/env.ts`
- Create: `apps/web/src/lib/auth-client.ts`
- Create: `apps/web/src/app/layout.tsx`, `apps/web/src/app/globals.css`, `apps/web/src/app/page.tsx` (simple marketing placeholder: headline, "Start building" button)
- Create: `apps/web/src/app/api/auth/[...all]/route.ts`, `apps/web/src/app/api/test/inbox/route.ts`, `apps/web/src/app/api/health/route.ts`
- Create: `apps/web/src/app/(auth)/login/page.tsx`, `apps/web/src/app/(auth)/signup/page.tsx`, `apps/web/src/app/(auth)/verify-email/page.tsx`
- Create: `apps/web/src/app/(app)/layout.tsx` (sidebar: logo, Projects, Settings; top bar: workspace name, plan badge, user menu with Sign out), `apps/web/src/app/(app)/dashboard/page.tsx` (empty state: "Describe what you want to build" input, disabled with note "Coming in the next update"), `apps/web/src/app/(app)/settings/page.tsx` (name, email, verified status, resend verification button)
- Create: `apps/web/src/components/verify-banner.tsx` (shown in the app layout when `emailVerified` is false)
- Create: `apps/web/src/middleware.ts`
- Test: `apps/web/src/server/http.test.ts`, `apps/web/src/server/workspace.test.ts`, `apps/web/src/app/api/test/inbox/route.test.ts`

**Interfaces:**
- Consumes: `@vb/auth` (`createAuth`), `@vb/db` (`createDb`, `createRedis`, `schema`), `@vb/email` (`createMailer`, `readTestInbox`), `@vb/shared` (`LimitError`, `ApiErrorBody`), `@vb/ui`.
- Produces (spec 8.10): `getDeps()`, `getSessionUser()`, `requireUser()`, `SessionUser`, `requireWorkspace(user)`, `jsonError(err)`, `NotFoundError`, `ForbiddenError`, `ConflictError`. `env.ts` exports `env` parsed with zod from `process.env` (fails fast at startup with the list of missing names). `auth-client.ts` exports `authClient = createAuthClient({ baseURL: env.PUBLIC_WEB_URL })`.
- Produces: route `GET /api/test/inbox?to=<email>` → `{ messages: { subject, html }[] }`, and `GET /api/health` → `{ ok: true }`.

- [ ] **Step 1: Write the failing tests**

```ts
// http.test.ts
import { LimitError } from '@vb/shared';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { ConflictError, ForbiddenError, NotFoundError, jsonError } from './http';

it.each([
  [new LimitError('site_limit', 'starter', 'Upgrade'), 402, 'site_limit'],
  [new NotFoundError('nope'), 404, 'not_found'],
  [new ForbiddenError('no'), 403, 'forbidden'],
  [new ConflictError('taken'), 409, 'conflict'],
  [z.object({ a: z.string() }).safeParse({}).error, 400, 'bad_request'],
  [new Error('boom'), 500, 'internal'],
])('maps %s', async (err, status, code) => {
  const res = jsonError(err);
  expect(res.status).toBe(status);
  const body = await res.json();
  expect(body.error.code).toBe(code);
});

it('includes requiredPlan for limit errors and hides internal messages', async () => {
  expect((await jsonError(new LimitError('site_limit', 'starter', 'Upgrade')).json()).error.requiredPlan).toBe('starter');
  expect((await jsonError(new Error('db password is hunter2')).json()).error.message).toBe('Something went wrong');
});

// workspace.test.ts — requireWorkspace returns the personal workspace
import { createPersonalWorkspace } from '@vb/auth';
import { createTestDb, newId, schema } from '@vb/db';
import { expect, it } from 'vitest';
import { findWorkspaceForUser } from './workspace';

it('finds the owner workspace for a user', async () => {
  const db = await createTestDb();
  const id = newId();
  await db.insert(schema.user).values({ id, name: 'Sam', email: 's@e.com', emailVerified: true });
  const { workspaceId } = await createPersonalWorkspace(db, { id, name: 'Sam', email: 's@e.com' });
  expect((await findWorkspaceForUser(db, id))?.id).toBe(workspaceId);
});

// app/api/test/inbox/route.test.ts
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => vi.unstubAllEnvs());

it('is 404 in production', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('EMAIL_TRANSPORT', 'memory');
  const { GET } = await import('./route');
  expect((await GET(new Request('http://x/api/test/inbox?to=a@b.com'))).status).toBe(404);
});

it('is 404 when the transport is resend', async () => {
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('EMAIL_TRANSPORT', 'resend');
  const { GET } = await import('./route');
  expect((await GET(new Request('http://x/api/test/inbox?to=a@b.com'))).status).toBe(404);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/web test`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement server helpers**

`workspace.ts` exports `findWorkspaceForUser(db, userId)` (first workspace where the user is a member and `disabled_at` is null once that column exists; order by `created_at`) and `requireWorkspace(user)` which calls it with `getDeps().db` and throws `NotFoundError` if missing. `session.ts` reads the session with `getDeps().auth.api.getSession({ headers: await headers() })`. `requireUser()` calls `redirect('/login?next=' + encodeURIComponent(pathname))` when missing. `jsonError` returns `Response.json(body, { status })` and logs 500s to Sentry (`@sentry/nextjs`, initialized in Task 12).

- [ ] **Step 4: Implement routes and pages**

`api/auth/[...all]/route.ts` uses `toNextJsHandler(getDeps().auth)`. `middleware.ts` matches `/dashboard/:path*`, `/settings/:path*`, `/p/:path*` and redirects to `/login?next=…` when the Better Auth session cookie is absent (`getSessionCookie` from `better-auth/cookies`). Login and signup pages use `authClient.signIn.email` / `authClient.signUp.email` and a "Continue with Google" button shown only when `NEXT_PUBLIC_GOOGLE_ENABLED === 'true'`. Signup redirects to `/verify-email` ("Check your inbox", resend button with 60-second cooldown). `next` query param is honored only when it starts with `/` and not `//`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm --filter @vb/web test && pnpm --filter @vb/web typecheck && pnpm --filter @vb/web build`
Expected: PASS, build succeeds.

- [ ] **Step 6: Commit**

```bash
git add apps/web
git commit -m "web: add next app with auth pages, server helpers, test inbox and dashboard shell"
```

---

### Task 9: `apps/agent` — Hono skeleton with token check

**Files:**
- Create: `apps/agent/package.json`, `apps/agent/tsconfig.json`, `apps/agent/vitest.config.ts`
- Create: `apps/agent/src/app.ts`, `apps/agent/src/deps.ts`, `apps/agent/src/server.ts`, `apps/agent/src/middleware/require-token.ts`, `apps/agent/src/env.ts`
- Test: `apps/agent/src/app.test.ts`

**Interfaces:**
- Consumes: `@vb/auth` (`verifyInternalToken`, `signInternalToken` in tests), `@vb/db`.
- Produces (spec 8.10): `createApp(deps: AgentDeps): Hono`, `AgentDeps` (Phase 0 fields: `db`, `redis`, `jwtSecret`; Phase 1 adds `model`). Middleware `requireToken` sets `c.var.claims: { sub: string; wid: string; pid?: string }`. Route `GET /v1/whoami` (behind `requireToken`) returns the claims. CORS: origin `PUBLIC_WEB_URL` only, methods `GET, POST`, header `Authorization, Content-Type`.

- [ ] **Step 1: Write the failing test**

```ts
import { signInternalToken } from '@vb/auth';
import { createRedis, createTestDb } from '@vb/db';
import { expect, it } from 'vitest';
import { createApp } from './app';

const SECRET = 'x'.repeat(32);
async function app() {
  return createApp({ db: await createTestDb(), redis: createRedis('memory://'), jwtSecret: SECRET });
}

it('answers health checks', async () => {
  const res = await (await app()).request('/health');
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});

it('rejects requests without a token', async () => {
  expect((await (await app()).request('/v1/whoami')).status).toBe(401);
});

it('rejects a token made for the data api', async () => {
  const t = await signInternalToken({ sub: 'u1', wid: 'w1' }, SECRET, 'data-api');
  expect((await (await app()).request('/v1/whoami', { headers: { Authorization: `Bearer ${t}` } })).status).toBe(401);
});

it('accepts a valid agent token', async () => {
  const t = await signInternalToken({ sub: 'u1', wid: 'w1', pid: 'p1' }, SECRET, 'agent');
  const res = await (await app()).request('/v1/whoami', { headers: { Authorization: `Bearer ${t}` } });
  expect(await res.json()).toEqual({ sub: 'u1', wid: 'w1', pid: 'p1' });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/agent test`
Expected: FAIL — `./app` not found.

- [ ] **Step 3: Implement `createApp`, `requireToken` (401 body `ApiErrorBody` with code `forbidden`), `server.ts` (`@hono/node-server` on `PORT`, default 8787, graceful shutdown on SIGTERM that waits up to 30 s for open SSE streams)**

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/agent test && pnpm --filter @vb/agent typecheck`
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
git add apps/agent
git commit -m "agent: add hono skeleton with health check and internal token middleware"
```

---

### Task 10: `apps/worker` — pg-boss skeleton and `email.send` job

**Files:**
- Create: `apps/worker/package.json`, `apps/worker/tsconfig.json`, `apps/worker/vitest.config.ts`
- Create: `apps/worker/src/boss.ts`, `apps/worker/src/deps.ts`, `apps/worker/src/main.ts`, `apps/worker/src/env.ts`
- Create: `apps/worker/src/jobs/names.ts`, `apps/worker/src/jobs/index.ts`, `apps/worker/src/jobs/email-send.ts`
- Test: `apps/worker/src/jobs/email-send.test.ts`, `apps/worker/src/boss.int.test.ts`

**Interfaces:**
- Consumes: `@vb/db`, `@vb/email`.
- Produces (spec 8.10): `createBoss(databaseUrl)`, `registerJobs(boss, deps)`, `WorkerDeps`. `jobs/names.ts` re-exports `JOBS` from `@vb/shared` so `apps/web` can queue jobs without importing the worker. `handleEmailSend(deps: WorkerDeps, data: { to: string; subject: string; html: string }): Promise<void>`. `registerJobs` calls `boss.createQueue(name)` then `boss.work(name, handler)` for each job it knows; Phase 0 knows only `email.send`.

- [ ] **Step 1: Write the failing tests**

```ts
// email-send.test.ts
import { createRedis, createTestDb } from '@vb/db';
import { createMailer, readTestInbox } from '@vb/email';
import { expect, it } from 'vitest';
import { JOBS } from './names';
import { handleEmailSend } from './email-send';
import { registerJobs } from './index';

it('sends the email through the mailer', async () => {
  const redis = createRedis('memory://');
  const deps = { db: await createTestDb(), redis, mailer: createMailer({ transport: 'memory', redis }) };
  await handleEmailSend(deps, { to: 'a@b.com', subject: 'S', html: '<p>H</p>' });
  expect(await readTestInbox(redis, 'a@b.com')).toHaveLength(1);
});

it('registers the email job by its constant name', async () => {
  const names: string[] = [];
  const boss = { createQueue: async () => {}, work: async (n: string) => { names.push(n); return 'id'; } };
  const redis = createRedis('memory://');
  await registerJobs(boss as never, { db: await createTestDb(), redis, mailer: createMailer({ transport: 'memory', redis }) });
  expect(JOBS.emailSend).toBe('email.send');
  expect(names).toContain('email.send');
});

// boss.int.test.ts — runs only when DATABASE_URL_TEST is set (CI service)
import { describe, expect, it } from 'vitest';
import { createBoss } from './boss';

describe.skipIf(!process.env.DATABASE_URL_TEST)('pg-boss against postgres', () => {
  it('starts, sends and receives a job', async () => {
    const boss = createBoss(process.env.DATABASE_URL_TEST!);
    await boss.start();
    await boss.createQueue('t.echo');
    const got = new Promise<unknown>((r) => boss.work('t.echo', async ([job]) => r(job?.data)));
    await boss.send('t.echo', { n: 1 });
    expect(await got).toEqual({ n: 1 });
    await boss.stop({ graceful: false });
  }, 20_000);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/worker test`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement `createBoss` (`new PgBoss({ connectionString, schema: 'pgboss' })`), `JOBS`, `handleEmailSend`, `registerJobs`, and `main.ts` (build deps from env, `boss.start()`, `registerJobs`, stop gracefully on SIGTERM)**

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/worker test && pnpm --filter @vb/worker typecheck`
Expected: PASS (integration test skipped locally unless `DATABASE_URL_TEST` is set).

- [ ] **Step 5: Commit**

```bash
git add apps/worker
git commit -m "worker: add pg-boss skeleton, job names and email.send job"
```

---

### Task 11: Local development setup

**Files:**
- Create: `docker-compose.yml`, `.env.example`, `scripts/dev-setup.sh`
- Modify: `README.md` (Dev setup section)
- Modify: root `package.json` (scripts `db:up`, `db:migrate`, `setup`)

**Interfaces:**
- Produces: `docker compose up -d` gives Postgres 17 on `5432` (`vb`/`vb`, databases `vb` and `vb_test`) and Valkey 8 on `6379`. `pnpm setup` = copy `.env.example` to `.env` if missing, `docker compose up -d`, wait for Postgres, `pnpm --filter @vb/db migrate`. `pnpm dev` starts web on 3000, agent on 8787, worker.
- `.env.example` lists every name from spec section 20 with local defaults for this phase (`DATABASE_URL=postgres://vb:vb@localhost:5432/vb`, `REDIS_URL=redis://localhost:6379`, `EMAIL_TRANSPORT=memory`, `PUBLIC_WEB_URL=http://localhost:3000`, `PUBLIC_AGENT_URL=http://localhost:8787`, `BETTER_AUTH_URL=http://localhost:3000`) and empty values for the rest.

- [ ] **Step 1: Write the files**

`scripts/dev-setup.sh` uses `set -euo pipefail` and polls `docker compose exec -T postgres pg_isready -U vb` up to 30 times, 1 second apart. Postgres init script creates `vb_test`.

- [ ] **Step 2: Verify from a clean checkout**

Run: `docker compose down -v && pnpm setup && pnpm dev` then in another shell `curl -s localhost:3000/api/health && curl -s localhost:8787/health`
Expected: `{"ok":true}` twice.

- [ ] **Step 3: Commit**

```bash
git add docker-compose.yml .env.example scripts README.md package.json
git commit -m "dev: add docker compose, env example and one-command setup"
```

---

### Task 12: Error tracking, OVH deploy and end-to-end signup test

**Files:**
- Create: `deploy/ovh/docker-compose.yaml`, `deploy/ovh/settings.env`, `deploy/ovh/deploy.sh`, `apps/web/Dockerfile`, `apps/agent/Dockerfile`, `apps/worker/Dockerfile`, `.github/workflows/deploy-ovh.yml`
- Create: `apps/web/sentry.server.config.ts`, `apps/web/sentry.client.config.ts`, `apps/web/instrumentation.ts`, `apps/agent/src/sentry.ts`, `apps/worker/src/sentry.ts`
- Create: `e2e/package.json`, `e2e/playwright.config.ts`, `e2e/tests/signup.spec.ts`
- Modify: `.github/workflows/ci.yml` (job `e2e` on push to `main`)

**Interfaces:**
- Consumes: everything above.
- Produces: the OVH stack (spec 5.2), set up the same way as RiseLocale on the shared server.
  - `deploy/ovh/docker-compose.yaml`, Compose project `virtuosobuild`: `web` (image from `apps/web/Dockerfile`, `pnpm --filter @vb/web start`, health `/api/health`, Traefik host `virtuosobuild.com`), `agent` (health `/health`, Traefik host `agent.virtuosobuild.com`), `worker` (no Traefik labels), `postgres` (`postgres:17-alpine`, volume `postgres-data`), `redis` (`redis:7`, password, `noeviction`, append-only), `backup` (daily `pg_dump -Fc` into `./backups`, kept 7 days). No service publishes a host port. Traefik labels use entrypoint `websecure`, cert resolver `letsencrypt` and `traefik.docker.network: virtuosobuild_vb-network`.
  - Each Dockerfile builds with `corepack enable && pnpm install --frozen-lockfile && pnpm turbo build --filter=@vb/<app>...` and runs as a non-root user.
  - `deploy/ovh/settings.env`: non-secret spec section 20 values (public URLs, `EMAIL_TRANSPORT=resend`, `AGENT_MODEL=anthropic`).
  - `deploy/ovh/deploy.sh` (runs on the server in `/docker/virtuosobuild`): makes `secrets.env` once (`POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `BETTER_AUTH_SECRET`, `INTERNAL_JWT_SECRET`, `IP_HASH_SALT`), joins `settings.env`, `secrets.env` and `app.env` (third-party keys, filled by hand on the server) into `.env`, pulls the images, runs `docker compose run --rm web pnpm --filter @vb/db migrate`, then `docker compose up -d --remove-orphans` and waits for `/api/health`.
  - `.github/workflows/deploy-ovh.yml`: builds and pushes `ghcr.io/dev-perceptric/virtuoso-build-{web,agent,worker}:<sha>`, copies `deploy/ovh/` to `/docker/virtuosobuild` with `rsync` (keeping `secrets.env`, `app.env`, `.env` and `backups`), then pipes a GHCR read token into `ssh ubuntu@149.56.19.140 "VB_TAG=<sha> bash /docker/virtuosobuild/deploy.sh"`. Secret: `OVH_SSH_KEY`. Runs on push to `main` after CI passes.
- Sentry: each app calls `Sentry.init({ dsn, tracesSampleRate: 0.1, environment })` only when its DSN is set.

- [ ] **Step 1: Write the failing end-to-end test**

```ts
// e2e/tests/signup.spec.ts
import { expect, test } from '@playwright/test';

test('sign up, verify email, land on dashboard', async ({ page, request }) => {
  const email = `e2e+${Date.now()}@example.com`;
  await page.goto('/signup');
  await page.getByLabel('Name').fill('E2E User');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('correct-horse-9');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/verify-email/);

  const inbox = await (await request.get(`/api/test/inbox?to=${encodeURIComponent(email)}`)).json();
  const link = /href="([^"]+)"/.exec(inbox.messages[0].html)?.[1];
  expect(link).toBeTruthy();
  await page.goto(link!);

  await page.goto('/dashboard');
  await expect(page.getByText('Free')).toBeVisible();
  await expect(page.getByText('Describe what you want to build')).toBeVisible();
  await expect(page.getByText('Confirm your email')).toHaveCount(0);
});

test('signed-out visit to the dashboard goes to login', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
});
```

`playwright.config.ts`: `baseURL: 'http://localhost:3000'`, `webServer` runs `pnpm --filter @vb/web start` with `EMAIL_TRANSPORT=memory`, `use: { trace: 'off' }`.

- [ ] **Step 2: Run it to verify the flow works end to end**

Run: `pnpm setup && pnpm build && pnpm --filter @vb/e2e exec playwright test --trace off`
Expected: 2 passed. If it fails, fix the app (not the test) and re-run.

- [ ] **Step 3: Validate the stack**

Run: `docker compose -f deploy/ovh/docker-compose.yaml --env-file deploy/ovh/settings.env config -q` with dummy secrets exported, then `bash -n deploy/ovh/deploy.sh`
Expected: no output from either. Then build the three images locally (`docker build -f apps/web/Dockerfile .` and the same for agent and worker).

- [ ] **Step 4: Commit**

```bash
git add deploy apps e2e .github
git commit -m "ops: add sentry, OVH deploy and signup end-to-end test"
```

---

## Phase 0 done when

- `pnpm lint && pnpm typecheck && pnpm test && pnpm build` pass in CI.
- The Playwright signup test passes in CI on `main`.
- The first deploy to the OVH server serves `https://virtuosobuild.com/api/health` and `https://agent.virtuosobuild.com/health`.
