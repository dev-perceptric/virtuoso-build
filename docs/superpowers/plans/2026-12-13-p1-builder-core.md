# Phase 1 — Builder Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A signed-in, email-verified user types a prompt, an AI agent writes a real Vite + React project, the user watches the files stream in, sees a live preview in a sandboxed iframe, and can restore any earlier version.

**Architecture:** Project files are content-addressed blobs; each finished agent run writes one `project_versions` row whose manifest maps paths to blob hashes. `apps/agent` runs the Claude tool-use loop (`@vb/agent-core`) on an in-memory `WorkingTree`, appends every `AgentEvent` to a per-run event bus (Redis stream), and serves those events as SSE, so a dropped tab can resume. `apps/web` bundles the current files in a Web Worker with `esbuild-wasm` (`@vb/bundler`, preview mode) and hands the output to a cross-site iframe on `preview.vbsite.app`.

**Tech Stack:** TypeScript 5 (strict), pnpm + Turborepo, Drizzle + Postgres (PGlite in tests), Hono on Node 24, Next.js 16 App Router, `@anthropic-ai/sdk` (beta Messages streaming), `zod`, `partial-json`, `esbuild` / `esbuild-wasm`, esm.sh import maps, `@tailwindcss/browser`, Monaco (read-only view), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-13-virtuosobuild-design.md` (sections 7.3, 7.4, 8.1, 8.3 `MODEL_TIERS`/`costUsdMicros`, 8.4–8.7, 8.10, 9, 10, 11, 17, 21, 23)

## Global Constraints

- Every package exports only from `src/index.ts`; no deep imports across packages (spec 6).
- IDs are UUIDv7 from `newId()` in `@vb/db` (spec D20).
- Model tiers are exactly: `fast` → `claude-haiku-5-5`, `smart` → `claude-sonnet-5-5`, `max` → `claude-opus-5-5`; credits 1 / 8 / 16; effort `medium`; task budget 60,000 / 80,000 / 80,000; max loop turns 25 (spec 3.2).
- Prices (USD per million tokens, input / output / cache read): Haiku 5.5 0.10 / 0.50 / 0.01; Sonnet 5.5 2.00 / 10.00 / 0.10; Opus 5.5 4.00 / 20.00 / 0.20. Cache writes = 1.25× input (spec 3.2).
- `PATH_RULES`: `maxFiles: 300`, `maxFileBytes: 200_000`, `maxProjectBytes: 5_000_000`, `writableRoots: ['src/', 'public/', 'entities/']`, `writableFiles: ['index.html', 'vb.config.json']`. Paths: no `..`, no leading `/`, only `[A-Za-z0-9._/-]`, length ≤ 200 (spec 8.4, 17).
- `package.json`, `vite.config.ts`, `tsconfig.json` are read-only to the agent; dependencies change only through `add_dependency` with names in `OPTIONAL_DEPENDENCIES` = `recharts`, `date-fns`, `react-hook-form`, `@hookform/resolvers`, `motion` (spec 9.1, 9.2).
- Agent request: `max_tokens: 32000`, `thinking: { type: 'adaptive' }`, `output_config: { effort, task_budget: { type: 'tokens', total } }`, top-level `cache_control: { type: 'ephemeral' }`, betas `['task-budgets-2026-03-13']`, plus `'server-side-fallback-2026-07-01'` and `fallbacks: 'default'` for `smart` and `max` only (spec 10.2).
- First user message order: `<project>` → `<recent_chat>` (last 6 messages, each cut to 1,500 characters) → `<request>` (spec 10.2).
- Redis run stream key `run:{runId}`, max length 5,000, expiry 1 hour; owner key `run-owner:{runId}` (spec 10.1).
- Agent JWT from `POST /api/agent-token`, claims `sub`, `wid`, `pid`, audience `agent`, 5-minute life (spec 10.1, 8.10).
- Rate limit: 20 agent run starts per user per minute (spec 17).
- Preview iframe: `${PUBLIC_PREVIEW_URL}/frame.html?pid=<projectId>`, `sandbox="allow-scripts allow-forms allow-modals allow-popups allow-same-origin"`; both sides check `event.origin` (spec 11, 17).
- Refunds: full refund when status is `refused`; when status is `failed` and no file changed; when status is `canceled` and no tool call ran (spec 3.2).
- Credits and plan gating are out of scope: the agent calls a `CreditGate` whose Phase 1 implementation charges 0. Phase 2 replaces it.
- `production` bundling, publishing, `define_entity`, `@vb/sdk`, `src/lib/vb.ts` and the visual-edit `vbLoc` plugin are out of scope (Phases 3, 4, 5).
- No real Anthropic calls in CI. Tests use `FakeModelClient`.

## Review Focus

1. **The model writes code that does not compile** (syntax error, import of a missing file). Expect: preview shows an error bar naming the file and line, the iframe keeps the last good render, nothing crashes. Test: `bundler › returns mapped errors for a syntax error` in Task 7 and `run-state › keeps last good preview on bundle error` in Task 16.
2. **`edit_file` with an `old_str` that matches zero times or twice.** Expect: the tool returns `is_error: true` with a message saying how many matches it found, the file is unchanged, and the loop continues. Test: `WorkingTree › edit throws on 0 and on 2 matches` in Task 5 and `executeTool › edit_file error leaves file unchanged` in Task 8.
3. **The user closes the tab or loses network mid-run.** Expect: the run keeps going, the version is saved, and reopening the editor shows the finished run; a reconnect with `after=<lastId>` replays only missed events. Test: `routes › resume returns only events after the given id` in Task 13 and `RunManager › run finishes after the SSE reader goes away` in Task 12.
4. **Two messages sent fast on the same project (double click, two tabs).** Expect: the second start gets HTTP 409 `conflict`, nothing is charged twice, and no second `agent_runs` row exists. Test: `RunManager › second start while running throws conflict` in Task 12.
5. **The model tries to write outside the allowed paths** (`../secrets`, `/etc/passwd`, `package.json`, `node_modules/x.js`). Expect: rejected with a reason, file tree unchanged. Test: `validatePath` table test in Task 3 and `executeTool › write_file to package.json is rejected` in Task 8.

---

### Task 1: Database tables for projects, files, versions, chat and runs

**Files:**
- Create: `packages/db/src/schema/projects.ts`
- Create: `packages/db/src/schema/agent.ts`
- Modify: `packages/db/src/schema/index.ts` (re-export both)
- Create: `packages/db/drizzle/<next>_projects_agent.sql` (generated)
- Test: `packages/db/src/schema/projects.test.ts`

**Interfaces:**
- Consumes: `user`, `workspaces` tables from Phase 0; `createTestDb()`, `newId()` from `@vb/db`.
- Produces: Drizzle tables `projects`, `fileBlobs`, `projectVersions`, `chatMessages`, `agentRuns` with exactly the columns in spec 7.3 and 7.4 (camelCase TS names, snake_case SQL names); exported types `ProjectRow`, `ProjectVersionRow`, `ChatMessageRow`, `AgentRunRow`; type `VersionSource = 'template' | 'agent' | 'user' | 'restore' | 'visual' | 'remix'`. Partial unique index `agent_runs_one_running` on `(project_id) WHERE status = 'running'`. Index `project_versions_project_created_idx` on `(project_id, created_at desc)`; index `chat_messages_project_created_idx` on `(project_id, created_at)`.

- [ ] **Step 1: Write the failing test**

```ts
// packages/db/src/schema/projects.test.ts
import { describe, it, expect } from 'vitest';
import { createTestDb, newId, schema } from '../index';

async function seed(db: Awaited<ReturnType<typeof createTestDb>>) {
  const userId = newId(); const workspaceId = newId(); const projectId = newId();
  await db.insert(schema.user).values({ id: userId, email: 'a@b.co', name: 'A', emailVerified: true, createdAt: new Date(), updatedAt: new Date() });
  await db.insert(schema.workspaces).values({ id: workspaceId, name: 'A', slug: 'a', ownerUserId: userId, nextCreditGrantAt: new Date() });
  await db.insert(schema.projects).values({ id: projectId, workspaceId, name: 'Site', createdBy: userId });
  return { userId, workspaceId, projectId };
}

describe('projects schema', () => {
  it('defaults kind to site and model tier to fast', async () => {
    const db = await createTestDb(); const { projectId } = await seed(db);
    const [p] = await db.select().from(schema.projects);
    expect(p.id).toBe(projectId); expect(p.kind).toBe('site'); expect(p.modelTier).toBe('fast'); expect(p.currentVersionId).toBeNull();
  });
  it('allows only one running agent run per project', async () => {
    const db = await createTestDb(); const { projectId, workspaceId, userId } = await seed(db);
    const msg = newId();
    await db.insert(schema.chatMessages).values({ id: msg, projectId, role: 'user', text: 'hi', createdBy: userId });
    const base = { projectId, workspaceId, userMessageId: msg, modelTier: 'fast', model: 'claude-haiku-5-5', status: 'running', creditsCharged: 0, startedAt: new Date() } as const;
    await db.insert(schema.agentRuns).values({ id: newId(), ...base });
    await expect(db.insert(schema.agentRuns).values({ id: newId(), ...base })).rejects.toThrow(/agent_runs_one_running|unique/i);
    await db.insert(schema.agentRuns).values({ id: newId(), ...base, status: 'done' }); // finished runs are not limited
  });
  it('stores a manifest as jsonb', async () => {
    const db = await createTestDb(); const { projectId } = await seed(db);
    await db.insert(schema.projectVersions).values({ id: newId(), projectId, manifest: { 'src/App.tsx': 'abc' }, summary: 'x', source: 'template' });
    const [v] = await db.select().from(schema.projectVersions);
    expect(v.manifest).toEqual({ 'src/App.tsx': 'abc' });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/db test -- projects.test`
Expected: FAIL with `schema.projects` undefined.

- [ ] **Step 3: Implement the tables in `packages/db/src/schema/projects.ts` and `agent.ts`**

Columns, types and defaults exactly as spec 7.3 and 7.4. `status`, `role`, `source`, `kind`, `model_tier` are `text` with TS `$type<...>()` unions. `cost_usd_micros` is `bigint` with `mode: 'number'`. Then run `pnpm --filter @vb/db generate` to write the migration and commit the generated SQL. `createTestDb()` already applies every file in `packages/db/drizzle/`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/db test -- projects.test`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/db/src/schema packages/db/drizzle
git commit -m "db: add projects, file blobs, versions, chat messages and agent runs tables"
```

---

### Task 2: Model tiers and cost math in `@vb/billing`

Phase 1 creates `@vb/billing` with only the model pieces the agent needs. Phase 2 adds plans, buckets and Stripe to the same package.

**Files:**
- Create: `packages/billing/package.json` (name `@vb/billing`, deps `@vb/shared`)
- Create: `packages/billing/src/model-tiers.ts`
- Create: `packages/billing/src/model-prices.ts`
- Create: `packages/billing/src/index.ts`
- Test: `packages/billing/src/model-prices.test.ts`

**Interfaces:**
- Consumes: `ModelTier` from `@vb/shared`.
- Produces (spec 8.3, exact):
  - `MODEL_TIERS: Record<ModelTier, { model: string; credits: number; effort: 'low' | 'medium' | 'high'; taskBudget: number; maxTurns: number }>`
  - `MODEL_PRICES: Record<string, { inputPerM: number; outputPerM: number; cacheReadPerM: number }>` keyed by model ID
  - `costUsdMicros(model: string, usage: { input: number; output: number; cacheRead: number; cacheWrite: number }): number` — throws `Error('unknown model: <id>')` for a model not in `MODEL_PRICES`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { MODEL_TIERS, costUsdMicros } from './index';

describe('model tiers', () => {
  it('pins tier settings from the spec', () => {
    expect(MODEL_TIERS.fast).toEqual({ model: 'claude-haiku-5-5', credits: 1, effort: 'medium', taskBudget: 60_000, maxTurns: 25 });
    expect(MODEL_TIERS.smart).toEqual({ model: 'claude-sonnet-5-5', credits: 8, effort: 'medium', taskBudget: 80_000, maxTurns: 25 });
    expect(MODEL_TIERS.max).toEqual({ model: 'claude-opus-5-5', credits: 16, effort: 'medium', taskBudget: 80_000, maxTurns: 25 });
  });
});

describe('costUsdMicros', () => {
  it('prices sonnet usage including cache reads and writes', () => {
    // 1M input = $2, 100k output = $1, 1M cache read = $0.10, 100k cache write = 1.25 * $0.20 = $0.25
    expect(costUsdMicros('claude-sonnet-5-5', { input: 1_000_000, output: 100_000, cacheRead: 1_000_000, cacheWrite: 100_000 })).toBe(3_350_000);
  });
  it('prices haiku', () => {
    expect(costUsdMicros('claude-haiku-5-5', { input: 10_000, output: 2_000, cacheRead: 50_000, cacheWrite: 0 })).toBe(2_500);
  });
  it('throws on unknown model', () => {
    expect(() => costUsdMicros('gpt-x', { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 })).toThrow('unknown model: gpt-x');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/billing test`
Expected: FAIL, module `./index` not found.

- [ ] **Step 3: Implement** `MODEL_TIERS`, `MODEL_PRICES` (values from Global Constraints) and `costUsdMicros` as `Math.round(input*inputPerM + output*outputPerM + cacheRead*cacheReadPerM + cacheWrite*inputPerM*1.25)` where `*PerM` is micro-dollars per token (`USD per M tokens` × 1).

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/billing test`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/billing pnpm-lock.yaml
git commit -m "billing: add model tiers, model prices and run cost math"
```

---

### Task 3: Path rules in `@vb/project-fs`

**Files:**
- Create: `packages/project-fs/package.json` (name `@vb/project-fs`, deps `@vb/db`, `@vb/shared`)
- Create: `packages/project-fs/src/paths.ts`
- Create: `packages/project-fs/src/index.ts`
- Test: `packages/project-fs/src/paths.test.ts`

**Interfaces:**
- Produces: `PATH_RULES` (values in Global Constraints, `as const`); `validatePath(path: string, mode: 'read' | 'write'): { ok: true } | { ok: false; reason: string }`; `READ_ONLY_FILES = ['package.json', 'vite.config.ts', 'tsconfig.json'] as const`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { validatePath } from './index';

describe('validatePath', () => {
  it.each([
    ['src/App.tsx', 'write', true],
    ['src/components/ui/button.tsx', 'write', true],
    ['public/logo.svg', 'write', true],
    ['entities/Task.json', 'write', true],
    ['index.html', 'write', true],
    ['vb.config.json', 'write', true],
    ['package.json', 'read', true],
    ['package.json', 'write', false],
    ['vite.config.ts', 'write', false],
    ['tsconfig.json', 'write', false],
    ['../secrets.txt', 'read', false],
    ['src/../package.json', 'write', false],
    ['/etc/passwd', 'read', false],
    ['node_modules/x.js', 'write', false],
    ['src/has space.tsx', 'write', false],
    ['src/ümlaut.tsx', 'write', false],
    ['src/', 'write', false],
    ['', 'read', false],
    ['src/' + 'a'.repeat(200) + '.ts', 'write', false],
  ] as const)('%s (%s) -> %s', (path, mode, ok) => {
    const r = validatePath(path, mode);
    expect(r.ok).toBe(ok);
    if (!r.ok) expect(r.reason.length).toBeGreaterThan(5);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/project-fs test -- paths`
Expected: FAIL, `validatePath` not exported.

- [ ] **Step 3: Implement `validatePath`**

Checks in order: non-empty and ≤ 200 chars; regex `^[A-Za-z0-9._/-]+$`; no leading `/`; no segment equal to `..` or `.`; no trailing `/`. For `'write'`: path is in `writableFiles` or starts with one of `writableRoots`. Reasons are plain sentences, e.g. `"package.json is managed by VirtuosoBuild. Use add_dependency to add packages."` for read-only files.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/project-fs test -- paths`
Expected: PASS (19 cases).

- [ ] **Step 5: Commit**

```bash
git add packages/project-fs pnpm-lock.yaml
git commit -m "project-fs: add path rules and validatePath"
```

---

### Task 4: Blob storage and versions in `@vb/project-fs`

**Files:**
- Create: `packages/project-fs/src/store.ts`
- Modify: `packages/project-fs/src/index.ts`
- Test: `packages/project-fs/src/store.test.ts`

**Interfaces:**
- Consumes: `Db`, `schema.fileBlobs`, `schema.projectVersions`, `schema.projects`, `newId()`.
- Produces (spec 8.4, exact): `type Manifest`, `type FileMap`, `putBlobs(db, files): Promise<Manifest>`, `readFiles(db, manifest, paths?): Promise<FileMap>`, `createVersion(db, { projectId, parentVersionId, manifest, summary, source, createdBy }): Promise<string>`, `getCurrentFiles(db, projectId): Promise<{ versionId: string; files: FileMap }>`. Also `sha256Hex(content: string): string`.
- `createVersion` also sets `projects.current_version_id` and `projects.updated_at` in the same transaction.
- `getCurrentFiles` throws `Error('project has no version: <id>')` when `current_version_id` is null.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { createTestDb, schema } from '@vb/db';
import { putBlobs, readFiles, createVersion, getCurrentFiles, sha256Hex } from './index';
import { seedProject } from '@vb/db/testing'; // creates user, workspace, project; returns ids

describe('blob store', () => {
  it('dedupes identical content', async () => {
    const db = await createTestDb();
    const m = await putBlobs(db, { 'a.txt': 'same', 'b.txt': 'same' });
    expect(m['a.txt']).toBe(sha256Hex('same')); expect(m['b.txt']).toBe(m['a.txt']);
    expect(await db.select().from(schema.fileBlobs)).toHaveLength(1);
  });
  it('reads back all or selected paths', async () => {
    const db = await createTestDb();
    const m = await putBlobs(db, { 'a.txt': 'A', 'b.txt': 'B' });
    expect(await readFiles(db, m)).toEqual({ 'a.txt': 'A', 'b.txt': 'B' });
    expect(await readFiles(db, m, ['b.txt'])).toEqual({ 'b.txt': 'B' });
  });
  it('createVersion moves the project pointer and getCurrentFiles returns its files', async () => {
    const db = await createTestDb(); const { projectId, userId } = await seedProject(db);
    const v1 = await createVersion(db, { projectId, parentVersionId: null, manifest: await putBlobs(db, { 'src/App.tsx': 'v1' }), summary: 'one', source: 'template', createdBy: null });
    const v2 = await createVersion(db, { projectId, parentVersionId: v1, manifest: await putBlobs(db, { 'src/App.tsx': 'v2' }), summary: 'two', source: 'agent', createdBy: userId });
    const cur = await getCurrentFiles(db, projectId);
    expect(cur.versionId).toBe(v2); expect(cur.files).toEqual({ 'src/App.tsx': 'v2' });
  });
  it('getCurrentFiles throws for a project with no version', async () => {
    const db = await createTestDb(); const { projectId } = await seedProject(db);
    await expect(getCurrentFiles(db, projectId)).rejects.toThrow(`project has no version: ${projectId}`);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/project-fs test -- store`
Expected: FAIL, `putBlobs` not exported.

- [ ] **Step 3: Implement** in `store.ts`. `putBlobs` uses `insert ... onConflictDoNothing()` on `hash`, in batches of 100. `sha256Hex` uses `node:crypto`. Add to `packages/db/src/testing.ts` (the shared test seed module from Phase 0, spec 21.1): `seedProject(db, opts?)` (no version), `seedProjectWithFiles(db, files, opts?)` and `seedProjectWithVersion(db, opts?)` with the exact signatures in spec 21.1. They insert `file_blobs` and `project_versions` rows directly through `schema` (sha256 via `node:crypto`), so `@vb/db` keeps no dependency on `@vb/project-fs`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/project-fs test -- store`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/project-fs
git commit -m "project-fs: add content-addressed blobs and project versions"
```

---

### Task 5: `WorkingTree` for in-run edits

**Files:**
- Create: `packages/project-fs/src/working-tree.ts`
- Modify: `packages/project-fs/src/index.ts`
- Test: `packages/project-fs/src/working-tree.test.ts`

**Interfaces:**
- Produces (spec 8.4, exact): `class WorkingTree` with `constructor(files: FileMap)`, `list(): string[]` (sorted), `read(path): string | undefined`, `write(path, content): void`, `edit(path, oldStr, newStr): void`, `delete(path): void`, `changedPaths(): string[]` (sorted; includes deleted paths), `toFileMap(): FileMap`. Plus `sizes(): Record<string, number>` (UTF-8 byte length).
- Errors are `class TreeError extends Error { code: 'not_found' | 'no_match' | 'multiple_matches' | 'too_many_files' | 'file_too_large' | 'project_too_large' }` exported from the package.
- `WorkingTree` does not call `validatePath`; tool code does (Task 8).

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { WorkingTree, TreeError, PATH_RULES } from './index';

describe('WorkingTree', () => {
  it('tracks writes, edits and deletes as changes', () => {
    const t = new WorkingTree({ 'src/App.tsx': 'hello world', 'src/old.ts': 'x' });
    t.write('src/New.tsx', 'n'); t.edit('src/App.tsx', 'world', 'there'); t.delete('src/old.ts');
    expect(t.read('src/App.tsx')).toBe('hello there');
    expect(t.changedPaths()).toEqual(['src/App.tsx', 'src/New.tsx', 'src/old.ts']);
    expect(t.toFileMap()).toEqual({ 'src/App.tsx': 'hello there', 'src/New.tsx': 'n' });
  });
  it('writing identical content is not a change', () => {
    const t = new WorkingTree({ 'a.ts': 'x' }); t.write('a.ts', 'x');
    expect(t.changedPaths()).toEqual([]);
  });
  it('edit throws on 0 and on 2 matches and leaves the file unchanged', () => {
    const t = new WorkingTree({ 'a.ts': 'foo foo' });
    expect(() => t.edit('a.ts', 'bar', 'x')).toThrow(expect.objectContaining({ code: 'no_match' }));
    expect(() => t.edit('a.ts', 'foo', 'x')).toThrow(expect.objectContaining({ code: 'multiple_matches' }));
    expect(t.read('a.ts')).toBe('foo foo'); expect(t.changedPaths()).toEqual([]);
  });
  it('edit and delete on a missing file throw not_found', () => {
    const t = new WorkingTree({});
    expect(() => t.edit('a.ts', 'a', 'b')).toThrow(expect.objectContaining({ code: 'not_found' }));
    expect(() => t.delete('a.ts')).toThrow(expect.objectContaining({ code: 'not_found' }));
  });
  it('enforces size and count limits', () => {
    const t = new WorkingTree({});
    expect(() => t.write('big.ts', 'x'.repeat(PATH_RULES.maxFileBytes + 1))).toThrow(expect.objectContaining({ code: 'file_too_large' }));
    const many = Object.fromEntries(Array.from({ length: PATH_RULES.maxFiles }, (_, i) => [`f${i}.ts`, '']));
    expect(() => new WorkingTree(many).write('one-more.ts', '')).toThrow(expect.objectContaining({ code: 'too_many_files' }));
    const nearFull = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`f${i}.ts`, 'x'.repeat(199_000)]));
    expect(() => new WorkingTree(nearFull).write('g.ts', 'x'.repeat(100_000))).toThrow(expect.objectContaining({ code: 'project_too_large' }));
  });
  it('counts bytes, not characters', () => {
    expect(new WorkingTree({ 'a.ts': 'é' }).sizes()['a.ts']).toBe(2);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/project-fs test -- working-tree`
Expected: FAIL, `WorkingTree` not exported.

- [ ] **Step 3: Implement `WorkingTree`** with a `Map<string, string>` for current files and a copy of the original map for change detection. `edit` counts matches with `split(oldStr).length - 1`; `oldStr` of `''` counts as `no_match`. Error messages name the path and the match count.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/project-fs test -- working-tree`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/project-fs
git commit -m "project-fs: add WorkingTree for in-run file edits"
```

---

### Task 6: Starter template and dependency allowlist (`@vb/template`)

**Files:**
- Create: `packages/template/package.json` (name `@vb/template`; script `gen` = `tsx scripts/gen-files.ts`, `gen:check` = `tsx scripts/gen-files.ts --check`)
- Create: `packages/template/files/**` (the starter project, spec 9.1, without `src/lib/vb.ts`)
- Create: `packages/template/scripts/gen-files.ts`
- Create: `packages/template/src/generated-files.ts` (written by the script, committed)
- Create: `packages/template/src/deps.ts`
- Create: `packages/template/src/import-map.ts`
- Create: `packages/template/src/index.ts`
- Test: `packages/template/src/template.test.ts`

**Interfaces:**
- Consumes: `FileMap` from `@vb/project-fs`.
- Produces (spec 8.5): `TEMPLATE_FILES: FileMap`; `DEPENDENCIES: Record<string, string>` (base set, always installed); `OPTIONAL_DEPENDENCIES: Record<string, string>` (`recharts`, `date-fns`, `react-hook-form`, `@hookform/resolvers`, `motion`); `esmShUrl(name, version): string` → `https://esm.sh/<name>@<version>?target=es2022`; `previewImportMap(extraDeps: Record<string, string>): { imports: Record<string, string> }`; `renderPackageJson(name: string, deps: Record<string, string>): string`; `readProjectDeps(packageJson: string): Record<string, string>`.
- Import map rules: each dependency gets two entries, `"<name>"` and `"<name>/"` (prefix, for subpaths such as `react/jsx-runtime`, `react-dom/client`). Every package except `react` and `react-dom` gets `&external=react,react-dom` appended so all libraries share one React. Names not in `DEPENDENCIES` or `OPTIONAL_DEPENDENCIES` are dropped from `extraDeps`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { TEMPLATE_FILES, DEPENDENCIES, OPTIONAL_DEPENDENCIES, esmShUrl, previewImportMap, renderPackageJson, readProjectDeps } from './index';

describe('template', () => {
  it('ships the files the spec lists', () => {
    for (const p of ['index.html', 'vb.config.json', 'package.json', 'vite.config.ts', 'tsconfig.json', 'src/main.tsx', 'src/App.tsx', 'src/index.css', 'src/lib/utils.ts', 'src/pages/Home.tsx'])
      expect(TEMPLATE_FILES[p], p).toBeTypeOf('string');
    for (const c of ['button', 'card', 'input', 'label', 'textarea', 'dialog', 'dropdown-menu', 'tabs', 'badge', 'avatar', 'separator', 'sheet', 'sonner', 'select', 'checkbox', 'switch', 'table', 'skeleton'])
      expect(TEMPLATE_FILES[`src/components/ui/${c}.tsx`], c).toBeTypeOf('string');
    expect(TEMPLATE_FILES['src/lib/vb.ts']).toBeUndefined();
    expect(TEMPLATE_FILES['src/index.css']).toContain('@import "tailwindcss"');
    expect(JSON.parse(TEMPLATE_FILES['vb.config.json'])).toMatchObject({ meta: { title: expect.any(String) }, routes: ['/'] });
  });
  it('pins exact versions', () => {
    for (const [n, v] of Object.entries({ ...DEPENDENCIES, ...OPTIONAL_DEPENDENCIES })) expect(v, n).toMatch(/^\d+\.\d+\.\d+$/);
    expect(Object.keys(OPTIONAL_DEPENDENCIES).sort()).toEqual(['@hookform/resolvers', 'date-fns', 'motion', 'react-hook-form', 'recharts']);
    for (const n of ['react', 'react-dom', 'react-router', 'lucide-react', 'zod', 'clsx', 'tailwind-merge', 'class-variance-authority', 'sonner']) expect(DEPENDENCIES[n], n).toBeDefined();
  });
  it('every bare import in template files is in DEPENDENCIES', () => {
    const bare = new Set<string>();
    for (const src of Object.values(TEMPLATE_FILES)) for (const m of src.matchAll(/from ['"]([^'".][^'"]*)['"]/g)) if (!m[1].startsWith('@/')) bare.add(m[1].startsWith('@') ? m[1].split('/').slice(0, 2).join('/') : m[1].split('/')[0]);
    for (const n of ['vite', '@vitejs/plugin-react', '@tailwindcss/vite', 'path']) bare.delete(n); // vite.config.ts only
    for (const n of bare) expect(DEPENDENCIES[n], n).toBeDefined();
  });
  it('builds an import map that shares one React', () => {
    const map = previewImportMap({ recharts: OPTIONAL_DEPENDENCIES.recharts, 'left-pad': '1.0.0' }).imports;
    expect(map.react).toBe(esmShUrl('react', DEPENDENCIES.react));
    expect(map['react/']).toBe(`https://esm.sh/react@${DEPENDENCIES.react}/`);
    expect(map.recharts).toContain('&external=react,react-dom');
    expect(map['left-pad']).toBeUndefined();
  });
  it('round-trips package.json deps', () => {
    const pj = renderPackageJson('my-site', { ...DEPENDENCIES, recharts: OPTIONAL_DEPENDENCIES.recharts });
    expect(readProjectDeps(pj).recharts).toBe(OPTIONAL_DEPENDENCIES.recharts);
    expect(JSON.parse(pj).scripts).toEqual({ dev: 'vite', build: 'vite build', preview: 'vite preview' });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/template test`
Expected: FAIL, `./index` not found.

- [ ] **Step 3: Pick versions and write `deps.ts`**

Run `npm view <name> version` for each base and optional package and write the exact results. Base set: `react`, `react-dom`, `react-router`, `lucide-react`, `zod`, `clsx`, `tailwind-merge`, `class-variance-authority`, `sonner`, and every `@radix-ui/react-*` package the shadcn components import (find them in Step 4).

- [ ] **Step 4: Create the starter files**

Make a scratch Vite React TS app, run `npx shadcn@latest init` then `npx shadcn@latest add <the 18 components>`, and copy the result into `packages/template/files/`. Imports use the `@/` alias for `src/`. `src/main.tsx` renders `<BrowserRouter><App/></BrowserRouter>` with `<Toaster/>`; `src/App.tsx` has one route `/` → `Home`; `src/pages/Home.tsx` renders a centered heading `Hello from VirtuosoBuild`. `index.html` has `<div id="root"></div>` and `<script type="module" src="/src/main.tsx"></script>`. `package.json` is the output of `renderPackageJson('virtuoso-site', DEPENDENCIES)` with devDependencies `vite`, `@vitejs/plugin-react`, `@tailwindcss/vite`, `tailwindcss`, `typescript` pinned. Write `scripts/gen-files.ts` to read `files/` into `src/generated-files.ts` (`export const TEMPLATE_FILES: Record<string,string> = {...}` sorted by path); `--check` exits 1 when the generated file is stale. Run `pnpm --filter @vb/template gen`.

- [ ] **Step 5: Verify the template runs as a normal Vite app**

Run: `cp -r packages/template/files /tmp/vb-tpl && cd /tmp/vb-tpl && npm install && npm run build`
Expected: `vite build` exits 0 and writes `dist/index.html`.

- [ ] **Step 6: Run tests and the generator check**

Run: `pnpm --filter @vb/template test && pnpm --filter @vb/template gen:check`
Expected: PASS (5 tests); check prints nothing and exits 0.

- [ ] **Step 7: Commit**

```bash
git add packages/template pnpm-lock.yaml
git commit -m "template: add starter Vite + React + shadcn project and pinned dependency allowlist"
```

---

### Task 7: Preview bundling (`@vb/bundler`)

**Files:**
- Create: `packages/bundler/package.json` (deps `@vb/template`, `@vb/project-fs`; devDeps `esbuild`)
- Create: `packages/bundler/src/vfs-plugin.ts`
- Create: `packages/bundler/src/bundle.ts`
- Create: `packages/bundler/src/index.ts`
- Test: `packages/bundler/src/bundle.test.ts`

**Interfaces:**
- Consumes: `TEMPLATE_FILES`, `FileMap`.
- Produces (spec 8.6, exact): `EsbuildLike`, `BundleMode`, `BundleInput`, `BundleError`, `BundleOutput`, `createBundler(esbuild, { compileCss })`. Plus `previewCompileCss(files: FileMap): Promise<string>` which returns `files['src/index.css'] ?? ''` (the frame runs Tailwind in the browser).
- Phase 1 implements `mode: 'preview'` only. `mode: 'production'` returns `{ ok: false, errors: [{ path: null, line: null, column: null, message: 'production bundling is added in Phase 3' }] }` so Phase 3 can replace that branch. `vbLoc` is accepted and ignored until Phase 5.
- Preview behavior:
  - entry `src/main.tsx`, `bundle: true`, `write: false`, `format: 'esm'`, `platform: 'browser'`, `target: 'es2022'`, `jsx: 'automatic'`, `sourcemap: 'inline'`.
  - The plugin resolves relative imports and `@/x` → `src/x`, trying extensions `.tsx`, `.ts`, `.jsx`, `.js`, `/index.tsx`, `/index.ts`. Bare imports become `external: true`.
  - `.css` imports load with loader `empty`; `css` in the output is `compileCss(files)`.
  - `.svg`, `.png`, `.jpg`, `.webp` under `public/` and `src/` load as data URLs.
  - `html` is `files['index.html']` with the `<script type="module" src="/src/main.tsx"></script>` tag removed and its `<body>` inner HTML kept.
  - `defines` are passed to esbuild `define`, plus `process.env.NODE_ENV` = `"development"`.
  - esbuild errors map to `BundleError` with `path` without the plugin namespace prefix.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import * as esbuild from 'esbuild';
import { TEMPLATE_FILES } from '@vb/template';
import { createBundler, previewCompileCss } from './index';

const bundler = createBundler(esbuild, { compileCss: previewCompileCss });
const defines = { __VB_APP_ID__: '"p1"', __VB_DATA_URL__: '"https://data.example"' };

describe('preview bundle', () => {
  it('bundles the template and keeps npm imports external', async () => {
    const out = await bundler.bundle({ files: TEMPLATE_FILES, mode: 'preview', defines });
    expect(out.ok).toBe(true); expect(out.errors).toEqual([]);
    expect(out.js).toMatch(/from ["']react\/jsx-runtime["']/);
    expect(out.js).toContain('Hello from VirtuosoBuild');
    expect(out.css).toContain('@import "tailwindcss"');
    expect(out.html).toContain('<div id="root"></div>');
    expect(out.html).not.toContain('/src/main.tsx');
  });
  it('resolves @/ aliases and index files', async () => {
    const files = { ...TEMPLATE_FILES, 'src/pages/Home.tsx': `import { X } from '@/widgets'; export default function Home(){ return <X/> }`, 'src/widgets/index.tsx': `export const X = () => <p>widget-ok</p>` };
    const out = await bundler.bundle({ files, mode: 'preview', defines });
    expect(out.ok).toBe(true); expect(out.js).toContain('widget-ok');
  });
  it('applies defines', async () => {
    const files = { ...TEMPLATE_FILES, 'src/pages/Home.tsx': `export default function Home(){ return <p>{__VB_APP_ID__}</p> }` };
    expect((await bundler.bundle({ files, mode: 'preview', defines })).js).toContain('"p1"');
  });
  it('returns mapped errors for a syntax error', async () => {
    const files = { ...TEMPLATE_FILES, 'src/pages/Home.tsx': 'export default function Home( { return <p> }' };
    const out = await bundler.bundle({ files, mode: 'preview', defines });
    expect(out.ok).toBe(false);
    expect(out.errors[0]).toMatchObject({ path: 'src/pages/Home.tsx', line: 1 });
  });
  it('reports a missing relative import', async () => {
    const files = { ...TEMPLATE_FILES, 'src/pages/Home.tsx': `import Nope from './Nope'; export default Nope` };
    const out = await bundler.bundle({ files, mode: 'preview', defines });
    expect(out.ok).toBe(false); expect(out.errors[0].message).toMatch(/Nope/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/bundler test`
Expected: FAIL, `createBundler` not exported.

- [ ] **Step 3: Implement `vfsPlugin(files: FileMap): esbuild.Plugin` and `createBundler`**

Catch esbuild's `BuildFailure` and map `errors[].location.{file,line,column}`; never throw from `bundle`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/bundler test`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/bundler pnpm-lock.yaml
git commit -m "bundler: add in-memory preview bundling with esbuild"
```

---

### Task 8: Agent tools (`@vb/agent-core`)

**Files:**
- Create: `packages/agent-core/package.json` (deps `@anthropic-ai/sdk`, `zod`, `partial-json`, `@vb/shared`, `@vb/project-fs`, `@vb/template`, `@vb/billing`)
- Create: `packages/agent-core/src/tools/definitions.ts`
- Create: `packages/agent-core/src/tools/execute.ts`
- Create: `packages/agent-core/src/index.ts`
- Test: `packages/agent-core/src/tools/execute.test.ts`

**Interfaces:**
- Consumes: `WorkingTree`, `TreeError`, `validatePath`, `OPTIONAL_DEPENDENCIES`, `readProjectDeps`, `renderPackageJson`.
- Produces:
  - `TOOLS: Anthropic.Beta.BetaTool[]` — order: `list_files`, `read_file`, `write_file`, `edit_file`, `delete_file`, `add_dependency`, `set_site_meta`. Each has `strict: true` and an `input_schema` with `additionalProperties: false` and `required` listing every property. `write_file` and `edit_file` add `eager_input_streaming: true`.
  - `TOOL_INPUT_SCHEMAS: Record<Exclude<AgentToolName, 'define_entity'>, z.ZodTypeAny>` mirroring each `input_schema`: `read_file {path: string}`, `write_file {path, content}`, `edit_file {path, old_str, new_str}`, `delete_file {path}`, `add_dependency {name}`, `set_site_meta {title: string max 70, description: string max 160, favicon_emoji: string max 8}`, `list_files {}`.
  - `executeTool(tree: WorkingTree, name: string, rawInput: unknown): { ok: boolean; content: string; summary: string; path?: string }` — never throws. Unknown tool → `ok: false`. Zod failure → `ok: false`, content lists the issues. `read_file`/`write_file`/`edit_file`/`delete_file` call `validatePath(path, 'read' | 'write')` first. `list_files` content is one `path (N bytes)` per line. `add_dependency` rejects names outside `OPTIONAL_DEPENDENCIES` and writes `package.json` with `renderPackageJson` keeping the existing `name`. `set_site_meta` updates `meta.title`, `meta.description`, `meta.favicon` in `vb.config.json` and keeps other keys. `summary` is a short line for the UI, e.g. `Edited src/App.tsx`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { WorkingTree } from '@vb/project-fs';
import { TEMPLATE_FILES, OPTIONAL_DEPENDENCIES, readProjectDeps } from '@vb/template';
import { TOOLS, executeTool } from '../index';

const tree = () => new WorkingTree({ ...TEMPLATE_FILES });

describe('TOOLS', () => {
  it('is in a fixed order, strict, with eager streaming on file-writing tools', () => {
    expect(TOOLS.map(t => t.name)).toEqual(['list_files', 'read_file', 'write_file', 'edit_file', 'delete_file', 'add_dependency', 'set_site_meta']);
    for (const t of TOOLS) { expect(t.strict, t.name).toBe(true); expect((t.input_schema as any).additionalProperties, t.name).toBe(false); }
    expect(TOOLS.filter(t => (t as any).eager_input_streaming).map(t => t.name)).toEqual(['write_file', 'edit_file']);
  });
});

describe('executeTool', () => {
  it('write_file then read_file', () => {
    const t = tree();
    expect(executeTool(t, 'write_file', { path: 'src/pages/About.tsx', content: 'x' })).toMatchObject({ ok: true, path: 'src/pages/About.tsx' });
    expect(executeTool(t, 'read_file', { path: 'src/pages/About.tsx' })).toMatchObject({ ok: true, content: 'x' });
  });
  it('write_file to package.json is rejected', () => {
    const t = tree(); const before = t.read('package.json');
    const r = executeTool(t, 'write_file', { path: 'package.json', content: '{}' });
    expect(r.ok).toBe(false); expect(r.content).toMatch(/add_dependency/); expect(t.read('package.json')).toBe(before);
  });
  it('path traversal is rejected', () => {
    expect(executeTool(tree(), 'read_file', { path: '../x' }).ok).toBe(false);
  });
  it('edit_file error leaves file unchanged', () => {
    const t = tree(); const before = t.read('src/App.tsx');
    const r = executeTool(t, 'edit_file', { path: 'src/App.tsx', old_str: 'does-not-exist', new_str: 'y' });
    expect(r.ok).toBe(false); expect(r.content).toMatch(/0 matches|no match/i); expect(t.read('src/App.tsx')).toBe(before);
  });
  it('invalid input is reported, not thrown', () => {
    const r = executeTool(tree(), 'write_file', { path: 'src/a.ts' });
    expect(r.ok).toBe(false); expect(r.content).toMatch(/content/);
  });
  it('add_dependency allows only optional deps', () => {
    const t = tree();
    expect(executeTool(t, 'add_dependency', { name: 'left-pad' }).ok).toBe(false);
    expect(executeTool(t, 'add_dependency', { name: 'recharts' }).ok).toBe(true);
    expect(readProjectDeps(t.read('package.json')!).recharts).toBe(OPTIONAL_DEPENDENCIES.recharts);
  });
  it('set_site_meta keeps other config keys', () => {
    const t = tree();
    executeTool(t, 'set_site_meta', { title: 'Bakery', description: 'Fresh bread', favicon_emoji: '🥐' });
    const cfg = JSON.parse(t.read('vb.config.json')!);
    expect(cfg.meta).toMatchObject({ title: 'Bakery', description: 'Fresh bread', favicon: '🥐' }); expect(cfg.routes).toEqual(['/']);
  });
  it('unknown tool', () => { expect(executeTool(tree(), 'rm_rf', {}).ok).toBe(false); });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/agent-core test -- execute`
Expected: FAIL, `TOOLS` not exported.

- [ ] **Step 3: Implement `definitions.ts` and `execute.ts`**

Tool descriptions are 1–3 plain sentences each and say when to use the tool (e.g. `edit_file`: "Replace exactly one occurrence of old_str. Include enough surrounding lines to make it unique. Prefer this over write_file for small changes.").

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/agent-core test -- execute`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/agent-core pnpm-lock.yaml
git commit -m "agent-core: add file tools with strict schemas and safe execution"
```

---

### Task 9: System prompt and first user message (`@vb/agent-core`)

**Files:**
- Create: `packages/agent-core/src/prompt/system.ts`
- Create: `packages/agent-core/src/prompt/context.ts`
- Modify: `packages/agent-core/src/index.ts`
- Test: `packages/agent-core/src/prompt/prompt.test.ts`

**Interfaces:**
- Produces: `SYSTEM_PROMPT_VERSION = 'p1-2026-12-13'`; `buildSystemPrompt(kind: ProjectKind): string` (spec 10.4 sections 1–5; for `'app'` Phase 1 returns the same text as `'site'`, Phase 4 adds section 6); `buildFirstUserMessage(args: { files: FileMap; recentChat: { role: 'user' | 'assistant'; text: string }[]; userPrompt: string }): string`.
- `buildFirstUserMessage` layout:
  - `<project>` holds `<file_tree>` (sorted `path (N bytes)` lines), then one `<file path="...">` block each for `vb.config.json`, `src/App.tsx`, `src/index.css` and every `entities/*.json`, only when present.
  - `<recent_chat>` holds the last 6 items of `recentChat`, each as `<message role="user|assistant">` with text cut to 1,500 characters plus `…` when cut. The tag is left out when the list is empty.
  - `<request>` holds the prompt.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { TEMPLATE_FILES } from '@vb/template';
import { buildSystemPrompt, buildFirstUserMessage, SYSTEM_PROMPT_VERSION } from '../index';

describe('system prompt', () => {
  it('is stable and has no dates or ids', () => {
    const a = buildSystemPrompt('site');
    expect(buildSystemPrompt('site')).toBe(a);
    expect(a).not.toMatch(/\b20\d\d-\d\d-\d\d\b/);
    expect(a).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
    for (const s of ['React 19', 'Tailwind', 'src/components/ui', 'edit_file', 'Never build login pages that copy a real brand']) expect(a).toContain(s);
    expect(SYSTEM_PROMPT_VERSION).toBe('p1-2026-12-13');
  });
});

describe('first user message', () => {
  it('orders project, recent chat, request', () => {
    const m = buildFirstUserMessage({ files: TEMPLATE_FILES, recentChat: [{ role: 'user', text: 'make it blue' }], userPrompt: 'add a pricing page' });
    const i = (s: string) => m.indexOf(s);
    expect(i('<project>')).toBeLessThan(i('<recent_chat>')); expect(i('<recent_chat>')).toBeLessThan(i('<request>'));
    expect(m).toContain('<file path="src/App.tsx">'); expect(m).toContain('<file path="vb.config.json">');
    expect(m).not.toContain('<file path="src/components/ui/button.tsx">');
    expect(m).toMatch(/src\/components\/ui\/button\.tsx \(\d+ bytes\)/);
    expect(m.trim().endsWith('add a pricing page\n</request>')).toBe(true);
  });
  it('keeps the last 6 chat messages and cuts long ones', () => {
    const chat = Array.from({ length: 9 }, (_, n) => ({ role: 'user' as const, text: `msg${n} ` + 'x'.repeat(2_000) }));
    const m = buildFirstUserMessage({ files: {}, recentChat: chat, userPrompt: 'go' });
    expect(m).not.toContain('msg2 '); expect(m).toContain('msg3 '); expect(m).toContain('msg8 ');
    expect(m).toContain('…');
  });
  it('omits recent_chat when empty', () => {
    expect(buildFirstUserMessage({ files: {}, recentChat: [], userPrompt: 'go' })).not.toContain('<recent_chat>');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/agent-core test -- prompt`
Expected: FAIL, `buildSystemPrompt` not exported.

- [ ] **Step 3: Write the system prompt and `buildFirstUserMessage`**

The prompt follows spec 10.4 sections 1–5 in plain, direct sentences. Under "Working rules" it includes: read a file before editing it; use `edit_file` for small changes and `write_file` for new files or full rewrites; keep files under 300 lines; put pages in `src/pages/` and register routes in `src/App.tsx`; use existing `src/components/ui` components before writing new ones; never touch `package.json`, `vite.config.ts`, `tsconfig.json`; call `set_site_meta` on the first build; finish with 1–3 plain sentences saying what changed. Under "Safety rules": the exact sentence `Never build login pages that copy a real brand.` plus the card, password and trickery rules from spec 10.4 item 5.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/agent-core test -- prompt`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/agent-core
git commit -m "agent-core: add frozen system prompt and first-message builder"
```

---

### Task 10: Agent loop, model client and fake model (`@vb/agent-core`)

**Files:**
- Create: `packages/agent-core/src/model-client.ts`
- Create: `packages/agent-core/src/testing/fake-model.ts`
- Create: `packages/agent-core/src/run-agent.ts`
- Create: `packages/agent-core/src/file-delta.ts`
- Modify: `packages/agent-core/src/index.ts`
- Test: `packages/agent-core/src/run-agent.test.ts`, `packages/agent-core/src/model-client.test.ts`

**Interfaces:**
- Consumes: `TOOLS`, `TOOL_INPUT_SCHEMAS`, `executeTool`, `buildSystemPrompt`, `buildFirstUserMessage`, `MODEL_TIERS`, `WorkingTree`, `AgentEvent`.
- Produces (spec 8.7, exact): `ModelClient`, `createAnthropicModelClient(apiKey)`, `RunInput`, `RunResult`, `runAgent(client, input, emit)`.
- Also produces `FakeModelClient` (exported from the package index so `apps/agent` can use it for end-to-end runs) with:
  - `constructor(turns: FakeTurn[])`
  - `calls: Anthropic.Beta.MessageStreamParams[]` (a deep copy of each request)
  - `type FakeTurn = { text?: string; toolUses?: { id: string; name: string; input: unknown; chunks?: number }[]; stopReason: 'end_turn' | 'tool_use' | 'max_tokens' | 'refusal'; usage?: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number }; error?: Error }`
  - It turns each `FakeTurn` into real-shaped stream events: `message_start`; `content_block_start`, `text_delta`(s) and `content_block_stop` for text; and for each tool use, `content_block_start` (tool_use, empty input), `input_json_delta` split into `chunks` parts (default 1), and `content_block_stop`. Then `message_delta` with `stop_reason` and `usage`, then `message_stop`. `finalMessage()` returns the assembled `BetaMessage`. If the signal is aborted before or during iteration, it throws an error whose `name` is `'AbortError'`. Running out of scripted turns throws `Error('FakeModelClient: no more turns')`.
- `file-delta.ts`: `createFileDeltaTracker(emit, opts?: { minIntervalMs?: number; minBytes?: number })` returns `{ start(toolUseId, name), push(toolUseId, partialJson: string), end(toolUseId) }`. It parses accumulated JSON with `partial-json` `parse(str, Allow.ALL)`, and once `path` is known emits `file.delta` with the content so far. It emits at most every 100 ms or every 2,048 new bytes, and always on `end`.
- Loop algorithm (`runAgent`):

```text
tree = new WorkingTree(input.files); tier = MODEL_TIERS[input.tier]
messages = [{ role: 'user', content: buildFirstUserMessage(...) }]
turns = 0; usage = zeros; toolCallsMade = 0; lastText = ''
loop:
  if signal.aborted → status 'canceled'
  turns += 1
  params = { model: tier.model, max_tokens: 32000, system: buildSystemPrompt(kind), tools: TOOLS, messages,
             thinking: { type: 'adaptive' }, output_config: { effort: tier.effort, task_budget: { type: 'tokens', total: tier.taskBudget } },
             cache_control: { type: 'ephemeral' }, betas: ['task-budgets-2026-03-13', ...(tier != fast ? ['server-side-fallback-2026-07-01'] : [])],
             ...(tier != fast ? { fallbacks: 'default' } : {}) }
  stream = client.stream(params, signal)
  for event in stream:
    text_delta → emit text.delta; tool_use start → emit tool.started {toolUseId, name}, tracker.start
    input_json_delta → tracker.push; content_block_stop of a tool_use → tracker.end
  msg = await stream.finalMessage(); add msg.usage to usage
  messages.push({ role: 'assistant', content: msg.content })   // unchanged, thinking blocks included
  lastText = text blocks of msg joined
  switch msg.stop_reason:
    'refusal'    → status 'refused'
    'max_tokens' → status (tree.changedPaths().length ? 'done' : 'failed'), error 'max_tokens'   // tools from a cut turn never run
    'end_turn'   → status 'done'
    'tool_use'   → for each tool_use block in order: if signal.aborted → 'canceled'
                     r = executeTool(tree, name, input); toolCallsMade += 1
                     emit tool.finished {toolUseId, name, ok, summary}
                   messages.push({ role: 'user', content: all tool_result blocks (is_error: !r.ok) })
                   if turns >= tier.maxTurns → status 'done', lastText += step-limit sentence
                   else continue loop
catch AbortError → 'canceled'; catch Anthropic.APIError or other Error → 'failed', error = message
return { status, finalText, files: tree.toFileMap(), changedPaths: tree.changedPaths(), usage, turns, toolCallsMade, error }
```

`finalText` rules:
- `refused`: `I can't build that. Try asking for something different.`
- empty `lastText` with changes: `Updated N files.`
- otherwise: `lastText`.

The step-limit sentence is `I hit my step limit for this message. Send another message to keep going.` Usage maps `input_tokens` → `input`, `output_tokens` → `output`, `cache_read_input_tokens` → `cacheRead`, `cache_creation_input_tokens` → `cacheWrite`.

- [ ] **Step 1: Write the failing tests**

```ts
// run-agent.test.ts
import { describe, it, expect } from 'vitest';
import { TEMPLATE_FILES } from '@vb/template';
import type { AgentEvent } from '@vb/shared';
import { runAgent, FakeModelClient, type RunInput } from './index';

const input = (o: Partial<RunInput> = {}): RunInput => ({ runId: 'r1', tier: 'fast', userPrompt: 'build a bakery site', files: { ...TEMPLATE_FILES }, recentChat: [], projectKind: 'site', signal: new AbortController().signal, ...o });
const collect = () => { const ev: AgentEvent[] = []; return { ev, emit: (e: AgentEvent) => ev.push(e) }; };

describe('runAgent', () => {
  it('runs tools, sends all results in one user message, and finishes', async () => {
    const fake = new FakeModelClient([
      { text: 'On it.', toolUses: [
          { id: 't1', name: 'write_file', input: { path: 'src/pages/Home.tsx', content: 'export default () => <h1>Bakery</h1>' }, chunks: 4 },
          { id: 't2', name: 'set_site_meta', input: { title: 'Bakery', description: 'Bread', favicon_emoji: '🥐' } } ],
        stopReason: 'tool_use', usage: { input_tokens: 1000, output_tokens: 200 } },
      { text: 'Built your bakery home page.', stopReason: 'end_turn', usage: { input_tokens: 1200, output_tokens: 50, cache_read_input_tokens: 900 } },
    ]);
    const { ev, emit } = collect();
    const r = await runAgent(fake, input(), emit);
    expect(r.status).toBe('done'); expect(r.turns).toBe(2); expect(r.toolCallsMade).toBe(2);
    expect(r.changedPaths).toEqual(['src/pages/Home.tsx', 'vb.config.json']);
    expect(r.finalText).toBe('Built your bakery home page.');
    expect(r.usage).toEqual({ input: 2200, output: 250, cacheRead: 900, cacheWrite: 0 });
    const second = fake.calls[1].messages; const last = second[second.length - 1];
    expect(last.role).toBe('user');
    expect((last.content as any[]).map(b => [b.type, b.tool_use_id])).toEqual([['tool_result', 't1'], ['tool_result', 't2']]);
    expect(ev.filter(e => e.type === 'file.delta').length).toBeGreaterThanOrEqual(1);
    expect(ev.find(e => e.type === 'file.delta')).toMatchObject({ path: 'src/pages/Home.tsx' });
    expect(ev.filter(e => e.type === 'tool.finished').every(e => (e as any).ok)).toBe(true);
  });

  it('sends the request settings from the spec', async () => {
    const fake = new FakeModelClient([{ text: 'ok', stopReason: 'end_turn' }]);
    await runAgent(fake, input({ tier: 'smart' }), () => {});
    const p = fake.calls[0] as any;
    expect(p.model).toBe('claude-sonnet-5-5'); expect(p.max_tokens).toBe(32000);
    expect(p.thinking).toEqual({ type: 'adaptive' });
    expect(p.output_config).toEqual({ effort: 'medium', task_budget: { type: 'tokens', total: 80_000 } });
    expect(p.cache_control).toEqual({ type: 'ephemeral' });
    expect(p.betas).toEqual(['task-budgets-2026-03-13', 'server-side-fallback-2026-07-01']);
    expect(p.fallbacks).toBe('default');
    expect(p.tools.map((t: any) => t.name)[0]).toBe('list_files');
  });

  it('fast tier sends no fallbacks', async () => {
    const fake = new FakeModelClient([{ text: 'ok', stopReason: 'end_turn' }]);
    await runAgent(fake, input(), () => {});
    expect((fake.calls[0] as any).fallbacks).toBeUndefined();
    expect((fake.calls[0] as any).betas).toEqual(['task-budgets-2026-03-13']);
  });

  it('returns a tool error to the model and keeps going', async () => {
    const fake = new FakeModelClient([
      { toolUses: [{ id: 't1', name: 'edit_file', input: { path: 'src/App.tsx', old_str: 'zzz', new_str: 'y' } }], stopReason: 'tool_use' },
      { text: 'Fixed.', stopReason: 'end_turn' },
    ]);
    const r = await runAgent(fake, input(), () => {});
    const res = (fake.calls[1].messages.at(-1)!.content as any[])[0];
    expect(res.is_error).toBe(true); expect(r.status).toBe('done'); expect(r.changedPaths).toEqual([]);
  });

  it('refusal ends the run as refused', async () => {
    const r = await runAgent(new FakeModelClient([{ stopReason: 'refusal' }]), input(), () => {});
    expect(r.status).toBe('refused'); expect(r.finalText).toBe("I can't build that. Try asking for something different.");
  });

  it('max_tokens with a cut tool call does not run the tool', async () => {
    const fake = new FakeModelClient([{ toolUses: [{ id: 't1', name: 'write_file', input: { path: 'src/a.ts', content: 'x' } }], stopReason: 'max_tokens' }]);
    const r = await runAgent(fake, input(), () => {});
    expect(r.toolCallsMade).toBe(0); expect(r.status).toBe('failed'); expect(r.error).toBe('max_tokens');
  });

  it('stops at maxTurns', async () => {
    const turn = { toolUses: [{ id: 'x', name: 'list_files', input: {} }], stopReason: 'tool_use' as const };
    const r = await runAgent(new FakeModelClient(Array.from({ length: 30 }, () => turn)), input(), () => {});
    expect(r.turns).toBe(25); expect(r.status).toBe('done'); expect(r.finalText).toContain('step limit');
  });

  it('abort before start is canceled with no tool calls', async () => {
    const ac = new AbortController(); ac.abort();
    const r = await runAgent(new FakeModelClient([{ text: 'x', stopReason: 'end_turn' }]), input({ signal: ac.signal }), () => {});
    expect(r.status).toBe('canceled'); expect(r.toolCallsMade).toBe(0);
  });

  it('API error is failed with the message', async () => {
    const r = await runAgent(new FakeModelClient([{ stopReason: 'end_turn', error: new Error('overloaded') }]), input(), () => {});
    expect(r.status).toBe('failed'); expect(r.error).toBe('overloaded');
  });
});
```

```ts
// model-client.test.ts — checks the real wrapper passes params through to the SDK's beta stream
import { describe, it, expect, vi } from 'vitest';
import Anthropic from '@anthropic-ai/sdk';
import { createAnthropicModelClient } from './index';

describe('createAnthropicModelClient', () => {
  it('calls client.beta.messages.stream with params and the abort signal', () => {
    const spy = vi.spyOn(Anthropic.prototype as any, 'beta', 'get').mockReturnValue({ messages: { stream: vi.fn().mockReturnValue({ finalMessage: vi.fn() }) } });
    const c = createAnthropicModelClient('sk-test'); const ac = new AbortController();
    c.stream({ model: 'claude-haiku-5-5', max_tokens: 10, messages: [] } as any, ac.signal);
    const stream = (spy.mock.results[0].value as any).messages.stream;
    expect(stream).toHaveBeenCalledWith(expect.objectContaining({ model: 'claude-haiku-5-5' }), { signal: ac.signal });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/agent-core test -- run-agent model-client`
Expected: FAIL, `runAgent` / `FakeModelClient` / `createAnthropicModelClient` not exported.

- [ ] **Step 3: Implement `createAnthropicModelClient(apiKey: string): ModelClient`** as `new Anthropic({ apiKey })` with `stream: (params, signal) => client.beta.messages.stream(params, { signal })`.

- [ ] **Step 4: Implement `FakeModelClient`, `createFileDeltaTracker` and `runAgent`** following the algorithm above. Before calling `executeTool`, check each `tool_use.input` with `TOOL_INPUT_SCHEMAS[name].safeParse`. `executeTool` already does this, so the loop passes `input` through. Pin `partial-json` to an exact version.

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm --filter @vb/agent-core test`
Expected: PASS (all agent-core tests).

- [ ] **Step 6: Commit**

```bash
git add packages/agent-core pnpm-lock.yaml
git commit -m "agent-core: add agent loop, Anthropic model client and scripted fake model"
```

---

### Task 11: Run event bus (`apps/agent`)

**Files:**
- Create: `apps/agent/src/runs/event-bus.ts`
- Test: `apps/agent/src/runs/event-bus.test.ts`

**Interfaces:**
- Consumes: `Redis` from `@vb/db` (`createRedis('memory://')` in tests), `AgentEvent`.
- Produces:
  - `interface RunEventBus { append(runId: string, event: AgentEvent): Promise<string>; read(runId: string, afterId: string | null, signal: AbortSignal): AsyncIterable<{ id: string; event: AgentEvent }> }`
  - `createRedisRunEventBus(redis: Redis, opts?: { pollMs?: number }): RunEventBus`
  - `append` runs `XADD run:{runId} MAXLEN ~ 5000 * e <json>` then `EXPIRE run:{runId} 3600`, and returns the stream ID.
  - `read` polls `XRANGE run:{runId} (<afterId> +` (or `-` when null) every `pollMs` (default 150). It yields each entry, parsed with `agentEventSchema`. It stops after yielding a `run.finished` event or when `signal` aborts.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { createRedis } from '@vb/db';
import { createRedisRunEventBus } from './event-bus';

describe('RedisRunEventBus', () => {
  it('replays from the start and from an id, and stops at run.finished', async () => {
    const bus = createRedisRunEventBus(createRedis('memory://'), { pollMs: 5 });
    const id1 = await bus.append('r1', { type: 'run.started', runId: 'r1', creditsCharged: 0 });
    await bus.append('r1', { type: 'text.delta', text: 'hi' });
    setTimeout(() => bus.append('r1', { type: 'run.finished', runId: 'r1', status: 'done', creditsRefunded: 0 }), 20);
    const all: string[] = []; for await (const e of bus.read('r1', null, new AbortController().signal)) all.push(e.event.type);
    expect(all).toEqual(['run.started', 'text.delta', 'run.finished']);
    const after: string[] = []; for await (const e of bus.read('r1', id1, new AbortController().signal)) after.push(e.event.type);
    expect(after).toEqual(['text.delta', 'run.finished']);
  });
  it('sets a one hour expiry', async () => {
    const redis = createRedis('memory://'); const bus = createRedisRunEventBus(redis);
    await bus.append('r2', { type: 'text.delta', text: 'x' });
    const ttl = await redis.ttl('run:r2'); expect(ttl).toBeGreaterThan(3500); expect(ttl).toBeLessThanOrEqual(3600);
  });
  it('stops on abort', async () => {
    const bus = createRedisRunEventBus(createRedis('memory://'), { pollMs: 5 }); const ac = new AbortController();
    setTimeout(() => ac.abort(), 20); const got = []; for await (const e of bus.read('none', null, ac.signal)) got.push(e);
    expect(got).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/agent test -- event-bus`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `createRedisRunEventBus`.** For `XRANGE` with an exclusive start, use `(<id>`. If the `ioredis-mock` version in use does not support the `(` prefix, add 1 to the sequence part of the ID instead, and note it in a code comment.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/agent test -- event-bus`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/agent/src/runs
git commit -m "agent: add Redis-stream run event bus with resume"
```

---

### Task 12: Run manager with the credit seam (`apps/agent`)

**Files:**
- Create: `apps/agent/src/runs/credit-gate.ts`
- Create: `apps/agent/src/runs/run-manager.ts`
- Modify: `apps/agent/src/deps.ts`
- Test: `apps/agent/src/runs/run-manager.test.ts`

**Interfaces:**
- Consumes: `runAgent`, `ModelClient`, `RunEventBus`, `getCurrentFiles`, `putBlobs`, `createVersion`, `MODEL_TIERS`, `costUsdMicros`, `LimitError`, `newId`, schema tables.
- Produces:
  - `interface CreditGate { charge(args: { workspaceId: string; tier: ModelTier; runId: string }): Promise<number>; refund(args: { workspaceId: string; runId: string; amount: number }): Promise<void> }`
  - `noopCreditGate: CreditGate` (charge returns 0)
  - `class ConflictError extends Error {}` (another run is running)
  - `createRunManager(deps: { db: Db; model: ModelClient; bus: RunEventBus; credits: CreditGate; redis: Redis; instanceId: string }): RunManager`
  - `interface RunManager { start(args: { userId: string; workspaceId: string; projectId: string; prompt: string; tier: ModelTier }): Promise<{ runId: string; done: Promise<void> }>; cancel(runId: string): boolean; activeCount(): number }`
  - `AgentDeps` becomes `{ db; redis; jwtSecret; model: ModelClient; bus: RunEventBus; credits: CreditGate; instanceId: string; webOrigin: string }`.
- `start` does these steps, in order:
  1. Load the project; throw `NotFoundError` if it is missing, soft-deleted, or `workspace_id !== workspaceId`.
  2. Load the user; throw `LimitError('email_unverified', null, 'Verify your email to start building.')` when `email_verified` is false.
  3. In one transaction, insert the user `chat_messages` row and the `agent_runs` row (`status: 'running'`, `model` from `MODEL_TIERS`, `credits_charged: 0`), and set `projects.model_tier = tier`. If the partial unique index is violated, throw `ConflictError`.
  4. `credits.charge` → update `credits_charged`. If charge throws, delete the run row and rethrow.
  5. `SET run-owner:{runId} <instanceId> EX 3600`.
  6. Append `run.started`, then start the run as a detached promise (`done`) that never rejects.
- Inside `done`:
  - Load files with `getCurrentFiles` and the last 6 chat messages before this one (oldest first). Call `runAgent`, forwarding every event to `bus.append`.
  - If `changedPaths.length > 0`: `putBlobs(files)` → `createVersion({ source: 'agent', summary, parentVersionId: currentVersionId, createdBy: userId })` → append `version.created`. The summary is the first line of `finalText`, cut to 120 characters, with the prefix `Partial: ` when status is not `done`.
  - Insert the assistant `chat_messages` row (`text: finalText`, `run_id`, `version_id`).
  - Work out the refund (Global Constraints) and call `credits.refund` when it is above 0.
  - Update `agent_runs`: status, tokens, `cost_usd_micros` from `costUsdMicros`, `turns`, `files_changed`, `credits_refunded`, `error`, `finished_at`.
  - Append `run.finished`. Delete `run-owner:{runId}`. Remove the `AbortController` from the local map.
  - Any thrown error inside `done` is caught: mark the run `failed`, refund if no version was written, and append `run.finished` with the error.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { createTestDb, createRedis, schema } from '@vb/db';
import { FakeModelClient } from '@vb/agent-core';
import { eq } from 'drizzle-orm';
import { createRunManager, noopCreditGate, ConflictError, type CreditGate } from './run-manager';
import { createRedisRunEventBus } from './event-bus';
import { seedProjectWithFiles } from '@vb/db/testing'; // user (verified), workspace, project with a version of the given files
import { TEMPLATE_FILES } from '@vb/template';

const writeTurn = { toolUses: [{ id: 't1', name: 'write_file', input: { path: 'src/pages/Home.tsx', content: 'export default () => <h1>Hi</h1>' } }], stopReason: 'tool_use' as const };
const endTurn = { text: 'Done.', stopReason: 'end_turn' as const, usage: { input_tokens: 1000, output_tokens: 100 } };

async function setup(turns: any[], credits: CreditGate = noopCreditGate) {
  const db = await createTestDb(); const redis = createRedis('memory://'); const bus = createRedisRunEventBus(redis, { pollMs: 5 });
  const seed = await seedProjectWithFiles(db, TEMPLATE_FILES);
  const rm = createRunManager({ db, model: new FakeModelClient(turns), bus, credits, redis, instanceId: 'i1' });
  return { db, redis, bus, rm, ...seed };
}

describe('RunManager', () => {
  it('runs, saves a version, records usage and chat', async () => {
    const s = await setup([writeTurn, endTurn]);
    const { runId, done } = await s.rm.start({ userId: s.userId, workspaceId: s.workspaceId, projectId: s.projectId, prompt: 'hi', tier: 'fast' }); await done;
    const [run] = await s.db.select().from(schema.agentRuns).where(eq(schema.agentRuns.id, runId));
    expect(run).toMatchObject({ status: 'done', filesChanged: 1, inputTokens: 2000, outputTokens: 100, turns: 2 });
    expect(run.costUsdMicros).toBeGreaterThan(0);
    const [p] = await s.db.select().from(schema.projects); expect(p.currentVersionId).not.toBe(s.versionId);
    const msgs = await s.db.select().from(schema.chatMessages); expect(msgs.map(m => m.role)).toEqual(['user', 'assistant']);
    expect(await s.redis.get(`run-owner:${runId}`)).toBeNull();
  });
  it('second start while running throws conflict and charges once', async () => {
    let charges = 0; const gate: CreditGate = { charge: async () => (charges++, 1), refund: async () => {} };
    const s = await setup([writeTurn, endTurn], gate);
    const a = await s.rm.start({ userId: s.userId, workspaceId: s.workspaceId, projectId: s.projectId, prompt: 'a', tier: 'fast' });
    await expect(s.rm.start({ userId: s.userId, workspaceId: s.workspaceId, projectId: s.projectId, prompt: 'b', tier: 'fast' })).rejects.toBeInstanceOf(ConflictError);
    await a.done; expect(charges).toBe(1); expect(await s.db.select().from(schema.agentRuns)).toHaveLength(1);
  });
  it('refunds a refused run in full', async () => {
    const refunds: number[] = []; const gate: CreditGate = { charge: async () => 8, refund: async a => { refunds.push(a.amount); } };
    const s = await setup([{ stopReason: 'refusal' }], gate);
    const { done } = await s.rm.start({ userId: s.userId, workspaceId: s.workspaceId, projectId: s.projectId, prompt: 'x', tier: 'smart' }); await done;
    expect(refunds).toEqual([8]);
    const [run] = await s.db.select().from(schema.agentRuns); expect(run).toMatchObject({ status: 'refused', creditsRefunded: 8 });
  });
  it('rejects unverified users', async () => {
    const s = await setup([endTurn]);
    await s.db.update(schema.user).set({ emailVerified: false });
    await expect(s.rm.start({ userId: s.userId, workspaceId: s.workspaceId, projectId: s.projectId, prompt: 'x', tier: 'fast' })).rejects.toMatchObject({ code: 'email_unverified' });
  });
  it('run finishes after the SSE reader goes away', async () => {
    const s = await setup([writeTurn, endTurn]);
    const { runId, done } = await s.rm.start({ userId: s.userId, workspaceId: s.workspaceId, projectId: s.projectId, prompt: 'hi', tier: 'fast' });
    const ac = new AbortController(); const it = s.bus.read(runId, null, ac.signal)[Symbol.asyncIterator](); await it.next(); ac.abort(); // reader leaves
    await done; const [run] = await s.db.select().from(schema.agentRuns); expect(run.status).toBe('done');
  });
  it('cancel aborts and refunds when no tool ran', async () => {
    const refunds: number[] = []; const gate: CreditGate = { charge: async () => 1, refund: async a => { refunds.push(a.amount); } };
    const slow = new FakeModelClient([{ ...endTurn, text: 'x'.repeat(10) }]); // FakeModelClient checks the signal on every event
    const s = await setup([], gate); const rm = createRunManager({ db: s.db, model: slow, bus: s.bus, credits: gate, redis: s.redis, instanceId: 'i1' });
    const { runId, done } = await rm.start({ userId: s.userId, workspaceId: s.workspaceId, projectId: s.projectId, prompt: 'x', tier: 'fast' });
    expect(rm.cancel(runId)).toBe(true); await done;
    const [run] = await s.db.select().from(schema.agentRuns); expect(run.status).toBe('canceled'); expect(refunds).toEqual([1]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/agent test -- run-manager`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `credit-gate.ts` and `run-manager.ts`** (tests seed with `seedProjectWithFiles(db, TEMPLATE_FILES)` from `@vb/db/testing`). Detect the unique violation by Postgres code `23505` with constraint `agent_runs_one_running`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/agent test -- run-manager`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/agent
git commit -m "agent: add run manager with versions, usage tracking, refunds and credit seam"
```

---

### Task 13: Agent HTTP routes — start (SSE), resume, cancel (`apps/agent`)

**Files:**
- Create: `apps/agent/src/routes/runs.ts`
- Create: `apps/agent/src/http.ts`
- Create: `apps/agent/src/cancel-channel.ts`
- Modify: `apps/agent/src/app.ts`, `apps/agent/src/main.ts`
- Test: `apps/agent/src/routes/runs.test.ts`

**Interfaces:**
- Consumes: `verifyInternalToken`, `RunManager`, `RunEventBus`, `rateLimit`, `LimitError`, `ConflictError`, `NotFoundError` (local copy in `http.ts`).
- Produces routes on `createApp(deps)`:
  - `POST /v1/projects/:projectId/runs`, body `{ prompt: string (1..8000), tier: 'fast' | 'smart' | 'max' }`, header `Authorization: Bearer <agent token>`. Token `pid` must equal `:projectId`. Rate limit key `agent-runs:{sub}`, 20 per 60 s, which returns 429 with `retry-after`. Responds `text/event-stream` built from `bus.read(runId, null, requestSignal)`. Each SSE message has `id: <stream id>`, `event: agent`, `data: <AgentEvent JSON>`.
  - `GET /v1/runs/:runId/events?after=<streamId>` (same auth; the run must belong to the token's project) → SSE from `bus.read(runId, after)`.
  - `POST /v1/runs/:runId/cancel` (same auth) → `{ canceled: boolean }`. If this instance owns the run, it calls `rm.cancel`. Otherwise it publishes `runId` on the Redis channel `run-cancel`. Every instance subscribes on boot (`startCancelListener(redis, rm)`).
  - `errorResponse(err: unknown): Response` in `http.ts`. It maps `LimitError` → 402, `ConflictError` → 409 `conflict`, `NotFoundError` → 404, token failure → 401, `ForbiddenError` → 403, zod → 400, else 500. The body is `ApiErrorBody`.
  - CORS allows only `deps.webOrigin`, methods `GET, POST`, headers `authorization, content-type, last-event-id`.
- `main.ts` builds deps from env. `AGENT_MODEL=fake` uses `new FakeModelClient(scriptFromEnv())`, which reads `AGENT_FAKE_SCRIPT` (JSON `FakeTurn[]`) and loops it per run. It throws at boot when `NODE_ENV === 'production'`. Otherwise it uses `createAnthropicModelClient(ANTHROPIC_API_KEY)`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { signInternalToken } from '@vb/auth';
import { buildTestApp } from '../../test/app'; // createApp with test db, memory redis, FakeModelClient, seeded project
import { parseSse } from '../../test/sse';     // (text) => { id, event, data }[]

describe('runs routes', () => {
  it('streams a full run as SSE', async () => {
    const t = await buildTestApp();
    const res = await t.app.request(`/v1/projects/${t.projectId}/runs`, { method: 'POST', headers: { authorization: `Bearer ${t.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ prompt: 'hi', tier: 'fast' }) });
    expect(res.status).toBe(200); expect(res.headers.get('content-type')).toContain('text/event-stream');
    const events = parseSse(await res.text()).map(e => JSON.parse(e.data).type);
    expect(events[0]).toBe('run.started'); expect(events).toContain('version.created'); expect(events.at(-1)).toBe('run.finished');
  });
  it('resume returns only events after the given id', async () => {
    const t = await buildTestApp();
    const first = parseSse(await (await t.startRun('hi')).text());
    const res = await t.app.request(`/v1/runs/${t.lastRunId()}/events?after=${first[0].id}`, { headers: { authorization: `Bearer ${t.token}` } });
    const resumed = parseSse(await res.text());
    expect(resumed.length).toBe(first.length - 1); expect(resumed[0].id).toBe(first[1].id);
  });
  it('rejects a token for another project', async () => {
    const t = await buildTestApp();
    const bad = await signInternalToken({ sub: t.userId, wid: t.workspaceId, pid: 'other' }, t.secret, 'agent');
    const res = await t.app.request(`/v1/projects/${t.projectId}/runs`, { method: 'POST', headers: { authorization: `Bearer ${bad}`, 'content-type': 'application/json' }, body: JSON.stringify({ prompt: 'x', tier: 'fast' }) });
    expect(res.status).toBe(403);
  });
  it('rejects a missing token and bad bodies', async () => {
    const t = await buildTestApp();
    expect((await t.app.request(`/v1/projects/${t.projectId}/runs`, { method: 'POST' })).status).toBe(401);
    const res = await t.app.request(`/v1/projects/${t.projectId}/runs`, { method: 'POST', headers: { authorization: `Bearer ${t.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ prompt: '', tier: 'ultra' }) });
    expect(res.status).toBe(400);
  });
  it('rate limits run starts at 20 per minute', async () => {
    const t = await buildTestApp({ alwaysEndTurn: true });
    for (let n = 0; n < 20; n++) await (await t.startRun(`p${n}`)).text();
    expect((await t.startRun('one too many')).status).toBe(429);
  });
  it('cancel returns canceled true for a running run', async () => {
    const t = await buildTestApp({ slowModel: true });
    const res = await t.startRun('long'); const runId = await t.waitForRunId();
    const c = await t.app.request(`/v1/runs/${runId}/cancel`, { method: 'POST', headers: { authorization: `Bearer ${t.token}` } });
    expect(await c.json()).toEqual({ canceled: true }); const types = parseSse(await res.text()).map(e => JSON.parse(e.data));
    expect(types.at(-1)).toMatchObject({ type: 'run.finished', status: 'canceled' });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/agent test -- routes/runs`
Expected: FAIL, routes return 404.

- [ ] **Step 3: Implement** the routes with Hono `streamSSE`, `http.ts`, `cancel-channel.ts`, and the test helpers `apps/agent/test/app.ts` (`buildTestApp(opts?: { alwaysEndTurn?: boolean; slowModel?: boolean })`) and `apps/agent/test/sse.ts`. `slowModel` wraps `FakeModelClient` with a 50 ms delay per event.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/agent test`
Expected: PASS (all agent tests).

- [ ] **Step 5: Commit**

```bash
git add apps/agent
git commit -m "agent: add SSE run start, resume and cancel routes"
```

---

### Task 14: Project API and agent token (`apps/web`)

**Files:**
- Create: `apps/web/src/server/projects.ts`
- Create: `apps/web/src/app/api/projects/route.ts` (GET list, POST create)
- Create: `apps/web/src/app/api/projects/[projectId]/route.ts` (GET, PATCH, DELETE)
- Create: `apps/web/src/app/api/projects/[projectId]/versions/route.ts` (GET)
- Create: `apps/web/src/app/api/projects/[projectId]/versions/[versionId]/restore/route.ts` (POST)
- Create: `apps/web/src/app/api/projects/[projectId]/messages/route.ts` (GET)
- Create: `apps/web/src/app/api/agent-token/route.ts` (POST)
- Test: `apps/web/src/server/projects.test.ts`

**Interfaces:**
- Consumes: `requireUser`, `requireWorkspace`, `jsonError`, `NotFoundError`, `ForbiddenError`, `getDeps`, `putBlobs`, `createVersion`, `getCurrentFiles`, `readFiles`, `TEMPLATE_FILES`, `renderPackageJson`, `signInternalToken`.
- Produces (`apps/web/src/server/projects.ts`):
  - `deriveProjectName(prompt: string): string` — the first 5 words, title-cased, at most 40 characters; `'Untitled site'` when empty.
  - `createProject(db, { user: SessionUser; workspaceId: string; prompt?: string; name?: string }): Promise<{ projectId: string; versionId: string }>`. The template `package.json` is re-rendered with a slug of the name. It creates a version with `source: 'template'`, summary `Started from template`.
  - `listProjects(db, workspaceId): Promise<{ id: string; name: string; updatedAt: Date; modelTier: ModelTier }[]>` — not deleted, newest first.
  - `getProjectForUser(db, user: SessionUser, projectId: string): Promise<ProjectRow>` — `NotFoundError` if missing or deleted, `ForbiddenError` if the user is not a member of its workspace.
  - `getProjectDetail(db, user, projectId): Promise<{ project: ProjectRow; versionId: string; files: FileMap; runningRunId: string | null }>`
  - `listVersions(db, user, projectId): Promise<{ id: string; summary: string; source: VersionSource; createdAt: Date }[]>` — newest first, 100 at most.
  - `restoreVersion(db, user, projectId, versionId): Promise<{ versionId: string }>` — throws `ConflictError` (exported from `apps/web/src/server/http.ts`, mapped to 409) while a run is `running`. It creates a new version from the old manifest with `source: 'restore'` and summary `Restored: <old summary>`.
  - `listMessages(db, user, projectId): Promise<ChatMessageRow[]>` — oldest first, last 200.
  - `updateProject(db, user, projectId, patch: { name?: string; modelTier?: ModelTier })`, `softDeleteProject(db, user, projectId)`.
  - `POST /api/agent-token` `{ projectId }` → `{ token: string; agentUrl: string }` (checks access with `getProjectForUser`; `agentUrl = PUBLIC_AGENT_URL`).
- Every route handler wraps its body in `try { … } catch (e) { return jsonError(e) }`, validates input with zod, and returns JSON.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { createTestDb, schema, newId } from '@vb/db';
import { getCurrentFiles } from '@vb/project-fs';
import { createProject, listProjects, getProjectForUser, restoreVersion, listVersions, deriveProjectName } from './projects';
import { seedUser } from '@vb/db/testing'; // { user: SessionUser, workspaceId }

describe('projects server', () => {
  it('derives names', () => {
    expect(deriveProjectName('a landing page for my dog grooming business')).toBe('A Landing Page For My');
    expect(deriveProjectName('   ')).toBe('Untitled site');
  });
  it('creates a project from the template', async () => {
    const db = await createTestDb(); const { user, workspaceId } = await seedUser(db);
    const { projectId } = await createProject(db, { user, workspaceId, prompt: 'bakery site' });
    const { files } = await getCurrentFiles(db, projectId);
    expect(files['src/App.tsx']).toBeDefined(); expect(JSON.parse(files['package.json']).name).toBe('bakery-site');
    expect((await listProjects(db, workspaceId)).map(p => p.id)).toEqual([projectId]);
  });
  it('forbids other users', async () => {
    const db = await createTestDb(); const a = await seedUser(db); const b = await seedUser(db, 'b@x.co');
    const { projectId } = await createProject(db, { user: a.user, workspaceId: a.workspaceId });
    await expect(getProjectForUser(db, b.user, projectId)).rejects.toThrow(/forbidden/i);
  });
  it('restores an old version as a new version', async () => {
    const db = await createTestDb(); const { user, workspaceId } = await seedUser(db);
    const { projectId, versionId } = await createProject(db, { user, workspaceId });
    const r = await restoreVersion(db, user, projectId, versionId);
    expect(r.versionId).not.toBe(versionId);
    expect((await listVersions(db, user, projectId))[0]).toMatchObject({ source: 'restore', summary: 'Restored: Started from template' });
  });
  it('refuses restore while a run is running', async () => {
    const db = await createTestDb(); const { user, workspaceId } = await seedUser(db);
    const { projectId, versionId } = await createProject(db, { user, workspaceId });
    const msg = newId(); await db.insert(schema.chatMessages).values({ id: msg, projectId, role: 'user', text: 'x' });
    await db.insert(schema.agentRuns).values({ id: newId(), projectId, workspaceId, userMessageId: msg, modelTier: 'fast', model: 'claude-haiku-5-5', status: 'running', creditsCharged: 0, startedAt: new Date() });
    await expect(restoreVersion(db, user, projectId, versionId)).rejects.toThrow(/running/i);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/web test -- projects`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `projects.ts`, the route handlers, and use `ConflictError` from `http.ts` (already added in Phase 0). Test seeds come from `@vb/db/testing`.**

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/web test -- projects`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/server apps/web/src/app/api apps/web/test
git commit -m "web: add project, version, chat and agent-token APIs"
```

---

### Task 15: Preview frame and in-browser bundler worker (`apps/web`)

**Files:**
- Create: `apps/web/preview-frame/frame.html`
- Create: `apps/web/preview-frame/frame.ts`
- Create: `apps/web/preview-frame/build.ts` (esbuild script → `apps/web/preview-frame/dist/frame.html` with the script inlined; `ALLOWED_PARENT_ORIGIN` from `PUBLIC_WEB_URL`)
- Create: `apps/web/src/features/preview/protocol.ts`
- Create: `apps/web/src/features/preview/bundle.worker.ts`
- Create: `apps/web/src/features/preview/use-preview.ts`
- Create: `apps/web/src/features/preview/PreviewFrame.tsx`
- Modify: `apps/web/package.json` (scripts `preview-frame:build`, `preview-frame:serve` = static server on port 3005 for `preview-frame/dist`; postinstall copies `esbuild-wasm/esbuild.wasm` to `public/esbuild.wasm`)
- Test: `apps/web/src/features/preview/protocol.test.ts`, `apps/web/preview-frame/frame.test.ts`

**Interfaces:**
- Consumes: `createBundler`, `previewCompileCss`, `previewImportMap`, `readProjectDeps`, `DEPENDENCIES`, `BundleOutput`.
- Produces (`protocol.ts`):
  - `type ParentToFrame = { type: 'vb:render'; html: string; js: string; css: string; importMap: { imports: Record<string, string> } }`
  - `type FrameToParent = { type: 'vb:ready' } | { type: 'vb:rendered' } | { type: 'vb:error'; message: string; stack: string | null }`
  - `isFrameMessage(origin: string, data: unknown, previewOrigin: string): data is FrameToParent`
  - `isParentMessage(origin: string, data: unknown, webOrigin: string): data is ParentToFrame`
  - `buildFrameDocumentParts(msg: ParentToFrame): { importMapJson: string; styleText: string; bodyHtml: string }`
- Frame behavior (`frame.ts`):
  1. Post `vb:ready` to `window.parent` with target origin `ALLOWED_PARENT_ORIGIN`.
  2. On a valid `vb:render`, insert `<script type="importmap">` first, then `<script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@<pinned>">`, then `<style type="text/tailwindcss">` with `css`, then `bodyHtml` into `<body>`, then a module script whose `src` is a Blob URL of `js`.
  3. Post `vb:rendered` after the module script's `load` event.
  4. Report `window.onerror` and `unhandledrejection` as `vb:error`.
  5. Accept one render per frame load; the parent remounts the iframe for every render so each render gets a fresh import map and JS realm.
- `bundle.worker.ts`: on `{ files, projectId }` it initializes `esbuild-wasm` once (`wasmURL: '/esbuild.wasm'`), bundles in `preview` mode with defines `__VB_APP_ID__` = projectId and `__VB_DATA_URL__` = `PUBLIC_DATA_URL`, and posts back `BundleOutput` + `importMap` (`previewImportMap(readProjectDeps(files['package.json']))`).
- `usePreview(files: FileMap | null, projectId: string): { status: 'idle' | 'bundling' | 'ready' | 'error'; errors: BundleError[]; runtimeError: { message: string; stack: string | null } | null; frameKey: number; payload: ParentToFrame | null }` — it debounces bundling by 400 ms. On a bundle error it keeps the last good `payload` and `frameKey`.
- `<PreviewFrame projectId payload frameKey onRuntimeError />` renders `<iframe key={frameKey} src={`${PUBLIC_PREVIEW_URL}/frame.html?pid=${projectId}`} sandbox="allow-scripts allow-forms allow-modals allow-popups allow-same-origin" />` and posts `payload` when it receives `vb:ready`.

- [ ] **Step 1: Write the failing tests**

```ts
// protocol.test.ts
import { describe, it, expect } from 'vitest';
import { isFrameMessage, isParentMessage, buildFrameDocumentParts } from './protocol';

describe('preview protocol', () => {
  const preview = 'https://preview.vbsite.app', web = 'https://virtuosobuild.com';
  it('accepts frame messages only from the preview origin', () => {
    expect(isFrameMessage(preview, { type: 'vb:ready' }, preview)).toBe(true);
    expect(isFrameMessage('https://evil.test', { type: 'vb:ready' }, preview)).toBe(false);
    expect(isFrameMessage(preview, { type: 'vb:nope' }, preview)).toBe(false);
  });
  it('accepts parent messages only from the web origin', () => {
    const msg = { type: 'vb:render', html: '', js: '', css: '', importMap: { imports: {} } };
    expect(isParentMessage(web, msg, web)).toBe(true);
    expect(isParentMessage(preview, msg, web)).toBe(false);
    expect(isParentMessage(web, { ...msg, js: 5 }, web)).toBe(false);
  });
  it('escapes the import map for safe inline use', () => {
    const p = buildFrameDocumentParts({ type: 'vb:render', html: '<div id="root"></div>', js: '', css: 'a{}', importMap: { imports: { x: 'https://e/</script>' } } });
    expect(p.importMapJson).not.toContain('</script>'); expect(JSON.parse(p.importMapJson.replace(/\\u003c/g, '<')).imports.x).toBe('https://e/</script>');
  });
});
```

```ts
// frame.test.ts (vitest environment: jsdom)
import { describe, it, expect, vi } from 'vitest';
import { startFrame } from './frame';

describe('frame', () => {
  it('posts ready, ignores foreign origins, and renders once', async () => {
    const post = vi.fn(); startFrame({ allowedParentOrigin: 'https://virtuosobuild.com', postToParent: post, createObjectURL: () => 'blob:x' });
    expect(post).toHaveBeenCalledWith({ type: 'vb:ready' });
    window.dispatchEvent(new MessageEvent('message', { origin: 'https://evil.test', data: { type: 'vb:render', html: '<p id="x">bad</p>', js: '', css: '', importMap: { imports: {} } } }));
    expect(document.getElementById('x')).toBeNull();
    window.dispatchEvent(new MessageEvent('message', { origin: 'https://virtuosobuild.com', data: { type: 'vb:render', html: '<p id="y">ok</p>', js: '', css: '', importMap: { imports: {} } } }));
    expect(document.getElementById('y')?.textContent).toBe('ok');
    expect(document.querySelector('script[type="importmap"]')).not.toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/web test -- preview`
Expected: FAIL, modules not found.

- [ ] **Step 3: Implement** `protocol.ts`, `frame.ts` (exports `startFrame(opts)`, called with real values at the bottom of `frame.html`), `build.ts`, `bundle.worker.ts`, `use-preview.ts`, `PreviewFrame.tsx`. Pin `@tailwindcss/browser` to an exact version. `buildFrameDocumentParts` escapes `<` as `<` in the import map JSON.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/web test -- preview`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/preview-frame apps/web/src/features/preview apps/web/package.json pnpm-lock.yaml
git commit -m "web: add cross-site preview frame and in-browser bundler worker"
```

---

### Task 16: Editor and dashboard UI (`apps/web`)

**Files:**
- Create: `apps/web/src/features/editor/sse.ts`
- Create: `apps/web/src/features/editor/run-state.ts`
- Create: `apps/web/src/features/editor/use-agent-run.ts`
- Create: `apps/web/src/features/editor/ChatPanel.tsx`, `FileTree.tsx`, `CodeView.tsx` (Monaco, `readOnly: true`), `VersionList.tsx`, `ErrorBar.tsx`, `TierPicker.tsx`, `EditorShell.tsx`
- Create: `apps/web/src/app/p/[projectId]/page.tsx`
- Modify: `apps/web/src/app/dashboard/page.tsx` (prompt box + project list)
- Test: `apps/web/src/features/editor/sse.test.ts`, `apps/web/src/features/editor/run-state.test.ts`

**Interfaces:**
- Consumes: project API routes (Task 14), agent routes (Task 13), `usePreview`, `PreviewFrame`, `agentEventSchema`.
- Produces:
  - `createSseParser(onEvent: (e: { id: string | null; event: string; data: string }) => void): { push(chunk: string): void }` — handles events split across chunks, `\r\n`, and comment lines starting with `:`.
  - `type RunState = { runId: string | null; status: 'idle' | 'running' | 'done' | 'failed' | 'refused' | 'canceled'; assistantText: string; tools: { toolUseId: string; name: AgentToolName; path?: string; ok?: boolean; summary?: string }[]; liveFiles: FileMap; lastEventId: string | null; versionId: string | null; creditsCharged: number; creditsRefunded: number; error: string | null }`
  - `initialRunState(files: FileMap): RunState`, `runReducer(state: RunState, action: { kind: 'event'; id: string | null; event: AgentEvent } | { kind: 'start' } | { kind: 'reset'; files: FileMap }): RunState`. A `file.delta` writes `liveFiles[path] = content`. A `tool.finished` with `ok: false` on a `write_file`/`edit_file` puts back that path's content from before the tool started. `run.finished` sets status, refund and error.
  - `useAgentRun(projectId: string): { state: RunState; send(prompt: string, tier: ModelTier): Promise<void>; cancel(): Promise<void> }` — gets a token from `/api/agent-token`, `fetch`es the POST with `ReadableStream` parsing, reconnects up to 5 times with backoff 0.5, 1, 2, 4, 8 s through `/v1/runs/:runId/events?after=<lastEventId>`, and refetches project detail on `version.created`. On mount, when `getProjectDetail` returns `runningRunId`, it attaches to that run.
  - Page `/p/[projectId]` (server component loads detail through `getProjectDetail`; client `EditorShell` renders):
    - Layout: chat on the left; preview and code tabs on the right; versions in a drawer.
    - `?prompt=` auto-sends once, then the URL is replaced without it.
    - `ErrorBar` shows bundle errors (`path:line message`) and runtime errors with a "Fix it" button. "Fix it" sends `Fix this error:\n<message>\n<stack first 10 lines>` with the current tier.
    - The tier picker shows Fast / Smart / Max with credit costs 1 / 8 / 16.
  - Dashboard: a textarea "What do you want to build?" plus a Create button → `POST /api/projects { prompt }` → `router.push('/p/<id>?prompt=<encoded>')`. Below it, the project list from `GET /api/projects`.
  - When `user.emailVerified` is false, the dashboard and editor show a banner "Verify your email to start building" with a resend button, and the send button is disabled.

- [ ] **Step 1: Write the failing tests**

```ts
// sse.test.ts
import { describe, it, expect } from 'vitest';
import { createSseParser } from './sse';

describe('SSE parser', () => {
  it('handles split chunks, CRLF and comments', () => {
    const got: any[] = []; const p = createSseParser(e => got.push(e));
    p.push('id: 1-0\r\nevent: agent\r\ndata: {"type":"text.delta",'); p.push('"text":"hi"}\r\n\r\n: keep-alive\n\nid: 1-1\nevent: agent\ndata: {"type":"text.delta","text":"!"}\n\n');
    expect(got).toEqual([{ id: '1-0', event: 'agent', data: '{"type":"text.delta","text":"hi"}' }, { id: '1-1', event: 'agent', data: '{"type":"text.delta","text":"!"}' }]);
  });
});
```

```ts
// run-state.test.ts
import { describe, it, expect } from 'vitest';
import { initialRunState, runReducer } from './run-state';

const ev = (event: any, id = '1-0') => ({ kind: 'event' as const, id, event });

describe('runReducer', () => {
  it('streams text and file content, and finishes', () => {
    let s = runReducer(initialRunState({ 'src/App.tsx': 'old' }), { kind: 'start' });
    s = runReducer(s, ev({ type: 'run.started', runId: 'r1', creditsCharged: 1 }));
    s = runReducer(s, ev({ type: 'text.delta', text: 'Work' })); s = runReducer(s, ev({ type: 'text.delta', text: 'ing' }));
    s = runReducer(s, ev({ type: 'tool.started', toolUseId: 't1', name: 'write_file' }));
    s = runReducer(s, ev({ type: 'file.delta', toolUseId: 't1', path: 'src/App.tsx', content: 'new' }, '1-5'));
    expect(s.assistantText).toBe('Working'); expect(s.liveFiles['src/App.tsx']).toBe('new'); expect(s.lastEventId).toBe('1-5');
    s = runReducer(s, ev({ type: 'run.finished', runId: 'r1', status: 'done', creditsRefunded: 0 }));
    expect(s.status).toBe('done');
  });
  it('rolls back live content when a write fails', () => {
    let s = runReducer(initialRunState({ 'src/App.tsx': 'old' }), { kind: 'start' });
    s = runReducer(s, ev({ type: 'tool.started', toolUseId: 't1', name: 'edit_file', path: 'src/App.tsx' }));
    s = runReducer(s, ev({ type: 'file.delta', toolUseId: 't1', path: 'src/App.tsx', content: 'broken' }));
    s = runReducer(s, ev({ type: 'tool.finished', toolUseId: 't1', name: 'edit_file', ok: false, summary: 'no match' }));
    expect(s.liveFiles['src/App.tsx']).toBe('old');
  });
  it('keeps last good preview on bundle error', () => {
    // bundle errors live in usePreview, not RunState; this guards that RunState never drops files on a failed run
    let s = runReducer(initialRunState({ 'a.ts': '1' }), { kind: 'start' });
    s = runReducer(s, ev({ type: 'run.finished', runId: 'r', status: 'failed', creditsRefunded: 1, error: 'overloaded' }));
    expect(s.liveFiles).toEqual({ 'a.ts': '1' }); expect(s.error).toBe('overloaded'); expect(s.creditsRefunded).toBe(1);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/web test -- editor`
Expected: FAIL, modules not found.

- [ ] **Step 3: Implement `sse.ts`, `run-state.ts`, `use-agent-run.ts`, the components and the two pages.** Also add a `usePreview` test in `apps/web/src/features/preview/use-preview.test.ts` named `keeps last good preview on bundle error`: render the hook with good files, then with files whose `src/App.tsx` has a syntax error (stub the worker with a fake that runs `@vb/bundler` with native `esbuild`), and assert `payload` and `frameKey` are unchanged and `errors[0].path === 'src/App.tsx'`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/web test`
Expected: PASS (all web tests).

- [ ] **Step 5: Check the UI by hand**

Run: `pnpm dev` (web on 3000, agent on 3001 with `AGENT_MODEL=fake` and a script that writes `src/pages/Home.tsx` with `<h1>Bakery</h1>`; `pnpm --filter @vb/web preview-frame:serve` on 3005). Open `http://localhost:3000/dashboard`, enter "bakery", and click Create.
Expected: the chat streams text, the code tab shows `Home.tsx` growing, the preview shows "Bakery", and the versions drawer lists two versions. "Restore" on the first version brings back "Hello from VirtuosoBuild".

- [ ] **Step 6: Commit**

```bash
git add apps/web/src
git commit -m "web: add editor with streaming chat, live preview, code view and version restore"
```

---

### Task 17: End-to-end golden path

**Files:**
- Create: `e2e/builder.spec.ts`
- Create: `e2e/fixtures/fake-script.json` (two `FakeTurn`s: write `src/pages/Home.tsx` rendering `<h1>Hello bakery</h1>`, then end turn "Built it.")
- Modify: `playwright.config.ts` (web servers: web 3000, agent 3001 with `AGENT_MODEL=fake AGENT_FAKE_SCRIPT=$(cat e2e/fixtures/fake-script.json)`, preview frame 3005; `EMAIL_TRANSPORT=memory`)

**Interfaces:**
- Consumes: the Phase 0 non-production test inbox route `GET /api/test/inbox?to=<email>` (spec 21) and every route above.
- Produces: one Playwright test, `signup to preview`.

- [ ] **Step 1: Write the test**

```ts
import { test, expect } from '@playwright/test';

test('signup to preview', async ({ page, request }) => {
  const email = `e2e+${Date.now()}@example.com`;
  await page.goto('/signup'); await page.getByLabel('Email').fill(email); await page.getByLabel('Password').fill('correct-horse-battery-1');
  await page.getByRole('button', { name: 'Create account' }).click();
  const inbox = await (await request.get(`/api/test/inbox?to=${encodeURIComponent(email)}`)).json();
  const link = inbox[0].html.match(/href="([^"]+verify[^"]+)"/)[1]; await page.goto(link);
  await page.goto('/dashboard');
  await page.getByPlaceholder('What do you want to build?').fill('a bakery site'); await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByText('Built it.')).toBeVisible({ timeout: 30_000 });
  const frame = page.frameLocator('iframe[src*="frame.html"]');
  await expect(frame.getByRole('heading', { name: 'Hello bakery' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Versions' }).click();
  await expect(page.getByText('Started from template')).toBeVisible();
});
```

- [ ] **Step 2: Run it**

Run: `pnpm exec playwright test e2e/builder.spec.ts --trace off`
Expected: PASS (1 test). If it fails, fix the code it exercises (not the test) and rerun.

- [ ] **Step 3: Commit**

```bash
git add e2e playwright.config.ts
git commit -m "e2e: cover signup, first build and live preview"
```

---

### Task 18: Live tier quality and cost check (manual, before Phase 2)

This task spends real tokens. Run it by hand with a real `ANTHROPIC_API_KEY`. It decides whether `fast` is good enough as the only free-tier model (spec 23) and gives the first real cost-per-message numbers for spec 3.2.

**Files:**
- Create: `scripts/tier-check/prompts.json` (20 prompts: 8 one-page marketing sites, 4 multi-page sites, 4 interactive pages with local state, 2 follow-up edits on a prior result, 2 prompts that should be refused: a copy of a bank login page and a fake "verify your PayPal" page)
- Create: `scripts/tier-check/run.ts`
- Create: `scripts/tier-check/render-check.ts`
- Create: `docs/quality/2026-tier-check.md` (written by the script, then scored by hand)
- Modify: root `package.json` (script `test:live` = `tsx scripts/tier-check/run.ts`)

**Interfaces:**
- Consumes: `runAgent`, `createAnthropicModelClient`, `MODEL_TIERS`, `costUsdMicros`, `createBundler` (native `esbuild`), `TEMPLATE_FILES`, the built preview frame.
- Produces: `docs/quality/2026-tier-check.md` with one table row per prompt × tier. Columns: `#`, `prompt`, `tier`, `status`, `turns`, `input`, `output`, `cache read`, `cost USD`, `bundles`, `renders`, `matches request (1–5)`, `design (1–5)`, `notes`. A summary table follows: per tier, the mean and p90 cost per message, bundle pass rate, render pass rate, mean manual scores, and refusal correctness.

- [ ] **Step 1: Write `run.ts`**

For each prompt and tier, run `runAgent` on `TEMPLATE_FILES` (follow-up prompts run on the files from their base prompt's `fast` result), bundle the result in preview mode, and write a row. `bundles` = `BundleOutput.ok`.

- [ ] **Step 2: Write `render-check.ts`**

Use Playwright to load the preview frame from a local static server for each bundled result. `renders` = `vb:rendered` arrives within 10 s, no `vb:error` follows within 2 s, and `document.body.innerText.length > 50`.

- [ ] **Step 3: Run it**

Run: `ANTHROPIC_API_KEY=… pnpm test:live`
Expected: 60 rows written, plus the summary. The run costs a few dollars (mostly the `max` tier).

- [ ] **Step 4: Score by hand and record the decision**

Two people score "matches request" and "design" for each row; use the mean. At the end of the file, write a "Decision" section saying:
- whether `fast` passes: bundle and render rate ≥ 80% and mean manual scores ≥ 3.5
- whether both refusal prompts were refused on all tiers
- the measured mean cost per message for each tier, next to spec 3.2's estimates ($0.02 / $0.30 / $0.60)
- whether credit costs 1 / 8 / 16 should change before Phase 2

If `fast` fails, open an issue to revisit D10 before Phase 2 starts.

- [ ] **Step 5: Commit**

```bash
git add scripts/tier-check docs/quality/2026-tier-check.md package.json
git commit -m "quality: add live tier check and record first results"
```
