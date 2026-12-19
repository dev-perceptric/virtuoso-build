# Phase 10 — Automations and Agents (Activepieces Fork) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every VirtuosoBuild workspace a full automation product (flows, agents, runs, connections, tables, templates and about 750 integrations) by forking the MIT-licensed parts of Activepieces. VirtuosoBuild adds what the free code leaves out: multi-tenancy, sign-in through VirtuosoBuild's Better Auth, plan limits and credits, VirtuosoBuild triggers and actions, agents, and our own brand.

**Architecture:** A new repo, `dev-perceptric/vb-automations`, holds a fork of Activepieces with the paid-license folders removed. It runs on our shared OVH server as its own Docker Compose stack on `automations.virtuosobuild.com` (app, workers, Redis, Postgres), set up the same way as RiseLocale. We keep upstream files untouched except at a short list of "seam" files, and put all VirtuosoBuild code in new folders (`packages/server/api/src/app/vb/`, `packages/web/src/vb/`, `packages/pieces/custom/vb-*`). People sign in only on VirtuosoBuild (Better Auth). One VirtuosoBuild workspace = one Activepieces project, under one Activepieces platform. VirtuosoBuild gives the fork a short-lived signed token for the active workspace; the fork checks it in `authenticateOrThrow` against VirtuosoBuild's public key and uses our own permission checks. Plan limits and credits stay in `@vb/billing`; the fork asks VirtuosoBuild through a small internal API and reports runs through Activepieces' MIT `billingProvider` hooks. VirtuosoBuild events (records, orders, bookings, forms, deploys) reach flows through custom pieces with webhook triggers. AI steps and agents run on VirtuosoBuild's Claude setup so credits and margins stay in one place.

**Tech Stack:**
- Fork: bun + Turborepo, Fastify 5, TypeORM on Postgres, BullMQ + Redis, React 19 + Vite, `jose`, Activepieces `pieces-framework`.
- VirtuosoBuild: Next.js 16 + Better Auth, `jose`, Hono, Drizzle, pg-boss, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-13-virtuosobuild-design.md` (sections 3, 7, 14, 17, 18, 20, 22, 25.2–25.4, 27)

**Research:** `docs/research/2026-12-18-activepieces-features-and-clone-plan.md`. Activepieces facts in this plan refer to upstream commit `c90c4de` (2026-12-18).

**Assumes done:** Phases 0–8 and Phase 1.5. Login stays on Better Auth (spec D9). Phase 9's `vb_ws` workspace cookie, `resolveWorkspaceRole` and `listAccessibleWorkspaces` exist; if Phase 9 is not done, Task 4 uses the personal workspace only.

## Global Constraints

- **No paid-license code, ever.** Nothing from `packages/ee/` or `packages/server/api/src/app/ee/` may be read, copied, adapted or kept in the fork. Engineers who write replacements (roles, members, concurrency, piece filtering) work from Activepieces' public MIT docs and this plan only. Activepieces' `brain/knowledge/platform-editions-ee/*.md` files describe paid internals; do not build from them. The CI guard in Task 2 must pass on every commit.
- **Thin seams.** Upstream files change only when listed in a task's "Seam files" line. Everything else goes in the `vb/` folders. Each seam change carries a `// VB-SEAM: <reason>` comment so upstream merges are easy to review.
- **Fork repo setup.** Keep bun and the upstream toolchain. Do not move the fork into the pnpm monorepo. Shared contracts between the repos go over HTTP and are written down in spec section 27.
- **Tenancy.** Every API call, socket event, webhook and job is scoped to one project. A project's `externalId` is the VirtuosoBuild workspace ID. A request's project comes from the verified token (`wid`), never from a body or query value alone.
- **Plan numbers live only in `packages/billing/src/plans.ts`.** The fork stores no plan data. It reads entitlements from VirtuosoBuild and caches them for 60 seconds.
- **Secrets.** Connection values stay encrypted with the fork's `AP_ENCRYPTION_KEY`. Logs and API answers never show them. `AP_TELEMETRY_ENABLED=false`, `AP_PIECES_SYNC_MODE=NONE`, `AP_CLOUD_AUTH_ENABLED=false` in every environment.
- **Brand.** No "Activepieces" name, logo or link in anything a customer sees (UI, emails, error pages, boot banner, Docker images we publish). Keep the MIT notice "Copyright (c) 2020-2024 Activepieces Inc." in `LICENSES/activepieces-MIT.txt` and on an in-app open-source licenses page.
- **Tests.** Fork tests use Activepieces' existing test setup plus our own suites under `packages/server/api/test/vb/`. They never call VirtuosoBuild, Anthropic, Slack, Resend or Capybaroar for real; use a local key pair for VirtuosoBuild tokens and fakes for the rest.
- **Credits.** AI steps charge `automation.ai` and agent runs charge `agent.run.fast` or `agent.run.smart`, through `@vb/billing` `chargeAction`, before the model call. Refund on failure. Nothing else costs credits.

## Review Focus

1. **Tenant isolation:** user A in org 1 tries to read a flow, run, connection, table or socket room from org 2 by changing IDs in the URL, body or socket event. Expected: 404 (or a dropped socket event) every time. Suite in Task 6.
2. **Paid code creeping back in:** an upstream merge adds a new import from `app/ee/`. Expected: CI fails with the file and line, and the merge branch cannot be merged. Test in Task 2.
3. **Limits and credits:** a Free workspace with 2 active flows publishes a third; a workspace past its monthly runs gets a webhook; an AI step fails after charging. Expected: publish refused with the upgrade message; webhook answers 402 and makes no run; credits come back. Tests in Tasks 9 and 13.
4. **Loops between VirtuosoBuild and flows:** a flow triggered by "record created" creates a record in the same entity. Expected: the second event is not delivered to that flow. Test in Task 11.
5. **Login across subdomains:** a user signed in on `virtuosobuild.com` opens `automations.virtuosobuild.com`. Expected: no second sign-in, and the active workspace matches the `vb_ws` cookie. A token for workspace A never opens workspace B. Test in Task 17.

---

## File Map

**Fork repo `dev-perceptric/vb-automations`**

| Path | Responsibility |
|---|---|
| `scripts/vb/check-no-ee.sh`, `.github/workflows/vb-guard.yml` | paid-code guard |
| `scripts/vb/sync-upstream.sh` | builds the `upstream-mit` mirror branch |
| `LICENSES/activepieces-MIT.txt`, `NOTICE`, `CONTRIBUTING.vb.md` | license notices, clean-room and merge rules |
| `packages/server/api/src/app/vb/stubs/*` | MIT replacements for each removed paid-code import |
| `packages/server/api/src/app/vb/database/*` | baseline migration, `vb_project_member`, `vb_agent` |
| `packages/server/api/src/app/vb/auth/*` | VirtuosoBuild token check, user and project provisioning, permission checks |
| `packages/server/api/src/app/vb/billing/*` | VB billing provider, entitlements client, limit checks |
| `packages/server/api/src/app/vb/pieces/*` | per-plan piece allowlist |
| `packages/server/api/src/app/vb/internal/*` | internal routes VirtuosoBuild calls |
| `packages/server/api/src/app/vb/agents/*` | agent records and the run bridge to VirtuosoBuild |
| `packages/server/api/test/vb/*` | guard, baseline, auth, isolation, billing tests |
| `packages/web/src/vb/*` | token store, workspace switcher, agents pages, brand |
| `packages/pieces/custom/vb-{app-data,commerce,forms,site,email,social,ai}` | VirtuosoBuild pieces |
| `vb/pieces-allowlist.json` | pinned community pieces we ship, with the lowest plan for each |
| `deploy/ovh/` | Docker Compose stack, settings and deploy script for the OVH server |

**Seam files (upstream files we change)**

| File | Change |
|---|---|
| `packages/server/api/src/app/app.ts` | drop paid modules; register `vb` modules; rebrand boot banner |
| `packages/server/api/src/app/database/{postgres-connection,database-connection}.ts` | VB baseline migration and entity list |
| `packages/server/api/src/app/core/security/v2/authn/authenticate.ts` | VirtuosoBuild token branch; API-key branch removed |
| `packages/server/api/src/app/core/security/v2/authz/authorize.ts` | calls `vb/auth/authorize` |
| `packages/server/api/src/app/core/websockets.service.ts` | token check on handshake, project-scoped rooms |
| `packages/server/api/src/app/platform/billing-provider.ts` | `.set(vbBillingProvider)` at boot (no logic change) |
| the other files from the Task 1 stub list | import from `vb/stubs/*` |
| web app root, axios client, auth routes, platform-admin routes | token per request, removed screens |

**VirtuosoBuild repo**

| Path | Responsibility |
|---|---|
| `packages/shared/src/automations.ts` | entitlements, event, trigger-registration and agent types; job names |
| `packages/billing/src/{plans,actions,automations}.ts` | limits, action credits, run counting |
| `packages/db/src/schema/automations.ts` | `automation_usage`, `automation_trigger_subscriptions`, `automation_deliveries`, `automation_agent_runs` |
| `packages/auth/src/automations-token.ts` | signed automations tokens and JWKS |
| `apps/web/src/app/api/automations/{token,jwks.json,workspaces}` | token, public keys and workspace list for the fork |
| `apps/web/src/app/api/internal/automations/**` | entitlements, usage, users, workspaces, AI, agents, trigger registry |
| `apps/data-api/src/automations/emit.ts` | `emitAutomationEvent` |
| `apps/worker/src/jobs/automation-deliver.ts` | signed event delivery with retries |
| `apps/agent/src/automations/*` | agent runtime used by the fork |
| `apps/web/src/app/(app)/automations/page.tsx` | dashboard entry that opens the fork |
| `deploy/ovh/settings.env`, `deploy/ovh/docker-compose.yaml` | (modify) automations URL and token env names (secret values go in `app.env` on the server) |

---

### Task 1: Spike — strip the paid code and run one flow (go/no-go)

**Repo:** fork. **Time box:** 5 working days.

**Files:**
- Create: the repo, `packages/server/api/src/app/vb/stubs/*`, `docs/vb/spike-report.md`, `docs/vb/ee-imports.txt`
- Seam files: `app.ts` and each file in the stub list

- [ ] **Step 1: Create the repo from upstream.** Mirror `activepieces/activepieces` at the newest release tag into the private repo `dev-perceptric/vb-automations`. Add `upstream` as a remote.

- [ ] **Step 2: Remove the paid folders and list what breaks.**

```bash
git rm -r -q packages/ee packages/server/api/src/app/ee
grep -rnE "from '([./]+)(app/)?ee/" packages/server/api/src packages/web/src --include=*.ts --include=*.tsx | grep -v '/test/' > docs/vb/ee-imports.txt
wc -l docs/vb/ee-imports.txt
```

Expected: about 171 import lines in about 43 server files, plus 5 web files that import the embed SDK (research counts). Group them in `docs/vb/spike-report.md` by area: database, auth and roles, users and invites, platform, connections and secrets, flows/tables/pieces, AI/agents/MCP, workers and websockets, web.

- [ ] **Step 3: Write MIT stubs.** For each imported name, write the smallest MIT replacement in `vb/stubs/<area>.ts`, guided only by the call sites and the TypeScript errors. Default behavior:

| Area | Stub behavior |
|---|---|
| Platform plan | returns a fixed plan with every paid feature flag `false`; limits come from VB entitlements (Task 9) |
| Project roles, RBAC, project members | allow the single user for now; Task 6 replaces this |
| API keys | lookups return `null` (API keys off) |
| Alerts, audit events, event destinations | no-ops |
| Git sync, releases, flow approval | features off; routes not registered |
| Signing keys, managed auth (embedding), SSO, SAML, SCIM, OTP | not registered |
| Global connections, secret managers | not registered; treated as absent |
| Custom domains, appearance | VB brand defaults (Task 15) |
| Paid agent and MCP parts | not registered; Task 14 adds our agents |

- [ ] **Step 4: Build and run locally.** Build `api`, `worker`, `engine` and `web` with `bun run build`. Start Postgres and Redis. Set `AP_EDITION=ce`, `AP_EXECUTION_MODE=SANDBOX_CODE_ONLY`, `AP_TELEMETRY_ENABLED=false`, `AP_PIECES_SYNC_MODE=NONE`, `AP_CLOUD_AUTH_ENABLED=false`. Build the flow "Every 5 minutes → HTTP GET" against a local echo server and see a successful run.

- [ ] **Step 5: Run it on the OVH server.** Deploy app + 1 worker (1 CPU, 2 GB) + Redis + Postgres. Confirm `SANDBOX_CODE_ONLY` works there (a code step `return 1 + 1` runs). Record worker memory under 2 concurrent runs.

- [ ] **Step 6: Decide.** Write the go/no-go in `docs/vb/spike-report.md`:
  - **Go** when everything builds with the paid folders gone, the flow runs on the OVH server, and the remaining stub work looks like 7 engineer-weeks or less.
  - **No-go** otherwise. Fall back to "our own engine plus Activepieces pieces through an adapter" (research report, option B) and rewrite this plan before going further.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "chore(vb): strip paid-license folders, add MIT stubs, spike report"
```

---

### Task 2: Paid-code guard, upstream mirror and license notices

**Repo:** fork.

**Files:**
- Create: `scripts/vb/check-no-ee.sh`, `scripts/vb/sync-upstream.sh`, `.github/workflows/vb-guard.yml`, `LICENSES/activepieces-MIT.txt`, `NOTICE`, `CONTRIBUTING.vb.md`, `packages/server/api/test/vb/guard.test.ts`

```bash
#!/usr/bin/env bash
# scripts/vb/check-no-ee.sh — fails if paid-license code is present or imported.
set -euo pipefail
fail=0
if git ls-files | grep -E '^(packages/ee/|packages/server/api/src/app/ee/)'; then
  echo "Paid-license files are present."; fail=1
fi
if grep -rnE "from '([./]+)(app/)?ee/|require\(['\"]([./]+)(app/)?ee/" packages/server/api/src packages/web/src --include=*.ts --include=*.tsx; then
  echo "Imports into paid-license folders found."; fail=1
fi
if git ls-files '*package.json' | xargs grep -ln '"autumn-js"\|ee-embed-sdk'; then
  echo "Paid-only dependencies found."; fail=1
fi
# MIT-by-path folders named 'ee' are allowed only from this list.
if git ls-files | grep -E '/ee/' | grep -vE '^packages/core/shared/src/lib/ee/'; then
  echo "Unexpected 'ee' folder. Add it to the allowlist only after review."; fail=1
fi
exit $fail
```

`sync-upstream.sh` fetches `upstream/main` (or a release tag) into a scratch clone, runs `git filter-repo --path packages/ee --path packages/server/api/src/app/ee --invert-paths`, and pushes the result to branch `upstream-mit`. Monthly merges come only from `upstream-mit`, on a branch named `merge/upstream-<date>`. `CONTRIBUTING.vb.md` holds the clean-room rules, the `VB-SEAM` comment rule and the merge steps.

- [ ] **Step 1: Write the failing test.** `guard.test.ts` runs the script in a temp git repo with (a) a file under `packages/ee/`, (b) an import `from '../ee/x'`, (c) a clean tree. Expected exit codes: 1, 1, 0.
- [ ] **Step 2: Run it** — `bun test packages/server/api/test/vb/guard.test.ts`. Expected: FAIL (no script).
- [ ] **Step 3: Implement** the scripts, the workflow (on every push and pull request; required on `main`), and the notices.
- [ ] **Step 4: Run** the test and open a test pull request. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add scripts .github LICENSES NOTICE CONTRIBUTING.vb.md packages/server/api/test/vb
git commit -m "chore(vb): paid-code guard, MIT upstream mirror, license notices"
```

---

### Task 3: Clean database baseline and safe defaults

**Repo:** fork.

**Files:**
- Create: `packages/server/api/src/app/vb/database/baseline.ts`, `vb/database/entities.ts`, `vb/database/skip-if-missing.ts`, `packages/server/api/test/vb/baseline.test.ts`
- Seam files: `database/postgres-connection.ts`, `database/database-connection.ts`, `app.ts`, `packages/server/api/.env.example`

What to do:
- Make one baseline migration from the MIT entities only: boot a fresh Postgres with only MIT entities registered, print the schema with TypeORM, and save it as migration `VbBaseline1797000000000`. Later upstream migrations that touch tables we do not have are skipped by `skip-if-missing.ts`, and each skip is written in the merge notes.
- Add our own table `vb_project_member` (`id`, `projectId`, `userId`, `role` `'admin' | 'editor'`, `created`, unique (`projectId`, `userId`)). It records who has used each project, from the tokens.
- In `app.ts`: register `vbAuthModule`, `vbBillingModule`, `vbInternalModule`, `vbAgentsModule`; remove the paid modules; replace the boot banner.
- Defaults in `.env.example` and `deploy/ovh/settings.env`: `AP_EDITION=ce`, `AP_EXECUTION_MODE=SANDBOX_CODE_ONLY`, `AP_TELEMETRY_ENABLED=false`, `AP_PIECES_SYNC_MODE=NONE`, `AP_CLOUD_AUTH_ENABLED=false`, `AP_WORKER_CONCURRENCY=2`, `AP_EXECUTION_DATA_RETENTION_DAYS=90` (plan retention is enforced per project in Task 9).

- [ ] **Step 1: Write the failing test.** From an empty database, run migrations and boot the API. Expected: `/v1/flags` answers 200, and none of the paid table names listed in the spike report exist.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `bun test packages/server/api/test/vb/baseline.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(vb): baseline migration from MIT entities and safe defaults"
```

---

### Task 4: Automations tokens from VirtuosoBuild (Better Auth stays)

**Repo:** VirtuosoBuild.

VirtuosoBuild keeps Better Auth (spec D9). People sign in only on `virtuosobuild.com`. The fork never sees a Better Auth session. VirtuosoBuild hands it a short-lived signed token instead, and publishes the public key so the fork can check tokens with no network call.

**Files:**
- Create: `packages/auth/src/automations-token.ts`, `apps/web/src/app/api/automations/token/route.ts`, `apps/web/src/app/api/automations/jwks.json/route.ts`, `apps/web/src/app/api/automations/workspaces/route.ts`, tests
- Modify: `apps/web/src/server/http.ts` (CORS helper for the automations origin), the login page (`next` may be an `AUTOMATIONS_URL` address), `.env.example`, `deploy/ovh/settings.env`

**Interfaces:**

```ts
// @vb/auth
export type AutomationsRole = 'owner' | 'editor';
export type AutomationsPermission = 'automations:read' | 'automations:write' | 'automations:publish' | 'workspace:admin';
export type AutomationsClaims = { iss: 'vb-web'; aud: 'vb-automations'; sub: string /* user id */; wid: string /* workspace id */; wname: string; email: string; name: string | null; role: AutomationsRole; per: AutomationsPermission[]; iat: number; exp: number };
export function signAutomationsToken(claims: Omit<AutomationsClaims, 'iss' | 'aud' | 'iat' | 'exp'>, privateKeyPem: string, kid: string): Promise<string>; // EdDSA (Ed25519), 10 minutes
export function automationsJwks(publicKeyPem: string, kid: string): { keys: JsonWebKey[] };
export function permissionsFor(role: AutomationsRole): AutomationsPermission[];
```

Routes on `virtuosobuild.com`:

| Method and path | Auth | Does |
|---|---|---|
| `GET /api/automations/token` | Better Auth session cookie | Picks the workspace with `requireWorkspace` (the `vb_ws` cookie from Phase 9), checks the user's role in it with `resolveWorkspaceRole`, and returns `{ token, expiresAt }`. 401 when signed out, 403 for roles with no automations access (designers) |
| `GET /api/automations/jwks.json` | none | the public key set; cached 1 hour |
| `GET /api/automations/workspaces` | session cookie | `listAccessibleWorkspaces` for the fork's switcher |

Rules:
- The three routes answer CORS only for `AUTOMATIONS_URL`, with `Access-Control-Allow-Credentials: true`. The fork's browser code calls them with `credentials: 'include'`. Better Auth's cookie stays `SameSite=Lax` on `virtuosobuild.com`; the automations subdomain is the same site, so the cookie is sent.
- Roles: workspace owner → `owner`; editor and agency member (Phase 9) → `editor`. `permissionsFor('owner')` = all four; `permissionsFor('editor')` = read, write, publish.
- Keys: `AUTOMATIONS_JWT_PRIVATE_KEY` (Ed25519 PEM, web only), `AUTOMATIONS_JWT_KID`. Rotate by publishing two keys in the JWKS for one day.
- Workspace switching reuses Phase 9's `POST /api/workspaces/switch` (also CORS-allowed for the automations origin); the fork then fetches a new token.
- The login page accepts `next` values that start with `AUTOMATIONS_URL + '/'`, besides plain paths, so a signed-out user comes back to the fork after signing in.
- Removing a member takes effect within 10 minutes (token life).
- People who use generated apps stay on the data API's own OTP login (spec 15).

- [ ] **Step 1: Write the failing tests:** a signed-in owner gets a token whose `per` has all four permissions and whose `wid` follows the `vb_ws` cookie; a designer gets 403; signed out gets 401; a request from another origin gets no CORS headers; a token checks out against the JWKS and fails after 10 minutes; `next=https://automations.virtuosobuild.com/flows` is honored and `next=https://evil.example` is not.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** with `jose` (`SignJWT`, `importPKCS8`, `exportJWK`).
- [ ] **Step 4: Run** `pnpm turbo test --filter @vb/auth --filter @vb/web`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add packages apps .env.example deploy/ovh
git commit -m "feat(auth): signed automations tokens and JWKS for the fork"
```

---

### Task 5: Fork login with VirtuosoBuild tokens

**Repo:** fork.

**Files:**
- Create: `packages/server/api/src/app/vb/auth/vb-token.ts`, `vb/auth/provision.ts`, `packages/server/api/test/vb/auth.test.ts`
- Seam files: `core/security/v2/authn/authenticate.ts`

**Interfaces:**

```ts
export type VbClaims = { sub: string; wid: string; wname: string; email: string; name: string | null; role: 'owner' | 'editor'; per: string[] };
export function verifyVbToken(token: string, cfg: { jwksUrl: string }): Promise<VbClaims>; // jose createRemoteJWKSet (keys cached), iss 'vb-web', aud 'vb-automations', EdDSA only
export function principalFromVb(claims: VbClaims): Promise<UserPrincipal>;                 // provisions user and project on first use
```

The seam change:

```ts
// authenticate.ts — VB-SEAM: VirtuosoBuild tokens for people; Activepieces tokens only for ENGINE and WORKER.
export async function authenticateOrThrow(rawToken: string): Promise<Principal> {
  if (isVbToken(rawToken)) {                    // header kid matches VB_JWT_KID prefix, iss === 'vb-web'
    const claims = await verifyVbToken(rawToken, vbAuthConfig());
    return principalFromVb(claims);
  }
  const principal = await accessTokenManager.verifyPrincipal(rawToken);
  if (principal.type !== PrincipalType.ENGINE && principal.type !== PrincipalType.WORKER) {
    throw new ActivepiecesError({ code: ErrorCode.AUTHENTICATION, params: { message: 'Sign in again' } });
  }
  return principal;
}
```

Provisioning:
- One platform row for all of VirtuosoBuild, created at boot if missing (`VB_PLATFORM_ID`).
- User: find by `externalId = claims.sub`, else create from `email` and `name` in the token. Update email and name when they change.
- Project: find by `externalId = claims.wid`, else create named `claims.wname`. Rename when the name changes.
- `vb_project_member`: upsert (`projectId`, `userId`, `role`) from the token.
- Cache lookups in Redis for 5 minutes. A Redis lock per workspace ID stops two first requests from creating two projects.
- The API-key branch is gone.

- [ ] **Step 1: Write the failing tests** with a local Ed25519 key pair and a local JWKS server: a valid token makes one user and one project; two parallel first requests make one project; a renamed workspace renames the project; an expired token, a wrong `aud`, and an `HS256` token are refused; an old Activepieces user token is refused; an ENGINE token still works.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `bun test packages/server/api/test/vb/auth.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(vb): VirtuosoBuild token login and user/project provisioning"
```

---

### Task 6: Permissions, sockets and the isolation suite

**Repo:** fork.

**Files:**
- Create: `packages/server/api/src/app/vb/auth/authorize.ts`, `packages/server/api/test/vb/isolation.test.ts`
- Seam files: `core/security/v2/authz/authorize.ts`, `core/websockets.service.ts`

Rules:
- A USER principal may act only on its own project. Any other project ID in a path, query, body or socket event gives 404.
- Permissions come from the token's `per`:

| Action | Needs |
|---|---|
| read flows, runs, tables, connection names, templates, agents | `automations:read` |
| write flows, tables, connections, agents; test steps | `automations:write` |
| publish, enable or disable flows; delete anything | `automations:publish` |
| project settings | `workspace:admin` |

- Socket.io: the handshake sends the VirtuosoBuild token, the server checks it with `verifyVbToken`, and the socket joins only its project's room. Every socket event handler checks that the flow or run it names belongs to that project. Sockets close when the token expires; the client reconnects with a fresh one.

- [ ] **Step 1: Write the isolation suite.** Two workspaces, each with a flow, a run, a table, a connection and a webhook. Read every route from Fastify's route list at test start and call each as workspace A with workspace B's IDs. Expected: no 2xx answer holds workspace B data. Sockets: A subscribing to B's run gets no events. A token without `automations:publish` gets 403 on publish.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `bun test packages/server/api/test/vb/isolation.test.ts`. Expected: PASS. Make it a required CI check.
- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(vb): project-scoped permissions, socket checks, isolation suite"
```

---

### Task 7: Fork web app on VirtuosoBuild sign-in

**Repo:** fork.

**Files:**
- Create: `packages/web/src/vb/auth/{token-store,use-vb-session}.ts`, `packages/web/src/vb/workspace-switcher.tsx`, tests
- Seam files: web app root (providers and routes), the axios client, the sign-in/sign-up/invite/members routes (removed), the platform-admin routes (removed)

What the user sees:
- Opening `automations.virtuosobuild.com` while signed in on `virtuosobuild.com` goes straight in. Signed-out users are sent to `virtuosobuild.com/login?next=<this address>` and come back after signing in.
- The top bar has our workspace switcher (from `GET /api/automations/workspaces`; agency client workspaces grouped under the agency name) and a user menu with "Back to VirtuosoBuild" and "Sign out" (which goes to VirtuosoBuild's sign-out).
- Members and invites are managed in VirtuosoBuild's workspace settings. The fork's members menu item links there.
- The 16 platform-admin routes and every page that calls removed paid APIs (releases, approvals, embedding, SSO, audit log, API keys, secret managers, piece sets, global connections) are gone from routes and menus.

How the token is used:
- `token-store.ts` fetches `GET {VB_WEB_URL}/api/automations/token` with `credentials: 'include'`, keeps it in memory only (never `localStorage`), and refreshes it 1 minute before `expiresAt`. One fetch at a time.
- The axios client adds `Authorization: Bearer <token>`. A 401 refetches the token once, then redirects to sign-in.
- Switching workspace posts to `{VB_WEB_URL}/api/workspaces/switch`, drops the cached token, and reloads.

- [ ] **Step 1: Write the failing tests** (Vitest + Testing Library): the client sends the bearer token; two requests at once cause one token fetch; a 401 from the token route redirects to the login address with `next` set; the menu has no link to a removed route.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the web tests, then by hand: sign in on VirtuosoBuild, open the fork, switch workspace, sign out.
- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(vb): web app signs in through VirtuosoBuild tokens"
```

---

### Task 8: Shared names, plan limits and the internal API (VirtuosoBuild side)

**Repo:** VirtuosoBuild.

**Files:**
- Create: `packages/shared/src/automations.ts`, `packages/billing/src/automations.ts`, `packages/db/src/schema/automations.ts`, `apps/web/src/app/api/internal/automations/{entitlements,usage,users,workspaces}/**/route.ts`, `apps/web/src/server/automations/internal-auth.ts`, tests
- Modify: `packages/shared/src/{errors,jobs,phase6}.ts`, `packages/billing/src/{plans,actions,gating}.ts`, `packages/db/src/testing.ts`, `apps/web/src/features/billing/limit-copy.ts`

**Shared names (spec 27.3, exact):**

```ts
export type AutomationEntitlements = {
  workspaceId: string; plan: PlanId;
  activeFlows: number; runsPerMonth: number; runsUsed: number; agents: number;
  minScheduleMinutes: number; retentionDays: number; maxConcurrentRuns: 5;
  pieceTier: 'free' | 'paid';   // which allowlist rows this plan may use
  aiTiers: ('fast' | 'smart')[];
};
export type AutomationEvent =
  | { kind: 'record.created' | 'record.updated' | 'record.deleted'; projectId: string; entity: string; record: Record<string, unknown> }
  | { kind: 'order.paid' | 'order.refunded' | 'order.shipped'; projectId: string; order: Record<string, unknown> }
  | { kind: 'booking.created' | 'booking.canceled'; projectId: string; booking: Record<string, unknown> }
  | { kind: 'form.submitted'; projectId: string; form: string; fields: Record<string, unknown> }
  | { kind: 'site.published' | 'deploy.failed'; projectId: string; deploy: Record<string, unknown> };
export type TriggerSubscription = { id: string; workspaceId: string; flowId: string; kind: AutomationEvent['kind']; projectId: string; entity?: string; form?: string; webhookUrl: string };
export type AgentRunRequest = { workspaceId: string; agentId: string; tier: 'fast' | 'smart'; instructions: string; prompt: string; tools: AgentToolSpec[]; outputFields: AgentOutputField[]; maxSteps: number; callbackUrl: string };
export type AgentToolSpec = { name: string; description: string; inputSchema: object };   // the fork runs tool calls; see Task 14
export type AgentOutputField = { name: string; description: string; type: 'text' | 'number' | 'boolean' | 'list' };
```

- `LimitCode` adds `'automation_flow_limit' | 'automation_run_limit' | 'automation_agent_limit' | 'automation_schedule_limit' | 'automation_piece_locked'`.
- `CreditAction` adds `'automation.ai' | 'agent.run.fast' | 'agent.run.smart'`.
- `JOBS` adds `automationDeliver: 'automation.deliver'`.

**Plan limits** (`packages/billing/src/plans.ts`):

| Field | Free | Starter | Pro | Business | Agency |
|---|---|---|---|---|---|
| `automationActiveFlows` | 2 | 10 | 50 | 200 | 500 |
| `automationRunsPerMonth` | 100 | 2,000 | 20,000 | 100,000 | 300,000 |
| `automationAgents` | 1 | 5 | 20 | 50 | 200 |
| `automationMinScheduleMinutes` | 60 | 15 | 5 | 1 | 1 |
| `automationRetentionDays` | 7 | 14 | 30 | 90 | 90 |
| `automationPieceTier` | `free` | `paid` | `paid` | `paid` | `paid` |

`ACTION_CREDITS` adds `automation.ai: 1`, `agent.run.fast: 2`, `agent.run.smart: 10`. A run counts once, however many steps it has. Test runs do not count.

**Tables:**
- `automation_usage`: `workspace_id`, `period_start date`, `runs int default 0`, `over_notified_at timestamptz null`, PK (`workspace_id`, `period_start`).
- `automation_run_counts`: `run_id text primary key`, `workspace_id`, `created_at` (makes counting idempotent).
- `automation_trigger_subscriptions`: columns from `TriggerSubscription` plus `secret_hash`, `created_at`. Index (`project_id`, `kind`).
- `automation_deliveries`: `id`, `subscription_id`, `event_id`, `status` (`pending | sent | failed`), `attempts`, `last_error`, `created_at`. Unique (`subscription_id`, `event_id`).
- `automation_agent_runs`: `id`, `workspace_id`, `agent_id`, `status`, `credit_action_id`, `input_tokens`, `output_tokens`, `cost_usd_micros`, `started_at`, `finished_at`.

**Internal routes** (all need `Authorization: Bearer VB_INTERNAL_TOKEN`, checked with `timingSafeEqual`; never exposed through the public CSP or CORS):

| Method and path | Does |
|---|---|
| `GET /api/internal/automations/entitlements/:workspaceId` | `AutomationEntitlements` |
| `POST /api/internal/automations/usage/run` `{ workspaceId, runId }` | counts one production run; idempotent on `runId`; answers `{ ok, used, limit }` or 402 |
| `GET /api/internal/automations/workspaces/:workspaceId` | `{ name, plan }` |

- [ ] **Step 1: Write the failing tests:** Free has 2 active flows and `free` piece tier; counting the same `runId` twice counts once; the 101st Free run answers 402 and marks `over_notified_at` once; a call without the internal token is 401.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Counting uses one upsert guarded by `runs < limit`, after inserting into `automation_run_counts` (`on conflict do nothing`; a conflict means "already counted").
- [ ] **Step 4: Run** `pnpm turbo test --filter @vb/shared --filter @vb/billing --filter @vb/db --filter @vb/web`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add packages apps
git commit -m "feat(automations): shared names, plan limits and internal API for the fork"
```

---

### Task 9: Billing provider and the limits Activepieces does not enforce

**Repo:** fork.

**Files:**
- Create: `packages/server/api/src/app/vb/billing/{entitlements-client,vb-billing-provider,limits,concurrency,retention}.ts`, `packages/server/api/test/vb/billing.test.ts`
- Seam files: `platform/billing-provider.ts` (register at boot), the flow publish hook registration in `app.ts`

How it fits the MIT hooks:
- `billingProvider.trackFeature` fires once per production run with idempotency key `<runId>:run`. Our provider calls `POST /usage/run`.
- `billingProvider.shouldBlockOnCredits` is checked on webhook intake, run creation, fan-out and worker calls. Our provider reads cached entitlements and blocks when `runsUsed >= runsPerMonth`. Webhooks then answer 402.
- `flowPublishHooks` (MIT) checks before publish:
  - active flow count against `activeFlows` → `automation_flow_limit`;
  - the schedule trigger's smallest gap against `minScheduleMinutes` → `automation_schedule_limit`;
  - every piece in the flow is allowed for the plan's `pieceTier` → `automation_piece_locked`.
- Concurrency: at most 5 production runs at once per project. A Redis semaphore `vb:running:<projectId>` with a 15-minute lease, taken by the worker before running and released after. A run that cannot get a slot goes back to the queue with a 10-second delay.
- Retention: a repeating BullMQ job each night deletes run logs older than the project's `retentionDays` (run rows stay, with logs removed).
- Error answers use the VirtuosoBuild limit codes so the fork UI can show the same upgrade dialog (`requiredPlan` from VirtuosoBuild's 402 body).

- [ ] **Step 1: Write the failing tests** with a fake VirtuosoBuild server: the third publish on Free is refused with `automation_flow_limit`; a 5-minute schedule on Starter is refused; a Pro-only piece on Free is refused; a webhook past the run limit gets 402 and makes no run; the 6th concurrent run waits; a 10-day-old run log is purged on Free and kept on Pro; `trackFeature` called twice for one run counts once.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `bun test packages/server/api/test/vb/billing.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(vb): billing provider, publish limits, concurrency and retention"
```

---

### Task 10: Piece allowlist

**Repo:** fork.

**Files:**
- Create: `vb/pieces-allowlist.json`, `packages/server/api/src/app/vb/pieces/allowlist.ts`, `scripts/vb/check-pieces.ts`, tests
- Seam files: the piece metadata list service (filter call only)

Rules:
- Only pieces in `vb/pieces-allowlist.json` are built, listed and runnable. Each row: `{ "name": "@activepieces/piece-slack", "version": "0.24.4", "tier": "free" }`. Start with about 150 pieces: the 28 core pieces, the VirtuosoBuild pieces, and the most used business apps (Gmail, Google Sheets, Google Calendar, Slack, Notion, Airtable, HubSpot, Stripe, Shopify, Mailchimp, Typeform, Calendly, Trello, Asana, Discord, Telegram, WhatsApp Business, OpenAI-free text tools, Webflow, WordPress and others the team picks).
- The `tier` decides which plans see the piece (Free sees `free` rows only).
- Pieces that use Activepieces' hosted OAuth apps are set up with our own OAuth apps (client ID and secret per piece in env, `AP_CLOUD_AUTH_ENABLED=false`). A piece without our OAuth app is left off the list.
- Activepieces' own AI pieces and AI provider settings are off. AI goes through `vb-ai` (Task 13).
- `check-pieces.ts` runs in CI: every allowlisted piece builds, has a license file or falls under the repo MIT license, and has no network calls at import time.

- [ ] **Step 1: Write the failing tests:** the piece list for a Free project shows only `free` rows; running a step from a piece that is not allowlisted fails with `automation_piece_locked`; the CI check fails on a piece with a version not in the list.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `bun test packages/server/api/test/vb/pieces.test.ts` and `bun scripts/vb/check-pieces.ts`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(vb): pinned piece allowlist with plan tiers"
```

---

### Task 11: VirtuosoBuild events to flows (trigger registry and signed delivery)

**Repo:** VirtuosoBuild.

**Files:**
- Create: `apps/web/src/app/api/internal/automations/triggers/route.ts` (`POST` register, `DELETE` unregister), `apps/data-api/src/automations/emit.ts`, `apps/worker/src/jobs/automation-deliver.ts`, tests
- Modify: the Phase 4 record handlers, the Phase 8 order and booking state changes, the Phase 3 deploy job, the form handler (data API entity `FormSubmission` or the site form route), so each calls `emitAutomationEvent` after commit

**Interfaces:**

```ts
export function emitAutomationEvent(deps: { db: Db; boss: PgBossLike }, event: AutomationEvent, opts?: { causedByFlowId?: string }): Promise<number>; // queues one delivery per matching subscription
export function signDelivery(secret: string, body: string, ts: number): string; // hex HMAC-SHA256 of `${ts}.${body}`
```

Rules:
- The fork registers a subscription when a flow with a VB trigger is published (`onEnable`) and removes it on disable (`onDisable`). Registration returns a per-subscription secret, which the piece stores in its trigger store.
- `emitAutomationEvent` finds subscriptions for the event's project and kind (and entity or form when set), skips the one whose `flowId` equals `causedByFlowId`, and queues `automation.deliver` per subscription.
- `automation.deliver` POSTs `{ eventId, event }` to the flow's webhook URL with headers `X-VB-Timestamp`, `X-VB-Signature`, `X-Idempotency-Key: <eventId>`. It retries 5 times (1 min, 5 min, 30 min, 2 h, 6 h). A 402 from the fork stops retries. A 404 or 410 deletes the subscription.
- Records written by VB pieces carry `causedByFlowId`, which the data API passes into `emitAutomationEvent`.
- Event bodies are capped at 256 KB; bigger records are cut to their first-level fields plus `truncated: true`.

- [ ] **Step 1: Write the failing tests:** creating a `Lead` record queues one delivery for a `Lead` subscription and none for a `Task` one; a record written with `causedByFlowId = flow_1` is not delivered to `flow_1` (Review Focus 4); the signature checks out with the stored secret; a 410 answer removes the subscription.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm turbo test --filter @vb/data-api --filter @vb/worker --filter @vb/web`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add apps packages
git commit -m "feat(automations): trigger registry and signed event delivery to flows"
```

---

### Task 12: VirtuosoBuild trigger pieces

**Repo:** fork.

**Files:**
- Create: `packages/pieces/custom/vb-app-data`, `vb-commerce`, `vb-forms`, `vb-site` (each with `src/index.ts`, triggers, actions, tests), `packages/pieces/custom/vb-common/src/{client,verify}.ts`

| Piece | Triggers | Actions |
|---|---|---|
| `vb-app-data` | `record_created`, `record_updated`, `record_deleted` (props: app project, entity; both dropdowns loaded from VirtuosoBuild) | `create_record`, `update_record`, `find_records`, `get_record`, `delete_record` |
| `vb-commerce` | `order_paid`, `order_refunded`, `order_shipped`, `booking_created`, `booking_canceled` | `get_order`, `get_booking` |
| `vb-forms` | `form_submitted` (props: site project, form name) | — |
| `vb-site` | `site_published`, `deploy_failed` | `get_site_stats` (30-day views) |

How the triggers work (MIT `pieces-framework`, webhook strategy):

```ts
export const recordCreated = createTrigger({
  auth: PieceAuth.None(),
  name: 'record_created',
  displayName: 'New record',
  description: 'Starts when a record is created in your app.',
  type: TriggerStrategy.WEBHOOK,
  props: { project: vbProjectDropdown('app'), entity: vbEntityDropdown() },
  sampleData: { id: 'rec_1', title: 'Example', createdAt: '2026-12-18T10:00:00Z' },
  async onEnable(ctx) {
    const { id, secret } = await vbClient(ctx).registerTrigger({
      kind: 'record.created', projectId: ctx.propsValue.project, entity: ctx.propsValue.entity,
      flowId: ctx.flows.current.id, webhookUrl: ctx.webhookUrl,
    });
    await ctx.store.put('sub', { id, secret });
  },
  async onDisable(ctx) {
    const sub = await ctx.store.get<{ id: string }>('sub');
    if (sub) await vbClient(ctx).unregisterTrigger(sub.id);
  },
  async run(ctx) {
    const sub = await ctx.store.get<{ secret: string }>('sub');
    if (!sub || !verifyVbSignature(sub.secret, ctx.payload)) return [];
    return [(ctx.payload.body as { event: { record: unknown } }).event.record];
  },
  async test(ctx) { return vbClient(ctx).sampleRecords(ctx.propsValue.project, ctx.propsValue.entity, 3); },
});
```

- `vbClient(ctx)` calls VirtuosoBuild's internal API with `VB_INTERNAL_TOKEN` (read from the server environment by the fork, never from props) and the project's VirtuosoBuild workspace ID, which the fork's server resolves from the running project. The dropdowns list only projects of that org.
- Actions that write records send `causedByFlowId: ctx.flows.current.id`.
- Exact context field names (`ctx.webhookUrl`, `ctx.flows.current.id`) are checked against `packages/pieces/framework/src/lib/context/index.ts` at the start of this task and fixed here if they differ.
- These pieces are compiled into the fork build (private piece upload is a paid feature). If production builds do not load `packages/pieces/custom/*`, add them to the build's piece list in a seam change.

- [ ] **Step 1: Write the failing tests** (framework test harness + fake VirtuosoBuild API): enabling registers a subscription and stores the secret; disabling removes it; a payload with a bad signature yields no run; a good one yields the record; `create_record` sends `causedByFlowId`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `bun test packages/pieces/custom/vb-*`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add packages/pieces/custom
git commit -m "feat(vb): app data, commerce, forms and site pieces"
```

---

### Task 13: Email, social and AI pieces (with credits)

**Repo:** fork and VirtuosoBuild.

**Files:**
- Fork: `packages/pieces/custom/vb-email`, `vb-social`, `vb-ai`
- VirtuosoBuild: `apps/web/src/app/api/internal/automations/{email,social,ai}/route.ts`, tests

| Piece | Actions | VirtuosoBuild side |
|---|---|---|
| `vb-email` | `send_email` (to, subject, html) | sends through Resend from `EMAIL_FROM` with the workspace name; `to` must be a member, the owner, or on the workspace's allowlist (max 20); 100 per workspace per day |
| `vb-social` | `draft_post` (text, channels, image URL) | Capybaroar draft only (Phase 7 brand); never publishes |
| `vb-ai` | `generate_text`, `extract_fields`, `classify`, `run_agent` (Task 14) | `generate_text`, `extract_fields`, `classify` run Claude Haiku 5.5 through `ModelClient` after `chargeAction('automation.ai')`; refund on failure; cost added to the economics page |

- [ ] **Step 1: Write the failing tests:** `generate_text` charges 1 credit and returns text; a model error refunds the credit (Review Focus 3); an email to a stranger is refused with `recipient_not_allowed`; `draft_post` always sends `status: 'draft'`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the piece tests in the fork and `pnpm --filter @vb/web exec vitest run src/app/api/internal/automations`. Expected: PASS.
- [ ] **Step 5: Commit** (one commit per repo)

```bash
git add -A
git commit -m "feat(vb): email, social and AI pieces with credit charging"
```

---

### Task 14: Agents

**Repo:** fork and VirtuosoBuild.

Activepieces' agent runtime is paid code, so we build our own. Agents live in the fork (records, pages, tools) and think on VirtuosoBuild's Claude setup (credits, model tiers, cost tracking).

**Files:**
- Fork: `packages/server/api/src/app/vb/agents/{agent.entity,agent.service,agent.controller,tool-runner}.ts`, `vb_agent` and `vb_agent_run` tables (added to the baseline as a new migration), `packages/web/src/vb/agents/*` pages, the `run_agent` action in `vb-ai`
- VirtuosoBuild: `apps/agent/src/automations/{run-agent,routes}.ts`, `apps/web/src/app/api/internal/automations/agents/route.ts`, tests

**Data (fork):**
- `vb_agent`: `id`, `projectId`, `name`, `description`, `instructions`, `tier` (`fast | smart`), `tools` jsonb (`{ pieceName, pieceVersion, actionName, fixed: Record<string, unknown> }[]`), `outputFields` jsonb, `maxSteps` (1–25, default 15), `avatarSeed`, `created`, `updated`.
- `vb_agent_run`: `id`, `agentId`, `projectId`, `source` (`chat | flow`), `flowRunId null`, `prompt`, `status`, `transcript` jsonb, `output` jsonb, `error`, `created`, `finished`.

**How a run works:**
1. The fork builds tool specs from the agent's tools: each piece action becomes a strict JSON-schema tool named `<piece>__<action>`, with the props that are in `fixed` removed. Connection props are always fixed.
2. The fork calls `POST agent.virtuosobuild.com/automations/runs` (internal token) with `AgentRunRequest`. The agent service charges `agent.run.<tier>`, runs the Claude loop, and for each tool call POSTs back to the fork's `callbackUrl` (`/v1/vb/agents/tool-call`, signed). The fork runs the piece action through its normal engine path with the fixed values merged in and returns the censored result.
3. A `finish` tool carries the `outputFields`. Without output fields, the final text is the output.
4. The agent service returns `{ status, transcript, output, usage }`. The fork saves the run. Refund happens when the run fails before the first tool call or model output.

**In flows:** `vb-ai` `run_agent` (props: agent, prompt) creates the agent run with `source: 'flow'`, then pauses the flow with the MIT waitpoint feature (`ctx.run.createWaitpoint({ type: 'WEBHOOK' })` then `waitForWaitpoint`). When the agent run ends, the fork resumes the waitpoint with `{ status, output }`. Later steps read `{{step_3.output.priority}}`.

**Pages (fork web, under the existing app layout):**
- **Agents list:** title "Agents", settings button, dark "New agent" button, search ("Search agents"), workspace filter, count ("23 agents"). Cards two per row: pixel-robot avatar drawn from `avatarSeed` (8×8 SVG, no image files), name, green dot + "Ran 4 min ago" (grey "Never run", red after a failure), 2-line description, divider, up to 4 piece icons and "+N".
- **New/edit agent:** name, description, instructions, model (`Fast`, or `Smart` with an upgrade hint on Free), tools picker (piece actions tagged "Reads" or "Writes"; each prop can be "Let the agent decide" or "Set a value"; connections must be set), output fields (up to 12), max steps.
- **Agent page:** chat box on the left (text blocks and collapsible tool calls with censored input and output), settings and run history on the right.
- The agent count is checked against `entitlements.agents` (`automation_agent_limit`).

- [ ] **Step 1: Write the failing tests:**
  - fork: tool specs leave out fixed and connection props; a tool call from the agent service with a bad signature is refused; `run_agent` in a flow pauses and resumes with the output;
  - VirtuosoBuild: the loop stops at `maxSteps` with `failed`; `finish` output is returned; a model error before any output refunds credits; secrets never appear in the transcript;
  - web: an agent card shows "Ran 4 min ago", "Never run", and "+2" for 6 pieces; the same seed draws the same avatar.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the fork's `bun test packages/server/api/test/vb/agents.test.ts`, the web tests, and `pnpm --filter @vb/agent exec vitest run src/automations`. Expected: PASS.
- [ ] **Step 5: Commit** (one commit per repo)

```bash
git add -A
git commit -m "feat(vb): agents with piece tools, structured output and flow step"
```

---

### Task 15: Brand, dashboard entry and templates

**Repo:** fork and VirtuosoBuild.

**Files:**
- Fork: `packages/web/src/vb/brand/*` (logo, favicon, colors, fonts from VirtuosoBuild's design tokens), `packages/web/src/vb/licenses-page.tsx`, `vb/templates/*.json`, email templates, boot banner (seam in `app.ts`), help links
- VirtuosoBuild: `apps/web/src/app/(app)/automations/page.tsx`, main navigation, project page "Automations" tab with deep links

What to do:
- Product name in the UI: "VirtuosoBuild Automations". Replace every user-facing "Activepieces" string. CI check: `grep -rni activepieces packages/web/src --include=*.tsx` finds nothing outside import paths and the licenses page.
- Help links point to `docs.virtuosobuild.com/automations/*` (stub pages are fine for beta).
- The licenses page lists the Activepieces MIT notice and the third-party licenses made at build time.
- Templates: 10 official flows stored as JSON and imported through the MIT template import, listed on the Templates page:
  1. New lead → Slack + email to owner
  2. AI lead triage (agent) → route by priority
  3. Order paid → thank-you email + Google Sheets row
  4. Booking created → Slack + calendar event
  5. Booking 24 hours before → reminder email
  6. Weekly summary (schedule) → AI summary email
  7. New record → AI social drafts (Capybaroar)
  8. Form submitted → AI reply draft → approval → send
  9. Deploy failed → Slack alert
  10. Webhook → save record → respond
- VirtuosoBuild dashboard: an "Automations" item opens `automations.virtuosobuild.com` in the same tab with the current workspace active. Each project page gets an "Automations" tab listing flows that use that project (read from the fork's public API with the user's VirtuosoBuild token) and a "New automation" button that opens the builder with the project preselected.

- [ ] **Step 1: Write the failing tests:** the brand grep check; each template imports with no validation errors when its connections exist; the dashboard link carries the current workspace.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the checks. Expected: PASS. Brand review by hand at 1440 px and 390 px.
- [ ] **Step 5: Commit** (one commit per repo)

```bash
git add -A
git commit -m "feat(vb): brand, licenses page, templates and dashboard entry"
```

---

### Task 16: Hosting, security and operations

**Repo:** fork and VirtuosoBuild.

**Files:**
- Fork: `deploy/ovh/` (Compose stack, settings, deploy script), `.github/workflows/vb-deploy-ovh.yml`, `docs/vb/runbook.md`, Sentry setup in api and worker
- VirtuosoBuild: `deploy/ovh/` (env names; values in `app.env` on the server), spec section 20 env table

**OVH stack (shared OVH server, behind its Traefik, like RiseLocale):**

| Service | Size | Notes |
|---|---|---|
| `app` | 1 CPU / 2 GB cap | `AP_CONTAINER_TYPE=APP`, domain `automations.virtuosobuild.com` |
| `worker` × 2 | 1 CPU / 2 GB cap each | `AP_CONTAINER_TYPE=WORKER`, `AP_WORKER_CONCURRENCY=2` |
| Redis | 1 GB | BullMQ and caches, `noeviction` |
| Postgres 16 | own container | daily `pg_dump`, kept 7 days |

Environment (fork): `AP_ENCRYPTION_KEY`, `AP_JWT_SECRET`, `AP_FRONTEND_URL`, `AP_EXECUTION_MODE=SANDBOX_CODE_ONLY`, `AP_TELEMETRY_ENABLED=false`, `AP_PIECES_SYNC_MODE=NONE`, `AP_CLOUD_AUTH_ENABLED=false`, `VB_WEB_URL`, `VB_JWKS_URL`, `VB_PLATFORM_ID`, `VB_INTERNAL_URL`, `VB_INTERNAL_TOKEN`, `VB_AGENT_URL`, OAuth client IDs and secrets per allowlisted piece, `SENTRY_DSN`.

Environment (VirtuosoBuild, added): `AUTOMATIONS_JWT_PRIVATE_KEY`, `AUTOMATIONS_JWT_KID`, `VB_INTERNAL_TOKEN`, `AUTOMATIONS_URL`.

Security work:
- Outbound network: confirm what the fork's network setting blocks (private, loopback, link-local and metadata addresses). If it does not cover all of them, add an MIT guard around the HTTP piece and the engine's fetch in `vb/` (DNS check before connect, recheck on redirect).
- Secrets audit: grep run logs, socket events and API answers in staging for a known test secret.
- Load test: 50 workspaces × 5 concurrent webhook-triggered runs for 10 minutes. Record p95 start delay and worker memory.
- Alerts: Sentry for api and worker; a server check on queue depth over 500 for 10 minutes; VirtuosoBuild's spend alarm counts `automation.ai` and `agent.run.*` costs.
- Runbook: deploy, roll back, rotate `VB_INTERNAL_TOKEN`, rotate `AP_ENCRYPTION_KEY` (re-encrypt job), upstream merge steps.

- [ ] **Step 1:** Deploy to the OVH server. Run the isolation suite and the load test against it.
- [ ] **Step 2:** Fix what they find. Record results in `docs/vb/runbook.md`.
- [ ] **Step 3: Commit** (one commit per repo)

```bash
git add -A
git commit -m "chore(vb): OVH deploy, security checks, runbook"
```

---

### Task 17: End-to-end test and the first upstream merge

**Repo:** VirtuosoBuild (`e2e/`) and fork.

**Files:**
- Create: `e2e/tests/automations.spec.ts`, `e2e/helpers/automations.ts`

- [ ] **Step 1: Write the test**

```ts
import { test, expect } from '@playwright/test';
import { signUpAndVerify, setPlan, readInbox, createAppRecord } from '../helpers';

test('a new app record runs a published flow once', async ({ page }) => {
  const email = `auto-${Date.now()}@example.test`;
  await signUpAndVerify(page, email);
  await setPlan(page, 'starter');

  // Same session on the automations subdomain (Review Focus 5).
  await page.goto(process.env.AUTOMATIONS_URL!);
  await expect(page.getByTestId('workspace-switcher')).toContainText('workspace');

  await page.getByRole('link', { name: 'Templates' }).click();
  await page.getByTestId('template-new-lead').getByRole('button', { name: 'Use template' }).click();
  await page.getByTestId('step-vb-app-data').click();
  await page.getByLabel('App').selectOption({ label: 'E2E App' });
  await page.getByLabel('Entity').selectOption('Lead');
  await page.getByTestId('step-vb-email').click();
  await page.getByLabel('To').fill(email);
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('Published')).toBeVisible();

  await createAppRecord(page, { app: 'E2E App', entity: 'Lead', data: { name: 'Ana' } });

  await expect.poll(async () => (await readInbox(page, email)).filter((m) => m.subject.includes('Ana')).length, { timeout: 30_000 }).toBe(1);
  await page.getByRole('link', { name: 'Runs' }).click();
  await expect(page.getByTestId('run-row').first()).toContainText('Succeeded');
});
```

- [ ] **Step 2: Run it**

Run: `pnpm --filter @vb/e2e exec playwright test --trace off automations.spec.ts`
Expected: PASS against staging. If it fails, fix the app code it points at, not the test's expectations.

- [ ] **Step 3: Rehearse an upstream merge.** Run `scripts/vb/sync-upstream.sh` for the newest upstream release, merge `upstream-mit` on a `merge/upstream-<date>` branch, fix conflicts only in seam files, and run the guard, isolation, billing and e2e checks. Write the time it took in `docs/vb/runbook.md`.

- [ ] **Step 4: Commit**

```bash
git add e2e
git commit -m "e2e: app record starts a published automation"
```

---

## Phase exit check

- [ ] Fork CI green on `main`: paid-code guard, build, isolation suite, billing tests, piece check, brand grep.
- [ ] VirtuosoBuild: `pnpm turbo typecheck test build` all green.
- [ ] `pnpm --filter @vb/e2e exec playwright test --trace off automations.spec.ts` passes against staging.
- [ ] Manual: with a real Slack workspace and Google account, build "Order paid → Slack + Google Sheets row" and see both within 10 seconds of a test order.
- [ ] Manual: create an agent with `vb-app-data` `find_records` and `vb-email` `send_email`, ask "Email me the 3 newest leads", and check the transcript shows two tool calls and no secrets.
- [ ] Manual: as a designer (Phase 9), open the automations site and see the "no access" message; as an editor, publish works.
- [ ] Manual: `/admin/economics` in VirtuosoBuild shows `automation.ai` and `agent.run.*` with real cost, and margin stays at or above goal 4 (spec 1.1).
- [ ] Legal: counsel signs off on the product name and brand. The licenses page shows the Activepieces MIT notice.
- [ ] Private beta after Task 16 (about week 7–8). General availability after this check (about week 11–13).
