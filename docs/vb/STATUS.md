# VirtuosoBuild Automations: overnight status

Date: 2026-12-18
Branch: `vb-automations-fork` in `dev-perceptric/virtuoso-build`

## What works

- The fork is Activepieces (MIT). The last upstream commit it took is in `vb/UPSTREAM_BASE`.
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

## Web app on VirtuosoBuild sign-in (2026-12-19, P10 Task 7)

- Set `AP_VB_WEB_URL` (for example `https://virtuosobuild.com`) to turn it on. The API shares it through the `VB_WEB_URL` flag, and the JWKS address defaults to `{AP_VB_WEB_URL}/api/automations/jwks.json`. Without it, the old email sign-in stays.
- On load, the web app gets a token from `{VB_WEB_URL}/api/automations/token` with the VirtuosoBuild cookie. The token is kept in memory only and refreshed one minute before it runs out. Many requests at once share one fetch.
- Signed-out people go to `{VB_WEB_URL}/login?next=<this address>` and come back after signing in. The old sign-in, sign-up and invite pages send people there too.
- A 401 from the API fetches a new token once and retries. A second 401 sends the person to sign in.
- Sockets get a fresh token each time they connect.
- The sidebar shows a workspace switcher in place of the project list. Agency client workspaces are grouped under the agency name. Switching posts to `{VB_WEB_URL}/api/workspaces/switch` and reloads.
- The user menu has "Back to VirtuosoBuild" and "Sign out" (goes to `{VB_WEB_URL}/logout`). The Members tab links to `{VB_WEB_URL}/settings/members`. Platform Admin is hidden.
- New API route: `GET /api/v1/vb/session` returns the user, platform and project for the token. The web app needs these IDs, and the VirtuosoBuild token doesn't carry them.
- Workspace list shape used by the switcher (Task 4 should return this): `{ currentWorkspaceId, workspaces: [{ id, name, role: 'owner' | 'editor', agency: { id, name } | null }] }`.
- The dev issuer now acts as the VirtuosoBuild site: a sign-in page with two test people, cookie session, workspace list, switch, sign-out and CORS for `http://localhost:4200`. Open the web app at `localhost` (not `127.0.0.1`) so the cookie is sent.
- Checked: 10 web tests pass (`npx vitest run test/vb test/lib/api-vb.test.ts` in `packages/web`). In a real browser: sign-in redirect and return, workspace switch, user menu, sign-out, and no token in local or session storage. Screenshots: `docs/vb/screens/05-workspace-switcher.png`, `06-user-menu.png`, `07-dev-sign-in.png`.
- The web app skips the two routes that list across the whole platform (`GET /v1/users` and `GET /v1/mcp-server/reach`) when VirtuosoBuild sign-in is on. The API refuses them for VirtuosoBuild users. MCP access is taken to be the token's own project.
- `GET /v1/project-members?projectId=` is rebuilt in `vb/ce`. It lists the members of one project, with users and roles loaded in batches. It needs `READ_PROJECT_MEMBER`, and a VirtuosoBuild token gets 404 for any other project. The isolation suite covers it (8 tests pass).

## Plan limits and billing (2026-12-19, P10 Task 9)

- Turn it on with `AP_VB_WEB_URL` and `AP_VB_INTERNAL_TOKEN`. The fork calls VirtuosoBuild's internal API at `{AP_VB_WEB_URL}/api/internal/automations/*` with `Authorization: Bearer <token>`. Without both settings, no limits apply. A project counts as a workspace when its `externalId` is set.
- The internal URL must pass the SSRF filter. For a local or private address, add it to `AP_SSRF_ALLOW_LIST`.
- Entitlements are cached in Redis for 60 seconds per workspace. If VirtuosoBuild can't be reached, the request is let through and a warning is logged.
- **Runs:** each production run is counted once through `POST /usage/run` (key: run id). When `runsUsed >= runsPerMonth`, webhooks answer 402 before any run is made, and other run paths create a QUOTA_EXCEEDED run, as Activepieces already does. The run checks now carry the project id.
- **Turning a flow on** checks three things and answers 402 with the code `VB_PLAN_LIMIT` and `params: { limitCode, requiredPlan, limit, usage }`:
  - `automation_flow_limit` when the workspace already has `activeFlows` flows on.
  - `automation_schedule_limit` when a schedule fires more often than `minScheduleMinutes`. Cron schedules are read for their smallest gap.
  - `automation_piece_locked` when a Free workspace uses a paid piece. The paid list is in `vb/billing/piece-tiers.ts` for now. Task 10 moves it to the piece allowlist.
- **Concurrency:** at most `maxConcurrentRuns` (5) production runs at once per workspace. The job broker holds a slot in `vb:running:<projectId>` (15-minute lease). A run with no free slot goes back to the queue for 10 seconds.
- **Retention:** a nightly job (03:17) removes the log file of finished runs older than `retentionDays`. Run rows stay. Paused runs keep their logs. Log slice files are still removed by the normal 30-day cleanup.
- New error code `VB_PLAN_LIMIT` in `@activepieces/core-utils` (version 0.17.1).
- The dev issuer now serves a stand-in internal API (`scripts/vb-internal-api.ts`). Its token is `vb-dev-internal-token` (set `VB_DEV_INTERNAL_TOKEN` to change it). Plans: Acme is Pro, Northwind is Free, Harbor is Starter. `POST /api/internal/automations/dev/plan {workspaceId, plan}` changes a plan. Plan numbers are in `scripts/vb-plan-limits.json`.
- Checked: 8 billing tests pass (`test/vb/billing.test.ts`), and 23 VB tests pass in total. With the hooks turned off, the 4 route tests fail.

## Piece allowlist (2026-12-19, P10 Task 10)

- `vb/pieces-allowlist.json` lists the 161 pieces VirtuosoBuild offers, each pinned to the version in this repo with a tier: 28 core pieces and 133 business apps. 63 are `free` and 98 are `paid`. No AI pieces are on it; AI goes through `vb-ai` (Task 13).
- Free workspaces see only `free` pieces. Paid plans see both. Pieces not on the list are hidden from every list, refuse a direct lookup (404) and are left out of the install registry. Asking for hidden pieces (`includeHidden=true`) does not get around it.
- Testing a step or starting a manual run with a piece off the list, or a paid piece on Free, answers 402 `automation_piece_locked`. Turning a flow on checks the same thing (this replaced the short paid list from Task 9).
- The API loads the list at boot and refuses to start without it. It looks for `vb/pieces-allowlist.json` above the working folder, or at `AP_VB_PIECES_ALLOWLIST`. The Docker image now copies `vb/`.
- `bun scripts/vb/check-pieces.ts` checks that every row exists in `packages/pieces` with the same version, has an MIT license and is outside the paid-license folders. With `--build` it builds every listed piece and loads each one with the network blocked, so a piece that calls out when imported fails the check. The new `VirtuosoBuild checks` workflow runs it with `--build` and the paid-code guard on every push to this branch.
- Before launch: many listed pieces sign in with OAuth. Each needs our own OAuth app (client ID and secret in the environment, `AP_CLOUD_AUTH_ENABLED=false`). A piece we have no OAuth app for should be taken off the list. The runtime checks piece names only. The pinned versions are held by the CI check.
- `--build` run here: all 161 pieces build and none makes a network call when loaded (about 4 minutes to build, 2 to check).
- Checked: 6 allowlist tests pass (`test/vb/pieces.test.ts`), and 29 VB tests pass in total. With the seams turned off, 4 of the 6 fail.

## VirtuosoBuild pieces (2026-12-19, P10 Task 12)

- Four pieces live in `packages/pieces/custom`, all MIT and on the allowlist as `free`:
  - **App Data** (`vb-app-data`): triggers `record_created`, `record_updated`, `record_deleted` (pick an app and a data type); actions `create_record`, `update_record`, `find_records`, `get_record`, `delete_record`.
  - **Store & Bookings** (`vb-commerce`): triggers `order_paid`, `order_refunded`, `order_shipped`, `booking_created`, `booking_canceled`; actions `get_order`, `get_booking`.
  - **Site Forms** (`vb-forms`): trigger `form_submitted` (pick a site and a form).
  - **Sites** (`vb-site`): triggers `site_published`, `deploy_failed`; action `get_site_stats` (30 days).
- Shared code is in `vb-common` (`@activepieces/vb-pieces-common`): the client, the signature check, the dropdowns and one webhook trigger builder.
- Pieces never hold `VB_INTERNAL_TOKEN`. They call the fork at `/v1/vb/automations/*` with their engine token. That route (engine tokens only) finds the workspace from the engine's project and forwards to VirtuosoBuild with the internal token. Only the routes listed in `vb/pieces/automations-proxy.ts` go through; anything else is 404. Any `flowId` or `causedByFlowId` must be a flow in the same project (else 403), and the server replaces the trigger's `webhookUrl` with that flow's own webhook URL. A project with no workspace gets 503 `vb_not_connected`.
- Triggers register on enable, store `{ id, secret }`, and unregister on disable. A run only starts when `X-VB-Timestamp` and `X-VB-Signature` (hex HMAC-SHA256 of `timestamp.rawBody`) match and the timestamp is within 5 minutes. The event's `kind` must match the trigger.
- Write actions send `causedByFlowId` so VirtuosoBuild can skip events a flow caused itself.

### Contract VirtuosoBuild must serve (Tasks 8 and 11)

All under `/api/internal/automations/workspaces/:wid/`, with `Authorization: Bearer VB_INTERNAL_TOKEN`:

| Method | Path | Answer |
|---|---|---|
| GET | `projects?kind=app\|site` | `{ data: [{ id, name, kind }] }` |
| GET | `projects/:project/entities` | `{ data: [{ name, label }] }` |
| GET | `projects/:project/forms` | `{ data: [{ name, label }] }` |
| GET | `samples?kind&projectId&entity&form&limit` | `{ data: [eventData] }` |
| POST | `triggers` `{ kind, flowId, webhookUrl, projectId?, entity?, form? }` | `201 { id, secret }` |
| DELETE | `triggers/:id` | `{ deleted }` |
| GET / POST | `projects/:project/entities/:entity/records` (`field`, `value`, `limit`; body `{ data, causedByFlowId }`) | `{ data: [record] }` / `201 record` |
| GET / POST / DELETE | `projects/:project/entities/:entity/records/:id` (delete takes `causedByFlowId` in the query) | `record` / `record` / `{ deleted }` |
| GET | `orders/:id`, `bookings/:id` | the order or booking |
| GET | `sites/:project/stats?days=30` | `{ siteId, days, views, visitors }` |

Events are POSTed to the subscription's `webhookUrl` as `{ event: { id, kind, occurredAt, data } }`, signed as above. Kinds: `record.created|updated|deleted`, `order.paid|refunded|shipped`, `booking.created|canceled`, `form.submitted`, `site.published|deploy_failed`. The stand-in (`scripts/vb-internal-workspace-data.ts`) serves all of this with sample data and can `emit` signed events.

- Shipping: the image build runs `bun scripts/vb/pack-pieces.ts`. It builds the VB pieces, bundles each one into a self-contained tarball and writes `vb/piece-bundles/manifest.json` with their metadata. At boot the API registers any packed piece that is missing from `piece_metadata` (as an official piece) and serves its tarball from disk when the engine asks for it. The cloud piece sync skips them, so it never deletes them. Locally, run the same script once, or keep using `AP_DEV_PIECES`.
- Checked: 23 piece tests pass (`npx vitest run` in each `packages/pieces/custom/vb-*`), 6 proxy tests pass (`test/vb/automations-proxy.test.ts`), 35 VB API tests pass in total, the allowlist check passes with 165 pieces. CI now also runs the piece tests and the pack script. 4 more API tests cover the packed pieces (`test/vb/builtin-pieces.test.ts`): they are registered at boot, registering again adds nothing, the engine gets the exact tarball, and other pieces still redirect to the normal download. A packed tarball installs with `bun install` and loads. A full Docker build was not run here (no Docker daemon in this session).

## Email, social and AI pieces (2026-12-19, P10 Task 13, fork side)

- Three more pieces in `packages/pieces/custom`, free on the allowlist and packed into the image like the others:
  - **Workspace Email** (`vb-email`): `send_email` (to, subject, message).
  - **Social Drafts** (`vb-social`): `draft_post` (text, channels from the workspace, image URL). It only ever makes drafts. The fork also forces `status: 'draft'` before forwarding, whatever the piece sends.
  - **VirtuosoBuild AI** (`vb-ai`): `generate_text`, `extract_fields`, `classify`, each with a Fast or Smart model choice. `run_agent` was added in Task 14.
- They go through the same engine-token proxy. New routes: `POST email/send`, `GET social/channels`, `POST social/drafts`, `POST ai/generate`, `POST ai/extract`, `POST ai/classify`.
- Errors from VirtuosoBuild reach the flow as a `VbError` with the VB `code` and message, for example `recipient_not_allowed` or `insufficient_credits`.
- The pack script now checks each piece's metadata against the piece schema, so a bad piece fails the build and CI instead of the API boot.

### Contract VirtuosoBuild must serve (adds to the Task 12 table)

| Method | Path | Rules | Answer |
|---|---|---|---|
| POST | `email/send` `{ to, subject, html, causedByFlowId }` | Send from `EMAIL_FROM` with the workspace name. `to` must be a member, the owner, or on the workspace list (max 20). 100 per workspace per day. | `{ id }`; `403 recipient_not_allowed`; `429 email_daily_limit` |
| GET | `social/channels` | | `{ data: [{ id, name, network }] }` |
| POST | `social/drafts` `{ text, channels, imageUrl?, status: 'draft' }` | Capybaroar draft only. Never publish. | `201 { id, status: 'draft', channels, text }` |
| POST | `ai/generate` `{ prompt, instructions?, tier }` | `chargeAction('automation.ai')` (1 credit), then the model. Refund on a model error. Smart needs `smart` in `aiTiers`. | `{ text, creditsUsed, creditsLeft }` |
| POST | `ai/extract` `{ text, fields: [{ name, description? }], tier }` | same | `{ fields: { name: value } }` + credits |
| POST | `ai/classify` `{ text, categories: [string], tier }` | same | `{ category }` + credits |

AI errors: `402 insufficient_credits`, `402 ai_tier_locked`, `502 ai_model_error` (credit refunded). The stand-in (`scripts/vb-internal-actions.ts`) follows all of these rules.

- Not done: the VirtuosoBuild side of Task 13 (the real routes in `apps/web`, Resend, Capybaroar, `ModelClient`, the economics page). The VirtuosoBuild app is not in the repo yet.
- Checked: 9 new piece tests pass (email 2, social 2, AI 5), plus 5 new proxy tests: generate charges 1 credit and returns text, a model error refunds the credit, no credits and Smart on Free answer 402, an email to a stranger is refused with `recipient_not_allowed`, and a post is always a draft. 44 VB API tests pass in total. The allowlist check passes with 168 pieces, and all 7 pieces pack and pass the schema check.

## Agents (2026-12-19, P10 Task 14, fork side)

- Agents are our own code. Nothing comes from the Activepieces paid agent runtime.
- Two new tables, added by a new migration after the baseline: `vb_agent` (name, description, instructions, model `fast | smart`, tools, output fields, max steps 1–25, avatar seed) and `vb_agent_run` (source `chat | flow`, flow run and waitpoint, prompt, status, transcript, output, error, tool call count).
- Server code is in `packages/server/api/src/app/vb/agents`:
  - `agent-tools.ts` turns each piece action into a strict JSON-schema tool named `<piece>__<action>`. Props set in `fixed` and connection props are left out. A `finish` tool carries the output fields. Tool results are censored: secret-looking keys become `[redacted]` and long values are cut.
  - `agent.service.ts` saves agents and runs, checks the plan's agent count (`402 automation_agent_limit`), starts a run without waiting, and saves the answer in one write. It runs each tool call through the normal action-run path with the fixed values merged in. Step counting is a single conditional update, so an agent can never go past its max steps.
  - `agent.controller.ts` at `/v1/vb/agents`: user routes for list, create, get, update, delete, run history and chat runs (project permissions `READ_AGENT` / `WRITE_AGENT`), engine routes for the flow step (`GET engine/agents`, `POST engine/runs`, which checks the flow run belongs to the project), and `POST tool-call` for the agent service.
- The agent service URL is the new `AP_VB_AGENT_URL`. Without it (or without `AP_VB_INTERNAL_TOKEN`) agent runs answer `503 vb_agents_not_connected`. The rest of the app works as before.
- Tool calls from the agent service must be signed: `x-vb-timestamp` and `x-vb-signature`, hex HMAC-SHA256 of `${timestamp}.${rawBody}` with `VB_INTERNAL_TOKEN`, at most 300 seconds old. Anything else gets `401 invalid_signature`.
- **Run Agent** in `vb-ai` (`run_agent`): pick an agent and write the task. The step starts the run, then pauses on a webhook waitpoint. When the run ends, the fork resumes the waitpoint with `{ status, output, error, runId }`, so later steps read `{{step_3.output.priority}}`.
- Web pages (shown when VirtuosoBuild sign-in is on, in `packages/web/src/vb/agents`): the agents list (search, workspace filter, count, two cards per row with an 8×8 pixel robot from the seed, "Ran 4 min ago" or "Never run", up to 4 piece icons and "+N"), the new and edit form (tools picker with "Reads" or "Writes" tags, "Let the agent decide" or "Set a value" per prop, a required connection, up to 12 output fields, max steps), and the agent page (chat with collapsible tool calls, settings and run history).
- The stand-in agent service is `scripts/vb-agent-service.ts`, served by the stand-in internal API at `/automations/runs`. It charges `agent.run.fast` (1 credit) or `agent.run.smart` (3), runs a scripted loop from the prompt (`tool <name> <json>`, `set <field>=<value>`, `[fail]`, `[loop]`), calls back to the fork with signed tool calls, stops at max steps with `failed`, and refunds when the run fails before any output.

### Contract the VirtuosoBuild agent service must serve

| Method | Path | Body | Answer |
|---|---|---|---|
| POST | `/automations/runs` (Bearer internal token) | `{ runId, workspaceId, agent: { id, name, instructions, tier, maxSteps, outputFields }, prompt, tools: [{ name, description, inputSchema }], callbackUrl }` | `{ status: 'succeeded' \| 'failed', transcript, output, error?, usage: { credits, steps } }`; `402 insufficient_credits`; `402 ai_tier_locked` |
| POST | `callbackUrl` (signed, see above) | `{ runId, tool, input }` | `{ ok, output }` (censored) |

Transcript entries: `{ type: 'text', text }` and `{ type: 'tool_call', tool, input, output, ok }`. The fork adds the user prompt itself.

- Not done: the VirtuosoBuild side of Task 14 (`apps/agent` with the real Claude loop and `apps/web` routes). The VirtuosoBuild app is not in the repo yet. The tools picker does not yet check plan piece tiers when saving an agent; a locked piece fails at run time.
- Checked: 11 new API tests pass (tool specs leave out fixed and connection props, the censor, a bad signature is refused, a chat run with fixed values and a censored transcript, max steps, refund on a model error, the Free plan's one-agent limit, another workspace cannot read an agent, a flow run resumes its waitpoint with the output, a flow run from another project is refused, the engine agent list). 4 new piece tests for `run_agent` (pause on a waitpoint, resume with the output, the agent dropdown). 5 new web tests ("Ran 4 min ago", "Never run", "+2" for 6 pieces, same seed same avatar). 55 VB API tests pass in total.

## Brand, licenses, templates and dashboard entry (2026-12-19, P10 Task 15, fork side)

- The product name in the UI is "VirtuosoBuild Automations": page title, favicon and app icons (the VirtuosoBuild V mark), theme name, OAuth client name, MCP server name and the "Powered by" badge. Help links go to `https://docs.virtuosobuild.com/automations/*`, sales to `https://virtuosobuild.com/contact`, support mail to `support@virtuosobuild.com`. All 11 locales say VirtuosoBuild.
- Brand check: `bun scripts/vb/check-brand.ts` scans `packages/web/src`, `index.html`, `vite.config.mts` and every locale. It allows only package names, internal identifiers and the licenses page. CI runs it.
- Licenses page at `/licenses` (Help & Feedback → Licenses). It shows the fork notice, the Activepieces MIT license (a test keeps it the same as `LICENSES/activepieces-MIT.txt`) and the third-party licenses. `scripts/vb/third-party-licenses.ts` writes `public/vb/third-party-licenses.json` at build time from the web app's dependencies (107 today). The web `build` script runs it first.
- Emails: `vbEmailBrand` (`src/app/vb/brand/email-brand.ts`) fills the MIT email templates with the VirtuosoBuild name, a full PNG logo URL (`/vb/full-logo.png`), colors, support link and footer. A test renders all 11 templates and checks for the logo, the brand tint, no "Activepieces" and no unfilled `{{`. Email delivery in CE is still a stub.
- Boot banner reads "VirtuosoBuild Automations". The API docs point to `automations.virtuosobuild.com` and `docs.virtuosobuild.com/automations`.
- Templates: 10 official templates as JSON in `vb/templates/` (new lead → Slack + email; AI lead triage with an agent and a router; order paid → thank-you email + Google Sheets row; booking → Slack + calendar event; booking reminder 24 hours before; weekly AI summary email; new record → AI social draft; form → AI reply draft → approval → send; deploy failed → Slack; webhook → save record → respond). They are checked by the MIT template validator and saved at boot as official templates with fixed ids, so the Templates page lists them. The fork no longer fetches templates or sends template telemetry to Activepieces.
- Dashboard entry: VirtuosoBuild opens `automations.virtuosobuild.com/?workspace=<wid>`. At sign-in the fork switches to that workspace (`POST /api/workspaces/switch`), then removes the parameter from the address. "Back to VirtuosoBuild" links to `<VB_WEB_URL>/?workspace=<current wid>`.
- Task 14 web code now follows the web rules: tests moved to `packages/web/test/vb`, literal translation keys ("Ran {ago} ago", plural agent count, run status), and the agent form starts from a keyed component in place of an effect.
- Not done: the VirtuosoBuild side (dashboard "Automations" item, project "Automations" tab, "New automation" button). The VirtuosoBuild app is not in the repo yet. The brand review by hand at 1440 px and 390 px was not done here.
- Checked: brand check passes, 5 script tests (`bun test scripts/vb`), 12 email brand tests, 14 template tests (each of the 10 imports with no validation errors; every step's piece is in the allowlist at the same version, the step exists, there are no unknown inputs, only workspace-picked props are left empty, and connection steps use `{{connections['…']}}`; listed as official; seeding twice keeps 10; categories), 18 web tests. 81 VB API tests pass in total.

## Hosting, security and operations (2026-12-19, P10 Task 16, fork side)

- Hosting: the shared OVH server, set up like RiseLocale. `deploy/ovh/` holds the Compose stack (app behind the shared Traefik at `automations.virtuosobuild.com`, 2 workers with 2 jobs each, Postgres 16, Redis, daily `pg_dump` kept 7 days), `settings.env` (`AP_NETWORK_MODE=STRICT`, telemetry off, piece sync on (piece list from the Activepieces catalog; it was off at first, which left the piece list empty), cloud auth on, `SANDBOX_CODE_ONLY`) and `deploy.sh` (makes secrets once on the server). `.github/workflows/vb-deploy-ovh.yml` builds the image to GHCR and deploys over SSH, run by hand. `scripts/vb/ovh-deploy.test.ts` keeps the settings from drifting.
- Network guard fix: the engine's socket guard missed raw-IP connects from `http.get` and `net.connect`, so the cloud metadata address was reachable with STRICT on. Fixed with two `VB-SEAM` lines in `socket-connect-guard.ts`. 25 new tests in `packages/server/engine/test/vb/network-guard.test.ts`.
- Worker errors go to Sentry when the app sends a DSN (`packages/server/worker/src/lib/vb/error-reporting.ts`).
- Secrets audit test (`test/vb/secrets.test.ts`): a known secret stays out of API answers and logs, and only an engine token for the same project can read it.
- Key rotation: `scripts/vb-rotate-encryption-key.ts` re-encrypts every encrypted column with a new `AP_ENCRYPTION_KEY` in one transaction, with a dry run first. Tested with PGlite and on a local Postgres.
- Load test script: `scripts/vb-load-test.ts`. A local smoke run works end to end.
- `docs/vb/runbook.md`: deploy, roll back, token and key rotation, upstream merge, alerts, and the results above.
- The dev issuer takes `VB_DEV_DEFAULT_PLAN`. The api `scripts/` folder is now linted and type-checked with the spec config.
- CI also runs the engine network tests and the worker tests.
- Not done: the first deploy to OVH (needs the `automations.virtuosobuild.com` DNS record and the `OVH_SSH_KEY` repo secret), and with it the isolation suite and the 50 × 5 × 10 minute load test on the server. The VirtuosoBuild side (`AUTOMATIONS_JWT_PRIVATE_KEY`, `AUTOMATIONS_JWT_KID`, `VB_INTERNAL_TOKEN`, `AUTOMATIONS_URL`) waits for the VirtuosoBuild app. Alerts are written down and not set up yet.

## End-to-end test and upstream sync (2026-12-19, P10 Task 17, fork side)

- `scripts/vb/e2e/automations.e2e.ts`: a new app record starts a published automation once. It passes against a local stack with the dev issuer, app, worker and web app (about 15 seconds).
- The stand-in now has `POST dev/records` (adds a record and sends `record.created` to subscribed flows) and `GET dev/emails/:workspaceId` (the sent-email inbox).
- `scripts/vb/sync-upstream.sh` brings in upstream MIT changes since `vb/UPSTREAM_BASE` as a 3-way patch on a dated branch, leaving out the paid folders. The fork has no shared git history with upstream, so a plain merge does not work.
- Rehearsal: synced upstream `main` from `c90c4de2` to `d37c0ab4` (2 commits). No conflicts, all vb tests and the end-to-end test passed. Steps and times are in `docs/vb/runbook.md`.
- Not done: the run against the OVH server (waits for the first deploy) and the VirtuosoBuild-side end-to-end test (waits for the VB app).

## P10 phase exit check (2026-12-19, fork side)

| Item | Result |
| --- | --- |
| Fork CI green: paid-code guard, build, isolation suite, billing tests, piece check, brand grep | Green in CI (run 50464121305, 14 minutes). CI now also runs the API vb suite (isolation, billing, pieces, templates, agents, secrets) and the full build. The first runs found two stale `google-calendar` pins left by the upstream sync; both are fixed and a script test now checks template pins. |
| VirtuosoBuild `pnpm turbo typecheck test build` | Blocked: no VirtuosoBuild app yet. |
| e2e passes against staging | Passes locally against the stand-ins (3 tests). Staging run waits for the first OVH deploy. |
| Real Slack + Google Sheets order flow | Needs your Slack workspace and Google account. Not done. |
| Agent "Email me the 3 newest leads": two tool calls, no secrets | New API test passes: find records, then send email, and the transcript holds no secret. A run with a real model waits for the VirtuosoBuild agent service. |
| Designer sees "no access", editor can publish | Done. A 403 from VirtuosoBuild now shows a "You do not have access to automations" page. The dev sign-in page has a designer user (`dana@acme.test`). Both cases are in the e2e test. |
| `/admin/economics` margins | Blocked: VirtuosoBuild app. |
| Legal sign-off on name and brand | Needs counsel. The licenses page shows the Activepieces MIT notice. |
| Private beta, general availability | Waits for the items above. |

## Standalone product (2026-12-19)

The fork is now the whole VirtuosoBuild product. It runs on its own, with no separate VirtuosoBuild app. The plans for that app (P0 to P9) are dropped.

- Sign-up and sign-in are Activepieces' own pages. `AP_ALLOW_OPEN_SIGN_UP=true` lets anyone sign up. Each user gets a private "Personal Project".
- When `AP_VB_WEB_URL` is empty, every piece in the Activepieces catalog is open, the same as a normal Activepieces install, except the ones that need the VirtuosoBuild app (`@activepieces/piece-vb-*`). The 168-piece allowlist and its tiers only apply when the VirtuosoBuild app is connected.
- OVH runs with `AP_CLOUD_AUTH_ENABLED=true`, so Gmail, Slack and other OAuth apps connect in one click through Activepieces' shared OAuth apps. Their consent screens say "Activepieces".
- The product name is "VirtuosoBuild" everywhere (was "VirtuosoBuild Automations").
- The 10 official templates now use common pieces: Typeform, Gmail, Google Sheets, Stripe, Google Calendar, schedule, HTTP, RSS, Discord, approval, webhook and Slack. Seeding removes official templates that are no longer shipped.
- The OVH deploy settings drop `AP_VB_WEB_URL` and `AP_VB_JWKS_URL` and turn on open sign-up.
- The VirtuosoBuild sign-in code stays in the fork. Setting `AP_VB_WEB_URL` turns it back on.
- New end-to-end test `scripts/vb/e2e/standalone.e2e.ts`: sign-up gives a private project, VB-only pieces are hidden, and a published webhook flow answers its caller. 3/3 pass locally.

## Agents engine (2026-12-19)

- Our own agent loop runs inside the API (`packages/server/api/src/app/vb/agents/agent-loop.ts`). It uses the AI SDK and the platform's own AI provider and model tiers. It is used when `AP_VB_AGENT_URL` is empty.
- An agent picks the platform's Fast tier for `fast`, and the default tier for `smart` or when there is no Fast tier.
- The Agents page and nav item show in standalone for anyone with the read agent permission. The stock Activepieces agents page is no longer routed, because its backend is paid code.
- The VirtuosoBuild AI piece (Write text, Pull out fields, Sort into a category, Run agent) shows in standalone. Its text steps run on the platform's AI provider through `vb/ai/local-ai.ts` when the VirtuosoBuild app is not connected.
- Standalone now offers every piece for install, except the VirtuosoBuild-only ones.
- Setup: a platform admin adds an AI provider and a model tier under Platform Admin, AI. Without one, a run fails with `no_ai_provider`.
- Checked on 2026-12-19 with Gemini: the request reached Google, which refused it because the test key had no prepaid credits left.

## Chat, MCP and homepage (2026-12-19)

- **Chat** (`/chat`, `packages/server/api/src/app/vb/chat`, `packages/web/src/vb/chat`): one chat box for the whole company. It runs on the platform's default AI tier and uses the MIT in-app chat tools from `mcp/tools` (find apps, list connections, run an app action, list flows and runs, find table records, build a flow) plus saved agents. Conversations are saved per user and project in `vb_chat_conversation`.
- Chat asks the user to confirm before it sends, creates, changes or deletes something, through its instructions. There is no hard approval step yet.
- **Cards** (2026-12-30): when something is needed to build an automation, it shows up inside the conversation. A login card connects an app or picks a team login, a questions card collects choices (its options can come live from a connected app), and an automation card shows the steps, what is missing, and buttons to test it and turn it on. The model asks for the first two with `vb_ask_to_connect` and `vb_ask_questions`. The automation card appears by itself after a build or a change, so it does not depend on the model. Cards live in `vb_chat_message.cards`. They are not offered in Slack or through `vb_ask`. The automation card uses `/v1/vb/chat/automations/:id` (`chat-automations.ts`).
- **Outside MCP servers**: each project can add MCP servers (https only) under Chat, Outside tools. Tokens are encrypted. Calls go through the SSRF-safe HTTP client.
- **Chat as MCP**: each project's MCP server now also offers `vb_ask`, `vb_list_agents`, `vb_start_agent_run` and `vb_get_agent_run`, so Claude, ChatGPT or Cursor can use Chat and agents.
- **Limited MCP server** (2026-12-30): `/mcp/connect` has 25 renamed tools for Claude's public directory. It looks things up, builds drafts and manages table records, and never runs or publishes anything. See `docs/vb/claude-directory.md`.
- **Homepage**: static site in `deploy/ovh/site`, served by the `site` nginx service for `virtuosobuild.com` and `www.virtuosobuild.com`. It needs DNS A records for both names pointing at 149.56.19.140. Watercolor paintings go in `deploy/ovh/site/assets/art` (see its README).

## Company spaces, teams and Better Auth (2026-12-22)

Built and tested, both off until the steps in the runbook are followed.

- **Company spaces** (`AP_VB_COMPANY_SPACES`, `packages/server/api/src/app/vb/companies`): each sign-up gets a private company. Coworkers join by invitation, projects have members and roles, and people can switch between companies.
- **Moving existing users** (`packages/server/api/scripts/vb-move-users.ts`): dry run by default.
- **Better Auth** (`AP_VB_BETTER_AUTH`, `packages/server/api/src/app/vb/auth/better-auth`): password, two-step login, Google and password reset. The app still uses its own token after sign-in.
- Password reset emails need the SMTP work on `claude/email-sender`.

## Template library (2027-01-02)

238 new official templates in `vb/templates/`, one per use case, next to the 15 that were there. New categories: E-commerce, HR, Product, Content, Local services and Personal.

- Each template fills in the messages, AI instructions, checks and field references. People still connect their accounts and pick things like a channel, a sheet or a board.
- AI text that goes to a customer is saved as a Gmail draft or waits for approval first.
- Checked: the template test on all 253 (piece, version, step, inputs and connections), and every computed value evaluated against the sample data of each app.
- Not checked: no template has run with real accounts yet.

## Not done yet

- A hard approval step for risky Chat actions, and permission-aware answers.
- Real watercolor paintings for the homepage.
- Paid plans are built (`AP_VB_PAID_PLANS`, `packages/server/api/src/app/vb/billing/plans`, `packages/web/src/vb/plans`) and off until the steps in the runbook are followed. Sales tax is not added yet.
- Email for password reset and invitations is built, and turns on once the `AP_SMTP_*` values are in `vb.env` on OVH (see the runbook). New sign-ups do not have to confirm their email yet.
- The vector tables (knowledge base, tool search) need pgvector. They are made at boot only when pgvector is installed.
- P10 Task 4, Task 8 and Task 11 are still open: VB app token routes, the real internal API and VB events. The VirtuosoBuild sides of Tasks 13 and 14 wait for the VirtuosoBuild app.
- Upstream tests for removed features were deleted. The remaining test suites were not run.

## Run it locally

```bash
export AP_DB_TYPE=POSTGRES AP_POSTGRES_URL=postgres://postgres:postgres@localhost:5432/vb_dev \
  AP_REDIS_URL=redis://localhost:6379 AP_QUEUE_MODE=REDIS AP_EDITION=ce \
  AP_ENCRYPTION_KEY=0123456789abcdef0123456789abcdef AP_LISTEN_HOST=0.0.0.0 \
  AP_DEV_PIECES="webhook,http,delay,data-mapper"
```

Then start the API (`packages/server/api/src/bootstrap.ts`), the worker (`packages/server/worker/src/bootstrap.ts`, with `AP_EXECUTION_MODE=UNSANDBOXED`) and the web app (`npx vite` in `packages/web`). The dev seed user is `dev@ap.com` with password `12345678`.
