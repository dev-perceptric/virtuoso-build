# VirtuosoBuild Automations: overnight status

Date: 2026-12-18
Branch: `vb-automations-fork` in `dev-perceptric/virtuoso-build`

## What works

- The fork is Activepieces (MIT) at upstream commit `c90c4de2`.
- All paid-license code is gone: `packages/ee/` and `packages/server/api/src/app/ee/`. It was deleted without being read.
- `scripts/vb/check-no-ee.sh` fails if paid code or imports of it come back. It passes now.
- `LICENSES/activepieces-MIT.txt` and `NOTICE` keep the MIT credit.
- The API compiles with zero TypeScript errors.
- The API boots on Postgres and Redis (`AP_EDITION=ce`).
- The worker connects and runs flows.
- Test: a webhook flow (Catch Webhook → Return Response) was created, published and called. It returned JSON, and the run shows `SUCCEEDED`.
- The web app builds with Vite and loads against the local API.
- Sign-in, the flow list and the flow builder all work.

## New code

All new server code lives in `packages/server/api/src/app/vb/`.

- `vb/ce/` replaces each paid module that the MIT code imported.
- These are real:
  - project members and roles, using the `project_member` and `project_role` tables
  - the platform plan, with open-source limits
  - RBAC checks
  - project routes (`/v1/projects` list, get, create, update, delete)
  - `/v1/project-members/role`
  - `/v1/personal-projects`
  - `/v1/users/me`, `/v1/users/me/name` and `/v1/users/:id`
- These are stubbed or turned off:
  - agents and chat (they return FEATURE_DISABLED)
  - alerts, audit log, git sync, secret managers (values pass through), SSO, embed subdomains, concurrency pools, piece sets, platform templates, managed AI keys and API keys
  - email (it only logs)
- Database: the old migration chain used paid migrations, so it was replaced with one baseline migration: `database/migration/postgres/vb/1900000000000-VbBaseline.ts`.
  - The baseline was made by running TypeORM synchronize on the current entities.
  - `packages/server/api/scripts/vb-generate-baseline.ts` makes it again.

## Look

- Brand color is `#006399` (`#2893CC` in dark mode). Text ink is `#111315`.
- Primary buttons are black.
- Headings use Inter Tight (OFL font, self-hosted). Body text uses Inter.
- The VB logo and wordmark replace the Activepieces ones.
- "Activepieces" was replaced with "VirtuosoBuild" in UI text, every locale file, the page title, the API docs title and the default theme.
- Screenshots are in `docs/vb/screens/`.

## Paid pages hidden (2026-12-19)

- The platform admin menu leaves out every item the plan locks: roles, global connections, piece sets, templates, SSO, secret managers, audit logs, event streaming, API keys, embedding, worker groups, billing and usage.
- A direct link to a locked page sends the user to Projects.
- Project settings hide the Pieces and Environment tabs. The flow menu hides Push to Git. The settings gear hides when no tab is left.
- Screenshot: `docs/vb/screens/04-platform-admin.png`.

## Sign-in with VirtuosoBuild tokens (2026-12-19, P10 Task 5)

- The API accepts a VirtuosoBuild token: an EdDSA JWT from `vb-web` for `vb-automations`, checked against the JWKS at `AP_VB_JWKS_URL`.
- The first call makes the user (matched by `sub`), the project (matched by `wid`) and the membership. Owners get Admin. Editors get Editor. A new workspace name renames the project.
- A lock per workspace stops two first calls from making two projects. The result is cached in Redis for 5 minutes.
- API keys (`sk-...`) are refused.
- `AP_VB_AUTH_MODE` is `mixed` by default, so the old email sign-in still works until the web app moves to VB tokens (Task 7). `vb_only` refuses old user tokens. Engine and worker tokens always work.
- `AP_VB_PLATFORM_ID` picks the platform. Without it, the oldest platform is used.
- The JWKS fetch uses `jose` directly with the admin-set URL. It does not go through `safeHttp`.
- Test issuer: `npx tsx packages/server/api/scripts/vb-dev-issuer.ts` (port 4300). It serves `/api/automations/jwks.json` and `/api/automations/token?sub=&wid=&wname=&email=&name=&role=`. Keys go in `dev/vb-keys/` (git-ignored).
- Checked: 7 unit tests pass (`npx vitest run test/unit/vb` in `packages/server/api`). End to end: three parallel first calls made one project, rename worked, editor role set, tampered token and API key got 401, old token works in `mixed` and gets 401 in `vb_only`.
- Task 4 (the token routes in the VirtuosoBuild app) waits until that app exists. The dev issuer stands in for it.

## Per-workspace permissions (2026-12-19, P10 Task 6)

- A VirtuosoBuild token works only on the project for its workspace. Any other project ID gives 404, even when the same person belongs to that workspace too.
- The token's `per` list sets what the person can do:
  - `automations:read`: read flows, runs, tables, connections, agents.
  - `automations:write`: change flows, tables, connections, agents; test steps.
  - `automations:publish`: publish, turn flows on or off, and delete anything.
  - `workspace:admin`: project settings, members, alerts.
- The project list shows only the token's project.
- Sockets take the VirtuosoBuild token, join only the token's project, and close when the token runs out.
- Isolation suite: `packages/server/api/test/vb/isolation.test.ts`. It sends workspace B IDs to every route as a person who belongs to both workspaces and checks that no answer holds B data. It also checks 404s, the publish and admin limits, and sockets. Run it with `AP_EDITION=ce` after loading `.env.tests`: 7 tests pass. With the new checks removed, 5 fail.
- The upstream test helpers import removed paid code, so the suite has its own setup.

## Not done yet

- Email logos use relative paths (`/vb/logo.svg`). Emails need full URLs.
- The sign-in page background still shows a sample chat screen with "Acme Inc".
- The vector tables (knowledge base, tool search) need pgvector. They are made at boot only when pgvector is installed.
- P10 Task 4 and Tasks 7–14 are still open: VB app token routes, web app on VB tokens, plan limits and billing, piece allowlist, VB pieces and agents.
- Upstream tests for removed features were deleted. The remaining test suites were not run.

## Run it locally

```bash
export AP_DB_TYPE=POSTGRES AP_POSTGRES_URL=postgres://postgres:postgres@localhost:5432/vb_dev \
  AP_REDIS_URL=redis://localhost:6379 AP_QUEUE_MODE=REDIS AP_EDITION=ce \
  AP_ENCRYPTION_KEY=0123456789abcdef0123456789abcdef AP_LISTEN_HOST=0.0.0.0 \
  AP_DEV_PIECES="webhook,http,delay,data-mapper"
```

Then start the API (`packages/server/api/src/bootstrap.ts`), the worker (`packages/server/worker/src/bootstrap.ts`, with `AP_EXECUTION_MODE=UNSANDBOXED`) and the web app (`npx vite` in `packages/web`). The dev seed user is `dev@ap.com` with password `12345678`.
