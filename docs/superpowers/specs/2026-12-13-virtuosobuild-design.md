# VirtuosoBuild — Product and System Design Spec

**Date:** 2026-12-13
**Status:** Draft for review
**Product domain:** `virtuosobuild.com`
**Repo:** `github.com/dev-perceptric/virtuoso-build`

This spec is the single source of truth for every phase plan in `docs/superpowers/plans/`. Plans use the names, tables, routes and signatures defined here. If a plan needs a new shared name, it adds it to this spec first.

---

## 1. What we are building

VirtuosoBuild is an AI website and app builder. A user types what they want. An AI agent writes a real React project. The user sees a live preview, edits by chatting or by clicking on the page, and publishes to the web in one click. Apps get a built-in backend (login, database, file storage, AI and email calls) with no setup.

We take the best moves from two leaders:

| From Base44 | From Framer |
|---|---|
| Small free credit cap that runs out fast | Custom domain is the main paywall |
| Backend built in (auth, database, storage) | "Made with" badge on free sites |
| Credits are the main plan ladder | Add-ons for extra editors (later) |
| Code export held for higher plans | Template gallery that brings in traffic |
| Cheap model for cheap tiers to protect margin | Click-to-edit visual editor |

Every site starts from the user's brand: style preset, colors, fonts and logo (Phase 1.5, section 26). From Phase 6 on, VirtuosoBuild also runs the business around the site: brand, blog, SEO and AI search, launch posts, a growth agent, A/B tests, store, bookings, payments, a business account, company formation and an agency mode. Section 25 covers these.

### 1.1 Goals

1. A new user gets from signup to a working, published site in under 10 minutes.
2. Free users cost us less than $0.75 per month each, worst case.
3. Free hosting cannot be used for phishing at scale.
4. Gross margin on paid plans stays above 55% at full credit use on the default model.
5. Every generated project is a real Vite + React project that runs locally after export.

### 1.2 Non-goals (for now)

- Native mobile app output.
- Server-side code written by the AI (user apps are static front ends plus our data API).
- Real-time multiplayer editing.
- A public plugin marketplace.
- An MCP server for outside agents (listed under Later, section 19).
- Separate dev and live databases for user apps (one shared data set per app in v1).

---

## 2. Decisions (confirm before Phase 0 starts)

Each decision has a default the plans assume. Change a default here and the plans follow.

| ID | Decision | Default | Other options |
|---|---|---|---|
| D1 | Domain for user sites (kept apart from our main domain) | `vbsite.app` (open at Hostinger on 2026-12-13) | `virtuososite.app`, `madewithvirtuoso.com` |
| D2 | Language | TypeScript everywhere, `strict: true` | — |
| D3 | Repo layout | pnpm workspaces + Turborepo monorepo | Polyrepo |
| D4 | Web framework | Next.js 16 (App Router) | Remix, plain Vite SPA |
| D5 | Backend services | Hono on Node 24 | Fastify |
| D6 | Database | Postgres 17 in a container on our OVH server, Drizzle ORM | Supabase, Neon |
| D7 | Cache, rate limits, run event streams | Redis 7 in a container on our OVH server via `ioredis` | Upstash |
| D8 | Job queue | `pg-boss` on the main Postgres | BullMQ |
| D9 | Platform auth | Better Auth (email + password, Google) | Clerk, Auth.js |
| D10 | AI models | Claude Haiku 5.5 / Sonnet 5.5 / Opus 5.5 | — |
| D11 | Preview engine | In-browser bundling (esbuild-wasm + esm.sh) | Cloud sandboxes (E2B), WebContainers |
| D12 | Site hosting | One Cloudflare Worker + R2 + KV, Cloudflare for SaaS for custom domains | Workers for Platforms |
| D13 | App hosting for our services | Our shared OVH server: Docker Compose behind the server's Traefik, deployed from GitHub Actions over SSH (same setup as RiseLocale) | Render, Fly.io, Vercel |
| D14 | Payments | Stripe Billing + Checkout + Customer Portal | Paddle, Lemon Squeezy |
| D15 | Email | Resend | Postmark |
| D16 | Lint and format | Biome | ESLint + Prettier |
| D17 | Tests | Vitest, PGlite for DB tests, Playwright for end to end, `@cloudflare/vitest-pool-workers` for the Worker | Jest |
| D18 | Errors and product analytics | Sentry, PostHog | — |
| D19 | Package scope | `@vb/*` | — |
| D20 | IDs | UUIDv7 strings generated in app code (`uuidv7` package) | cuid2 |

**Why in-browser preview (D11):** a cloud sandbox costs money for every minute a user looks at a preview, including free users. Bundling in the user's own browser costs us nothing per preview and starts in under a second. The trade-off is that generated apps are limited to a fixed list of npm packages (section 9.2). That limit also makes the AI more reliable and makes production builds safe.

---

## 3. Plans, limits and credits

### 3.1 Plan table

All numbers live in `packages/billing/src/plans.ts` and nowhere else.

| Limit | Free | Starter | Pro | Business |
|---|---|---|---|---|
| `PlanId` | `free` | `starter` | `pro` | `business` |
| Price, billed monthly (USD/mo) | 0 | 15 | 39 | 89 |
| Price, billed yearly (USD/mo) | 0 | 12 | 32 | 74 |
| Monthly credits | 30 | 250 | 750 | 2,000 |
| Daily credit cap | 5 | none | none | none |
| Model tiers allowed | `fast` | `fast`, `smart` | `fast`, `smart`, `max` | `fast`, `smart`, `max` |
| Projects | 3 | unlimited | unlimited | unlimited |
| Published sites | 1 | 5 | 20 | 50 |
| Custom domains | 0 | 1 per site | 1 per site | 1 per site |
| "Made with VirtuosoBuild" badge | yes | no | no | no |
| Bandwidth per month | 2 GB | 50 GB | 150 GB | 400 GB |
| Editors per workspace | 1 | 1 | 3 | 10 |
| App records (all apps) | 500 | 10,000 | 100,000 | 500,000 |
| App file storage | 100 MB | 2 GB | 20 GB | 100 GB |
| Integration calls per month | 50 | 1,000 | 10,000 | 40,000 |
| Edit code by hand | view only | yes | yes | yes |
| GitHub export | no | no | yes | yes |
| Buy credit top-ups | no | yes | yes | yes |
| Free sites go to sleep after 30 days with no visits | yes | no | no | no |
| Outbound network from published site (CSP) | our data API only | open | open | open |

Visual (click-to-edit) changes are free on every plan and cost no credits.

Phase 6 adds the `agency` plan values and the new limits to `plans.ts` (section 25.2). Checkout starts selling `agency` in Phase 9.

Top-up: 100 credits for $10, one-time Stripe Checkout, never expire. Starter and up only.

### 3.2 Model tiers and credit cost

| `ModelTier` | Model ID | Credits per message | Effort | Task budget (tokens) | Max loop turns |
|---|---|---|---|---|---|
| `fast` | `claude-haiku-5-5` | 1 | `medium` | 60,000 | 25 |
| `smart` | `claude-sonnet-5-5` | 8 | `medium` | 80,000 | 25 |
| `max` | `claude-opus-5-5` | 16 | `medium` | 80,000 | 25 |

Prices used for cost tracking (USD per million tokens, input / output / cache read): Haiku 5.5 0.10 / 0.50 / 0.01; Sonnet 5.5 2.00 / 10.00 / 0.10; Opus 5.5 4.00 / 20.00 / 0.20. Store these in `packages/billing/src/model-prices.ts`. Cache writes are billed at 1.25x input.

**Margin check (to be confirmed with real data in Phase 1):** expected raw cost per message is about $0.02 on `fast`, $0.30 on `smart`, $0.60 on `max`. Starter sells credits at $0.06 each. A `fast` message earns $0.06 against $0.02 cost. A `smart` message earns $0.48 against $0.30. The admin economics page (Phase 2) shows real cost per tier, and we retune credit costs before public launch.

A message is charged when the run starts. It is refunded in full if the run fails before writing any file, is refused by the model, or is canceled before the first tool call.

### 3.3 Credit buckets

Credits sit in buckets. Spending takes from the bucket that expires first, then from top-ups.

- `monthly`: granted each month. Expires at the end of that credit period. Unused credits do not roll over.
- `topup`: bought. Never expires.
- `bonus`: given by admins or promos. Has an expiry date.

Free workspaces get a `monthly` bucket of 30 at signup and every 30 days after. Paid workspaces get their plan's `monthly` bucket on each `invoice.paid` (monthly billing) or on each monthly anniversary (yearly billing, handled by a cron job).

---

## 4. Main user flows

1. **Sign up:** email + password or Google. Turnstile check. Disposable email domains blocked. Email verification required before the first AI message. A personal workspace on the Free plan is created.
2. **Create project:** the user types a prompt on the dashboard, then sets the brand in the "Your brand" sheet (style preset, colors, fonts, logo) or lets us pick (Phase 1.5, section 26). We create a project from the template with the brand applied, then start the first agent run with that prompt.
3. **Build loop:** the user chats. Each message starts an agent run that streams text and file changes. Every finished run creates a project version. The preview rebuilds in the browser after each file change.
4. **Fix errors:** if the preview throws an error, a "Fix it" button sends the error text as a new message (normal credit cost until Phase 6; from Phase 6 fixes are free up to a daily cap, section 25.7).
5. **Undo:** the version list lets the user restore any earlier version (free).
6. **Publish:** the user picks a subdomain, then clicks Publish. A build job bundles, scans and uploads the site. The site goes live at `name.vbsite.app`.
7. **Upgrade:** hitting a limit opens an upgrade dialog that names the limit and the plan that removes it. Checkout is Stripe hosted.
8. **Custom domain (paid):** the user enters `www.example.com`. We show a CNAME record. We poll until Cloudflare marks it active.
9. **Apps with data (Phase 4):** the agent defines entities. The app uses `@vb/sdk` to log users in and read and write records.

---

## 5. Architecture

```
                         ┌──────────────────────────────────────────────┐
 Browser (builder)       │ apps/web  (Next.js on OVH)                   │
 ┌──────────────────┐    │  marketing, dashboard, editor, admin,        │
 │ editor UI        │───▶│  REST API routes, Stripe webhooks, auth      │
 │ bundler worker   │    └───────────────┬──────────────────────────────┘
 │ (esbuild-wasm)   │                    │ Postgres (Drizzle) / Redis
 │   │ postMessage  │    ┌───────────────▼──────────────────────────────┐
 │ ┌─▼────────────┐ │───▶│ apps/agent (Hono on OVH)                     │──▶ Anthropic API
 │ │preview iframe│ │SSE │  agent runs, SSE event stream                │
 │ │preview.vbsite│ │    └───────────────┬──────────────────────────────┘
 │ └──────────────┘ │                    │ pg-boss jobs
 └──────────────────┘    ┌───────────────▼──────────────────────────────┐
                         │ apps/worker (Node on OVH, background)        │──▶ Cloudflare API (R2, KV,
                         │  deploy builds, scans, credit grants, sleep, │     custom hostnames)
                         │  GitHub export, emails                       │──▶ GitHub API, Resend
                         └──────────────────────────────────────────────┘
 Visitors                ┌──────────────────────────────────────────────┐
 ┌──────────────────┐    │ apps/site-router (Cloudflare Worker)         │
 │ *.vbsite.app     │───▶│  host → site lookup (KV), files from R2,     │
 │ custom domains   │    │  badge + CSP for free sites, visit counting  │
 └────────┬─────────┘    └──────────────────────────────────────────────┘
          │ @vb/sdk      ┌──────────────────────────────────────────────┐
          └─────────────▶│ apps/data-api (Hono on OVH)                  │──▶ Postgres, R2, Anthropic, Resend
                         │  app-user auth, entity records, files, AI    │
                         └──────────────────────────────────────────────┘
```

### 5.1 Hostnames

| Host | Serves |
|---|---|
| `virtuosobuild.com` | `apps/web` (marketing at `/`, app at `/dashboard`, `/p/[projectId]`, admin at `/admin`) |
| `agent.virtuosobuild.com` | `apps/agent` |
| `data.virtuosobuild.com` | `apps/data-api` |
| `cdn.virtuosobuild.com` | R2 public bucket `vb-cdn` (SDK build for previews, template covers, npm mirror at `/npm/`) |
| `files.vbsite.app` | R2 public bucket `vb-app-files` (files uploaded by users of published apps, Phase 4) |
| `preview.vbsite.app` | Static preview frame page (served by `apps/site-router` from R2 key `_preview/frame.html`) |
| `<sub>.vbsite.app` | Published sites via `apps/site-router` |
| `cname.vbsite.app` | CNAME target for custom domains (Cloudflare for SaaS fallback origin) |
| `app-origin.vbsite.app` | Origin for agency editor domains: proxied A record to the OVH server (Phase 9) |

`vbsite.app` must be submitted to the Public Suffix List in Phase 3. This keeps cookies and browser safety ratings separate for each subdomain, so one bad site cannot get every site flagged.

### 5.2 Hosting

Our services run on the shared OVH server (149.56.19.140), the same way RiseLocale runs there:

- One Docker Compose project `virtuosobuild` in `/docker/virtuosobuild`, from `deploy/ovh/` in the repo: `web`, `agent`, `worker`, `data-api` (Phase 4), `postgres` (17), `redis` (7, `noeviction`, append-only) and `backup` (daily `pg_dump`, kept 7 days).
- Nothing publishes a host port, since other projects share the server. The server's shared Traefik (Let's Encrypt resolver `letsencrypt`, entrypoint `websecure`) routes each hostname to its container through Docker labels.
- GitHub Actions builds one image per app, pushes it to GHCR and runs `deploy/ovh/deploy.sh` on the server over SSH (secret `OVH_SSH_KEY`). The script makes the database and Redis passwords once on the server (`secrets.env`), joins them with `settings.env` (non-secret) and `app.env` (API keys, filled by hand on the server) into `.env`, runs migrations, then starts the stack.
- DNS for `virtuosobuild.com`, `agent.`, `data.` and `automations.` points at the server. The Cloudflare parts (site router, R2, KV, custom hostnames) are unchanged.
- The automations fork (section 27) runs as its own Compose project `vb-automations` on the same server.

---

## 6. Repo layout

```
virtuoso-build/
├── apps/
│   ├── web/                 Next.js 16: marketing, dashboard, editor, admin, REST API, webhooks
│   ├── agent/               Hono: agent runs + SSE
│   ├── worker/              pg-boss consumers + cron schedules
│   ├── data-api/            Hono: user-app backend (Phase 4)
│   └── site-router/         Cloudflare Worker for published sites
├── packages/
│   ├── config/              shared tsconfig bases, biome.json
│   ├── shared/              zod schemas and types shared by apps (events, API bodies, errors)
│   ├── db/                  Drizzle schema, migrations, client factory, test helpers
│   ├── auth/                Better Auth server config + client helpers
│   ├── billing/             plans, model prices, credit buckets/ledger, Stripe helpers
│   ├── project-fs/          file blobs, versions, manifest ops, path rules
│   ├── template/            starter project files + pinned dependency list
│   ├── bundler/             isomorphic esbuild bundling (browser + node), loc plugin
│   ├── agent-core/          system prompt, tools, agent loop, model client interface
│   ├── abuse/               signup checks, static scan, LLM classifier, verdict
│   ├── cloudflare/          typed clients for R2, KV, custom hostnames, Analytics Engine SQL
│   ├── email/               mailer (Resend or in-memory test inbox) + email templates
│   ├── sdk/                 @vb/sdk used inside generated apps (Phase 4)
│   ├── codemod/             visual edit AST patches (Phase 5)
│   └── ui/                  shadcn/ui components for apps/web
├── docs/superpowers/{specs,plans}/
├── e2e/                     Playwright tests
├── deploy/ovh/              Docker Compose stack, settings and deploy script for the OVH server
├── turbo.json, pnpm-workspace.yaml, package.json, biome.json
└── .github/workflows/ci.yml
```

Each package exports from `src/index.ts` only. No deep imports across packages. Two exceptions: `@vb/ui/styles.css` and the test-only `@vb/db/testing` (section 21.1). Apps are packages too, named `@vb/web`, `@vb/agent`, `@vb/worker`, `@vb/data-api`, `@vb/site-router`, `@vb/e2e`. Dependency direction: `apps/*` → `packages/*`; `packages/shared` and `packages/config` depend on nothing internal; `packages/db` depends only on `shared`.

---

## 7. Data model

All tables live in `packages/db/src/schema/`, one file per area. Primary keys are `text` UUIDv7 unless noted. Every table has `created_at timestamptz not null default now()`. Money is integer cents. Token cost is integer micro-dollars (`cost_usd_micros bigint`).

### 7.1 Auth (`schema/auth.ts`) — generated by Better Auth CLI, then extended

- `user`: Better Auth columns + `role text not null default 'user'` (`'user' | 'admin'`), `signup_ip_hash text`, `banned_at timestamptz null` (added in Phase 3; a banned user cannot sign in).
- `session`, `account`, `verification`: Better Auth defaults.

### 7.2 Workspaces (`schema/workspaces.ts`)

- `workspaces`: `id`, `name`, `slug unique`, `owner_user_id → user.id`, `plan text not null default 'free'`, `billing_interval text null` (`'month' | 'year'`), `stripe_customer_id text unique null`, `stripe_subscription_id text unique null`, `subscription_status text null`, `current_period_end timestamptz null`, `next_credit_grant_at timestamptz not null`.
- `workspace_members`: `workspace_id`, `user_id`, `role text` (`'owner' | 'editor'`), `disabled_at timestamptz null` (added in Phase 2, set on downgrade), PK (`workspace_id`, `user_id`).

### 7.3 Projects and files (`schema/projects.ts`)

- `projects`: `id`, `workspace_id`, `name`, `kind text not null default 'site'` (`'site' | 'app'`; becomes `'app'` once an entity exists), `model_tier text not null default 'fast'`, `current_version_id text null`, `created_by → user.id`, `updated_at`, `deleted_at null`.
- `file_blobs`: `hash text primary key` (sha256 hex of content), `content text not null`, `size int not null`.
- `project_versions`: `id`, `project_id`, `parent_version_id null`, `manifest jsonb not null` (`Record<path, hash>`), `summary text not null`, `source text not null` (`'template' | 'agent' | 'user' | 'restore' | 'visual' | 'remix'`), `created_by → user.id null`.
- `chat_messages`: `id`, `project_id`, `role text` (`'user' | 'assistant'`), `text text not null`, `run_id null`, `version_id null`, `created_by null`.

### 7.4 Agent runs (`schema/agent.ts`)

- `agent_runs`: `id`, `project_id`, `user_message_id`, `workspace_id`, `model_tier`, `model text`, `status text` (`'running' | 'done' | 'failed' | 'refused' | 'canceled'`), `credits_charged int`, `credits_refunded int default 0`, `input_tokens int default 0`, `output_tokens int default 0`, `cache_read_tokens int default 0`, `cache_write_tokens int default 0`, `cost_usd_micros bigint default 0`, `turns int default 0`, `files_changed int default 0`, `error text null`, `started_at`, `finished_at null`.
- Partial unique index `agent_runs_one_running` on (`project_id`) where `status = 'running'`.

### 7.5 Credits (`schema/credits.ts`)

- `credit_buckets`: `id`, `workspace_id`, `kind` (`'monthly' | 'topup' | 'bonus'`), `granted int`, `remaining int`, `expires_at timestamptz null`, `source_ref text null` (Stripe invoice ID, checkout session ID, or admin note). Check `remaining >= 0`.
- `credit_ledger`: `id`, `workspace_id`, `bucket_id null`, `delta int` (negative for spend), `reason` (`'grant' | 'agent_message' | 'refund' | 'expire' | 'admin' | 'topup'`), `ref_id text null` (run ID, invoice ID).
- `integration_usage`: `workspace_id`, `period_start date`, `calls int`, PK (`workspace_id`, `period_start`).
- `stripe_events`: `id text primary key` (Stripe event ID), `type`, `processed_at`.

### 7.6 Sites and hosting (`schema/sites.ts`)

- `sites`: `id`, `project_id unique`, `workspace_id`, `subdomain text unique`, `status` (`'draft' | 'live' | 'held' | 'blocked' | 'sleeping' | 'unpublished'`), `live_deploy_id null`, `last_visit_at null`.
- `deploys`: `id`, `site_id`, `version_id`, `status` (`'queued' | 'building' | 'scanning' | 'held' | 'live' | 'failed' | 'blocked' | 'superseded'`), `r2_prefix text null`, `scan_result jsonb null` (`ScanResult`), `error text null`, `finished_at null`.
- `custom_domains`: `id`, `site_id`, `hostname text unique`, `cf_custom_hostname_id text null`, `status` (`'pending' | 'active' | 'failed' | 'removed'`), `verification jsonb null`.
- `abuse_reports`: `id`, `site_id`, `reporter_ip_hash`, `reason` (`'phishing' | 'malware' | 'spam' | 'illegal' | 'other'`), `details text`, `resolved_at null`, `resolution text null`.
- `moderation_actions`: `id`, `site_id`, `deploy_id null`, `admin_user_id`, `action` (`'approve' | 'block' | 'unblock'`), `note text`.

### 7.7 User-app backend (`schema/app-data.ts`, Phase 4)

- `app_entities`: `id`, `project_id`, `name` (PascalCase), `schema jsonb` (`EntitySchema`), `rules jsonb` (`EntityRules`), unique (`project_id`, `name`).
- `app_records`: `id uuid` (v7), `project_id`, `entity_id`, `owner_app_user_id null`, `data jsonb`, `updated_at`. GIN index on `data jsonb_path_ops`. Index (`entity_id`, `created_at desc`).
- `app_users`: `id`, `project_id`, `email`, `name null`, `role` (`'user' | 'admin'`), unique (`project_id`, `email`).
- `app_sessions`: `id`, `app_user_id`, `token_hash text unique`, `expires_at`.
- `app_otps`: `id`, `project_id`, `email`, `code_hash`, `expires_at`, `attempts int default 0`.
- `app_files`: `id`, `project_id`, `r2_key`, `content_type`, `size`, `owner_app_user_id null`.

### 7.8 Growth (`schema/growth.ts`, Phase 5)

- `templates`: `id`, `version_id`, `name`, `slug unique`, `description`, `category`, `cover_r2_key`, `author_workspace_id`, `status` (`'draft' | 'published'`), `featured bool default false`, `remix_count int default 0`.
- `github_links`: `project_id primary key`, `installation_id bigint`, `repo_full_name`, `last_export_sha null`, `last_export_at null`.

---

## 8. Shared interfaces

These names are fixed. Plans implement them exactly.

### 8.1 `@vb/shared`

```ts
export type PlanId = 'free' | 'starter' | 'pro' | 'business';
export type ModelTier = 'fast' | 'smart' | 'max';
export type ProjectKind = 'site' | 'app';

export type AgentEvent =
  | { type: 'run.started'; runId: string; creditsCharged: number }
  | { type: 'text.delta'; text: string }
  | { type: 'tool.started'; toolUseId: string; name: AgentToolName; path?: string }
  | { type: 'file.delta'; toolUseId: string; path: string; content: string } // partial content so far
  | { type: 'tool.finished'; toolUseId: string; name: AgentToolName; ok: boolean; summary: string }
  | { type: 'version.created'; versionId: string; summary: string }
  | { type: 'run.finished'; runId: string; status: 'done' | 'failed' | 'refused' | 'canceled'; creditsRefunded: number; error?: string };

export type AgentToolName =
  | 'list_files' | 'read_file' | 'write_file' | 'edit_file' | 'delete_file'
  | 'add_dependency' | 'set_site_meta' | 'define_entity' | 'set_theme';

export const agentEventSchema: z.ZodType<AgentEvent>;

export type LimitCode =
  | 'credits_exhausted' | 'daily_cap_reached' | 'model_tier_locked' | 'project_limit'
  | 'site_limit' | 'custom_domain_locked' | 'code_edit_locked' | 'github_export_locked'
  | 'editor_limit' | 'record_limit' | 'storage_limit' | 'integration_limit' | 'email_unverified';

export class LimitError extends Error {
  constructor(public code: LimitCode, public requiredPlan: PlanId | null, message: string);
}
export type ApiErrorBody = { error: { code: LimitCode | 'not_found' | 'forbidden' | 'bad_request' | 'conflict' | 'internal'; message: string; requiredPlan?: PlanId } };
```

### 8.2 `@vb/db`

```ts
export type Db = NodePgDatabase<typeof schema> | PgliteDatabase<typeof schema>;
export function createDb(url: string): Db;               // node-postgres pool
export function createTestDb(): Promise<Db>;               // PGlite in memory, migrations applied
export * as schema from './schema';
export function createRedis(url: string): Redis;           // ioredis; 'memory://' gives ioredis-mock for tests
export function rateLimit(redis: Redis, key: string, limit: number, windowSec: number): Promise<{ ok: boolean; retryAfterSec: number }>; // sliding window
export function newId(): string;                           // UUIDv7
```

### 8.3 `@vb/billing`

```ts
export type PlanLimits = { /* one field per row of table 3.1, camelCase */ };
export const PLANS: Record<PlanId, PlanLimits & { id: PlanId; name: string; priceMonthCents: number; priceYearPerMonthCents: number }>;
export const MODEL_TIERS: Record<ModelTier, { model: string; credits: number; effort: 'low' | 'medium' | 'high'; taskBudget: number; maxTurns: number }>;
export function costUsdMicros(model: string, usage: { input: number; output: number; cacheRead: number; cacheWrite: number }): number;

export function getBalance(db: Db, workspaceId: string, now?: Date): Promise<{ total: number; byKind: Record<'monthly' | 'topup' | 'bonus', number> }>;
export function grantCredits(db: Db, args: { workspaceId: string; kind: 'monthly' | 'topup' | 'bonus'; amount: number; expiresAt: Date | null; sourceRef: string | null }): Promise<string /* bucketId */>;
export function spendCredits(db: Db, args: { workspaceId: string; amount: number; reason: 'agent_message'; refId: string; plan: PlanId; now?: Date }): Promise<void>; // throws LimitError('credits_exhausted' | 'daily_cap_reached')
export function refundCredits(db: Db, args: { workspaceId: string; refId: string; amount: number }): Promise<void>;
export function assertCan(plan: PlanId, check: PlanCheck): void; // throws LimitError
export type PlanCheck =
  | { kind: 'modelTier'; tier: ModelTier }
  | { kind: 'projectCount'; current: number }
  | { kind: 'siteCount'; current: number }
  | { kind: 'customDomain' } | { kind: 'codeEdit' } | { kind: 'githubExport' }
  | { kind: 'editorCount'; current: number };
```

### 8.4 `@vb/project-fs`

```ts
export type Manifest = Record<string, string>; // path -> sha256
export type FileMap = Record<string, string>;  // path -> content
export const PATH_RULES: { maxFiles: 300; maxFileBytes: 200_000; maxProjectBytes: 5_000_000; writableRoots: ['src/', 'public/', 'entities/']; writableFiles: ['index.html', 'vb.config.json'] };
export function validatePath(path: string, mode: 'read' | 'write'): { ok: true } | { ok: false; reason: string };
export function putBlobs(db: Db, files: FileMap): Promise<Manifest>;
export function readFiles(db: Db, manifest: Manifest, paths?: string[]): Promise<FileMap>;
export function createVersion(db: Db, args: { projectId: string; parentVersionId: string | null; manifest: Manifest; summary: string; source: VersionSource; createdBy: string | null }): Promise<string>;
export function getCurrentFiles(db: Db, projectId: string): Promise<{ versionId: string; files: FileMap }>;
export class WorkingTree { // in-memory edits during one agent run
  constructor(files: FileMap);
  list(): string[]; read(path: string): string | undefined;
  write(path: string, content: string): void; edit(path: string, oldStr: string, newStr: string): void; delete(path: string): void;
  changedPaths(): string[]; toFileMap(): FileMap;
}
```

### 8.5 `@vb/template`

```ts
export const TEMPLATE_FILES: FileMap;          // the starter Vite + React + Tailwind project
export const DEPENDENCIES: Record<string, string>; // name -> exact version, the allowlist (section 9.2)
export function esmShUrl(name: string, version: string): string; // https://esm.sh/<name>@<version>?target=es2022
export function previewImportMap(extraDeps: Record<string, string>): { imports: Record<string, string> };
```

### 8.6 `@vb/bundler`

```ts
export interface EsbuildLike { build: typeof import('esbuild').build }
export type BundleMode = 'preview' | 'production';
export interface BundleInput { files: FileMap; mode: BundleMode; defines: Record<string, string>; vbLoc?: boolean }
export interface BundleError { path: string | null; line: number | null; column: number | null; message: string }
export interface BundleOutput { ok: boolean; js: string; css: string; html: string; assets: Record<string, Uint8Array>; errors: BundleError[] }
export function createBundler(esbuild: EsbuildLike, opts: { compileCss: (files: FileMap) => Promise<string> }): { bundle(input: BundleInput): Promise<BundleOutput> };
```

- `preview`: bare imports stay external and resolve through the import map to esm.sh. CSS is handled by `@tailwindcss/browser` inside the frame (`compileCss` returns the raw `src/index.css`).
- `production`: bare imports resolve from the worker's installed `node_modules` (the template's dependency list is installed in the worker image). CSS is compiled by Tailwind v4 (`@tailwindcss/node`). Output file names carry content hashes.
- `defines` always includes `__VB_APP_ID__` and `__VB_DATA_URL__`.

### 8.7 `@vb/agent-core`

```ts
export interface ModelClient { // thin wrapper so tests can use a fake
  stream(params: Anthropic.Beta.MessageStreamParams, signal: AbortSignal): AsyncIterable<Anthropic.Beta.BetaRawMessageStreamEvent> & { finalMessage(): Promise<Anthropic.Beta.BetaMessage> };
}
export function createAnthropicModelClient(apiKey: string): ModelClient;
export interface RunInput {
  runId: string; tier: ModelTier; userPrompt: string;
  files: FileMap; recentChat: { role: 'user' | 'assistant'; text: string }[];
  projectKind: ProjectKind; signal: AbortSignal;
}
export interface RunResult {
  status: 'done' | 'failed' | 'refused' | 'canceled';
  finalText: string; files: FileMap; changedPaths: string[];
  usage: { input: number; output: number; cacheRead: number; cacheWrite: number };
  turns: number; toolCallsMade: number; error?: string;
}
export function runAgent(client: ModelClient, input: RunInput, emit: (e: AgentEvent) => void): Promise<RunResult>;
export const SYSTEM_PROMPT_VERSION: string;
export function buildSystemPrompt(kind: ProjectKind): string;
export const TOOLS: Anthropic.Beta.BetaTool[]; // deterministic order, strict: true
```

### 8.8 `@vb/abuse`

```ts
export type RuleId = 'password_field' | 'card_field' | 'brand_impersonation' | 'seed_phrase' | 'external_form' | 'obfuscation' | 'instant_redirect';
export interface ScanInput { html: string; js: string; plan: PlanId; projectName: string }
export interface ScanFinding { rule: RuleId; severity: 'low' | 'high'; evidence: string }
export interface ClassifierVerdict { label: 'phishing' | 'scam' | 'benign'; confidence: number; reason: string }
export interface ScanResult { verdict: 'allow' | 'hold' | 'block'; findings: ScanFinding[]; classifier: ClassifierVerdict | null }
export function staticScan(input: ScanInput): ScanFinding[];
export function classify(client: ModelClient, input: ScanInput, findings: ScanFinding[]): Promise<ClassifierVerdict>;
export function decideVerdict(plan: PlanId, findings: ScanFinding[], classifier: ClassifierVerdict | null): ScanResult['verdict'];
export function scanDeploy(client: ModelClient, input: ScanInput): Promise<ScanResult>;
export function checkSignup(args: { email: string; ipHash: string; turnstileToken: string }, deps: { redis: Redis; verifyTurnstile: (token: string) => Promise<boolean> }): Promise<{ ok: true } | { ok: false; reason: 'disposable_email' | 'ip_rate_limited' | 'turnstile_failed' }>;
```

### 8.9 `@vb/cloudflare`

```ts
export interface CfConfig { accountId: string; apiToken: string; zoneId: string; kvHostsNamespaceId: string; r2Bucket: string; r2AccessKeyId: string; r2SecretAccessKey: string }
export function createCf(cfg: CfConfig, fetchImpl?: typeof fetch): {
  r2: { putObject(key: string, body: Uint8Array | string, contentType: string, cacheControl: string): Promise<void>; deletePrefix(prefix: string): Promise<void> };
  kv: { putHost(hostname: string, entry: HostEntry): Promise<void>; deleteHost(hostname: string): Promise<void> };
  customHostnames: { create(hostname: string): Promise<{ id: string; verification: unknown }>; get(id: string): Promise<{ status: 'pending' | 'active' | 'failed'; verification: unknown }>; delete(id: string): Promise<void> };
  analytics: { visitsSince(siteIds: string[], since: Date): Promise<Record<string, number>> };
};
export type HostEntry = { siteId: string; deployPrefix: string; plan: PlanId; status: 'live' | 'held' | 'blocked' | 'sleeping' };
```

### 8.10 Foundation helpers (built in Phase 0, used by every later phase)

```ts
// @vb/email
export interface Mailer { send(msg: { to: string; subject: string; html: string; text?: string }): Promise<void> }
export function createMailer(opts: { transport: 'resend'; apiKey: string; from: string } | { transport: 'memory'; redis: Redis }): Mailer;
export function readTestInbox(redis: Redis, to: string): Promise<{ subject: string; html: string }[]>; // memory transport only
export const templates: { verifyEmail(url: string): { subject: string; html: string } /* later phases add more here */ };

// @vb/auth
export function createAuth(deps: { db: Db; secret: string; baseUrl: string; google: { clientId: string; clientSecret: string } | null; mailer: Mailer }): Auth; // Better Auth instance; after user create it calls createPersonalWorkspace
export function createPersonalWorkspace(db: Db, user: { id: string; name: string | null; email: string }): Promise<{ workspaceId: string }>; // plan 'free', next_credit_grant_at = now
export function signInternalToken(claims: { sub: string; wid: string; pid?: string }, secret: string, audience: 'agent' | 'data-api'): Promise<string>; // HS256, 5 min
export function verifyInternalToken(token: string, secret: string, audience: 'agent' | 'data-api'): Promise<{ sub: string; wid: string; pid?: string }>; // throws on bad/expired

// apps/web/src/server/
session.ts:   export function getSessionUser(): Promise<SessionUser | null>; export function requireUser(): Promise<SessionUser>; // redirects to /login
              export type SessionUser = { id: string; email: string; name: string | null; emailVerified: boolean; role: 'user' | 'admin' };
workspace.ts: export function requireWorkspace(user: SessionUser): Promise<WorkspaceRow>; // the user's first workspace (personal) in v1
http.ts:      export function jsonError(err: unknown): Response; // LimitError -> 402, NotFound -> 404, Forbidden -> 403, Conflict -> 409, zod -> 400, else 500, body ApiErrorBody
              export class NotFoundError extends Error {}; export class ForbiddenError extends Error {}; export class ConflictError extends Error {}
deps.ts:      export function getDeps(): { db: Db; redis: Redis; mailer: Mailer; auth: Auth }; // lazy singletons from env

// apps/agent/src/
app.ts:       export function createApp(deps: AgentDeps): Hono; // GET /health -> { ok: true }
deps.ts:      export type AgentDeps = { db: Db; redis: Redis; jwtSecret: string; model: ModelClient /* Phase 1 */ };

// apps/worker/src/
boss.ts:      export function createBoss(databaseUrl: string): PgBoss;
jobs/index.ts export function registerJobs(boss: PgBoss, deps: WorkerDeps): Promise<void>; // each phase adds jobs here
deps.ts:      export type WorkerDeps = { db: Db; redis: Redis; mailer: Mailer };     // later phases add fields
```

Job names are constants in `@vb/shared` (`packages/shared/src/jobs.ts`, re-exported by `apps/worker/src/jobs/names.ts`) so `apps/web` can queue jobs without importing the worker: `JOBS = { deployBuild: 'deploy.build', domainsPoll: 'domains.poll', sitesSleep: 'sites.sleep', creditsGrant: 'credits.grant', creditsExpire: 'credits.expire', aiSpendAlarm: 'ai.spendAlarm', githubExport: 'github.export', emailSend: 'email.send' } as const`. `apps/web` enqueues with `pg-boss` `send(name, data)` through `getDeps().boss` (added in Phase 3).

---

## 9. The generated project

### 9.1 Template files (`packages/template/files/`)

```
index.html               <div id="root">, loads /src/main.tsx
vb.config.json           { "name", "meta": { "title", "description", "ogImage", "favicon" }, "routes": ["/"] }
package.json             managed by the platform; written from DEPENDENCIES + vite scripts (for export)
vite.config.ts           for local runs after export
tsconfig.json
src/main.tsx             createRoot + BrowserRouter
src/App.tsx              routes
src/index.css            @import "tailwindcss"; theme tokens
src/lib/utils.ts         cn()
src/lib/vb.ts            export const vb = createClient({ appId: __VB_APP_ID__, baseUrl: __VB_DATA_URL__ }) (Phase 4)
src/theme.css            brand tokens, generated (Phase 1.5, section 26.4)
src/components/brand/Logo.tsx, src/components/sections/*.tsx   (Phase 1.5)
src/components/ui/*.tsx  shadcn/ui: button, card, input, label, textarea, dialog, dropdown-menu, tabs, badge, avatar, separator, sheet, sonner, select, checkbox, switch, table, skeleton
src/pages/Home.tsx
```

`package.json`, `vite.config.ts` and `tsconfig.json` are read-only to the agent. The agent changes dependencies only through `add_dependency`.

### 9.2 Dependency allowlist (`packages/template/src/deps.ts`)

Pinned exact versions, chosen at Phase 1 start: `react`, `react-dom`, `react-router`, `lucide-react`, `motion`, `recharts`, `date-fns`, `zod`, `clsx`, `tailwind-merge`, `class-variance-authority`, `@radix-ui/react-*` (only those used by the ui components), `sonner`, `react-hook-form`, `@hookform/resolvers`, `@vb/sdk`. Base set is always installed. `add_dependency` may add only names in `OPTIONAL_DEPENDENCIES` (`recharts`, `date-fns`, `react-hook-form`, `@hookform/resolvers`, `motion`).

---

## 10. The agent

### 10.1 How a run works

1. `POST agent.virtuosobuild.com/v1/projects/:projectId/runs` with `{ prompt, tier }` and a Bearer JWT from `apps/web` (`/api/agent-token`, 5 minute life, claims `sub`, `wid`, `pid`).
2. The agent service checks: membership, email verified, `assertCan(plan, { kind: 'modelTier' })`, no other running run (partial unique index), then `spendCredits`. It inserts the user `chat_messages` row and the `agent_runs` row.
3. The response is an SSE stream (`text/event-stream`). Every `AgentEvent` is also appended to Redis stream `run:{runId}` (max length 5,000, expires after 1 hour) so a dropped connection can resume at `GET /v1/runs/:runId/events?after=<streamId>`.
4. `runAgent` runs the loop on a `WorkingTree`.
5. When the loop ends with at least one changed file: `putBlobs` → `createVersion(source: 'agent')` → update `projects.current_version_id` → emit `version.created`. Insert the assistant `chat_messages` row.
6. Update `agent_runs` with usage, `cost_usd_micros`, status. Refund when section 3.2 says so.
7. `POST /v1/runs/:runId/cancel` aborts the run through its `AbortController` (kept in a process map; runs are pinned to one instance by `runId` in Redis key `run-owner:{runId}`).

### 10.2 Loop rules

- Each run is a fresh Messages API conversation. History is passed as text inside the first user message, never as old tool calls. This keeps cost flat as projects grow.
- First user message layout, in this order: `<project>` (file tree with sizes, then full content of `vb.config.json`, `src/App.tsx`, `src/index.css`, and any `entities/*.json`), `<recent_chat>` (last 6 messages, each cut to 1,500 characters), `<request>` (the new prompt).
- Request settings: `model` from `MODEL_TIERS`, `max_tokens: 32000`, `thinking: { type: 'adaptive' }`, `output_config: { effort, task_budget: { type: 'tokens', total: taskBudget } }`, top-level `cache_control: { type: 'ephemeral' }`, streaming through `client.beta.messages.stream`, betas `task-budgets-2026-03-13`. For `smart` and `max` also add beta `server-side-fallback-2026-07-01` and `fallbacks: 'default'`.
- Tools have `strict: true`. `write_file` and `edit_file` also have `eager_input_streaming: true` so file content streams to the UI as `file.delta`. Every parsed tool input is checked against its zod schema before it runs. A bad input returns a `tool_result` with `is_error: true`.
- All `tool_use` blocks in one assistant turn run, then all `tool_result` blocks go back in one user message.
- Stop on `end_turn`, `refusal` (status `refused`), abort (status `canceled`), `max_tokens` on a turn with no tool calls (status `done`), or `turns >= maxTurns` (status `done`, final text says the run hit its step limit).
- System prompt is frozen per `ProjectKind` and versioned by `SYSTEM_PROMPT_VERSION`. No dates or IDs in it, so the cache prefix stays stable.

### 10.3 Tools

| Tool | Input | Does |
|---|---|---|
| `list_files` | `{}` | Returns all paths with byte sizes |
| `read_file` | `{ path }` | Returns content, or error if missing |
| `write_file` | `{ path, content }` | Creates or replaces a file. Path must pass `validatePath(path, 'write')` |
| `edit_file` | `{ path, old_str, new_str }` | Replaces exactly one match of `old_str`. Error if zero or more than one match |
| `delete_file` | `{ path }` | Deletes a writable file |
| `add_dependency` | `{ name }` | Adds a name from `OPTIONAL_DEPENDENCIES` to `package.json` |
| `set_site_meta` | `{ title, description, favicon_emoji }` | Updates `vb.config.json` meta |
| `define_entity` | `{ name, fields, rules }` (Phase 4) | Writes `entities/<Name>.json` and marks the project as `app` |
| `set_theme` | `{ presetId, primary, fonts, radius }` (Phase 1.5) | Rewrites `src/theme.css` and font links from the brand tokens (section 26.5) |

### 10.4 System prompt contents (outline, final text in `packages/agent-core/src/prompt/`)

1. Role: you build production-quality React sites inside VirtuosoBuild.
2. Stack facts: React 19, React Router 7, Tailwind v4, shadcn/ui components in `src/components/ui`, `lucide-react` icons. Only allowlisted packages. No server code. No `fetch` to outside APIs on behalf of the user's secrets.
3. Design rules: mobile first, real copy (no lorem ipsum), accessible contrast, one clear call to action per section, consistent spacing scale.
4. Working rules: read before editing, prefer `edit_file` for small changes, keep files under 300 lines, split components, never touch read-only files, finish with a short plain summary of what changed.
5. Safety rules: never build login pages that copy a real brand, never collect card numbers or passwords outside `@vb/sdk` auth, never build pages meant to trick people. Refuse and explain.
6. App mode (Phase 4 only): how to use `define_entity` and `vb.entities.*`.

---

## 11. Preview

- `apps/web` editor runs `@vb/bundler` in a Web Worker with `esbuild-wasm` (wasm file served from `/esbuild.wasm`).
- On each `version.created`, `file.delta` pause of 400 ms, or manual edit, the worker bundles in `preview` mode and posts `{ type: 'vb:render', html, js, css, importMap }` to the iframe.
- The iframe is `https://preview.vbsite.app/frame.html?pid=<projectId>` with `sandbox="allow-scripts allow-forms allow-modals allow-popups allow-same-origin"`. It is a different site from `virtuosobuild.com`, so preview code can never read platform cookies.
- `frame.html` loads `@tailwindcss/browser`, sets the import map, injects the bundle, and reports `{ type: 'vb:error', message, stack }` and `{ type: 'vb:ready' }` back to the parent. It accepts messages only from `https://virtuosobuild.com`.
- Build errors and runtime errors show in an error bar with a "Fix it" button.

---

## 12. Publishing and hosting

### 12.1 Publish flow

1. `POST /api/projects/:projectId/publish` `{ subdomain }` on `apps/web`. Checks: email verified, subdomain format `^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$`, not in `RESERVED_SUBDOMAINS`, site count limit. Creates or updates `sites`, inserts `deploys` (`queued`), enqueues `deploy.build` with `{ deployId }`.
2. `apps/worker` job `deploy.build`: load files for the version → `bundle({ mode: 'production' })` → render `index.html` with meta tags → `status = 'scanning'` → `scanDeploy` → act on the verdict:
   - `allow`: upload to R2 at `sites/{siteId}/{deployId}/…` (hashed assets `cache-control: public, max-age=31536000, immutable`, HTML `no-cache`), then `kv.putHost` for `<subdomain>.vbsite.app` and every active custom domain, mark old live deploy `superseded`, set `sites.live_deploy_id`, `status = 'live'`.
   - `hold`: `deploys.status = 'held'`, `sites.status` unchanged if already live (old deploy keeps serving), else `'held'`. Email the owner ("under review") and post to the admin queue.
   - `block`: `deploys.status = 'blocked'`, `sites.status = 'blocked'`, `kv.putHost` with status `blocked`, email the owner, flag the workspace for review.
3. The editor polls `GET /api/deploys/:deployId` every 2 seconds until the deploy reaches a final status.

### 12.2 `apps/site-router`

- Bindings: `SITES` (R2 `vb-sites`), `HOSTS` (KV), `VISITS` (Analytics Engine dataset `vb_visits`).
- Request flow: look up `HOSTS.get(hostname)`. Missing → 404 page. Status `blocked` → "This site was taken down" page (451). `held` → "Under review" page. `sleeping` → "This site is asleep" page with a link for the owner.
- Path to key: `/assets/*` direct; anything else without an extension → `index.html` (SPA fallback, or the prerendered `route/index.html` when present in Phase 5).
- For `plan === 'free'` HTML: inject the badge with `HTMLRewriter` before `</body>`, and set `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src * data: blob:; font-src * data:; connect-src 'self' https://data.virtuosobuild.com; form-action 'self'; frame-ancestors 'none'`.
- Every HTML response writes one Analytics Engine point: `blobs: [siteId, country]`, `indexes: [siteId]`.

Badge HTML (exact):

```html
<div id="vb-badge" style="position:fixed;right:12px;bottom:12px;z-index:2147483647;font:500 12px/1 system-ui,sans-serif;background:#0b0b0f;color:#fff;border-radius:999px;padding:8px 12px;box-shadow:0 4px 16px rgba(0,0,0,.25)"><a href="https://virtuosobuild.com/?ref=badge" style="color:#fff;text-decoration:none">Made with VirtuosoBuild</a> · <a href="https://virtuosobuild.com/report?host={{host}}" style="color:#9aa0ff;text-decoration:none">Report</a></div>
```

### 12.3 Custom domains

- Paid plans only (`assertCan(plan, { kind: 'customDomain' })`).
- Subdomains like `www.example.com` and `app.example.com` are supported at launch: user adds `CNAME → cname.vbsite.app`. Apex domains (`example.com`) are supported if the user's DNS provider offers CNAME flattening or ALIAS records. The UI explains this and suggests redirecting the apex to `www`.
- `POST /api/sites/:siteId/domains` creates the Cloudflare custom hostname (`ssl.method: 'http'`, `type: 'dv'`). Worker job `domains.poll` checks pending domains every 2 minutes for 72 hours, then marks them `failed`. On `active`: `kv.putHost`.

### 12.4 Sleeping free sites

Daily job `sites.sleep`: for free-plan sites with `status = 'live'`, read visits for the last 30 days from Analytics Engine. Zero visits and `created_at` older than 30 days → `status = 'sleeping'`, `kv.putHost` with `sleeping`. Republishing wakes the site.

---

## 13. Abuse and safety

### 13.1 At signup

- Cloudflare Turnstile token checked on the server.
- Email domain checked against the `disposable-email-domains` list (npm package, refreshed on each deploy).
- At most 3 signups per IP hash per 24 hours (Redis key `signup:ip:{hash}`). The IP hash is `sha256(ip + IP_HASH_SALT)`.
- Email must be verified before the first agent run and before any publish.

### 13.2 Static scan rules (`staticScan`)

| Rule | Severity | Fires when |
|---|---|---|
| `password_field` | high | `type="password"` or `autocomplete="current-password"` anywhere in HTML or JS, outside the `@vb/sdk` auth component marker `data-vb-auth` |
| `card_field` | high | `autocomplete="cc-number"`, or the words "card number", "cvv", "cvc", "expiry date" near an input |
| `brand_impersonation` | high | A name from `BRANDS` (list in `packages/abuse/src/brands.ts`: PayPal, Apple ID, iCloud, Microsoft, Office 365, Outlook, Gmail, Google Account, Facebook, Instagram, WhatsApp, MetaMask, Coinbase, Binance, Trust Wallet, Chase, Wells Fargo, Bank of America, Citi, HSBC, Barclays, Netflix, Amazon, DHL, FedEx, UPS, USPS, Royal Mail, IRS, HMRC, Docusign, Dropbox, Adobe, Steam, Roblox) in `<title>`, an `h1`, or within 300 characters of a form, and the project name does not contain that brand |
| `seed_phrase` | high | "seed phrase", "recovery phrase", "secret recovery", "private key", "12-word", "24-word" |
| `external_form` | high on free, low on paid | `<form action>` or `fetch(`/`XMLHttpRequest`/`navigator.sendBeacon` to an absolute URL whose host is not `data.virtuosobuild.com` |
| `obfuscation` | low | `eval(`, `new Function(`, `atob(` on a string longer than 200 characters, or `document.write(` |
| `instant_redirect` | high | `<meta http-equiv="refresh">` or `location.replace`/`location.href =` to an outside URL in top-level code |

### 13.3 Verdict (`decideVerdict`)

1. No findings → `allow` (classifier not called).
2. Any finding → call `classify` (Claude Haiku 5.5, structured output, page text cut to 20,000 characters).
3. Classifier label `phishing` or `scam` with confidence ≥ 0.8 → `block`.
4. Free plan: any `high` finding → at least `hold`. `brand_impersonation` plus any of `password_field`, `card_field`, `seed_phrase` → `hold` even if the classifier says `benign`.
5. Paid plans: `hold` only when the classifier says `phishing` or `scam` with confidence ≥ 0.5.
6. Otherwise `allow`.

### 13.4 After publish

- Public report form at `virtuosobuild.com/report?host=…` writes `abuse_reports` (Turnstile protected, 5 reports per IP hash per day).
- 3 reports from different IP hashes within 24 hours on a free site → automatic `hold` (KV status `held`) until an admin acts.
- Admin queue at `/admin/moderation` lists held deploys and reported sites with findings, classifier reason, a screenshot link, and Approve / Block buttons. Each action writes `moderation_actions`.
- Blocking a site for phishing lets the admin also ban the owner (`user.banned_at`), which blocks sign-in and unpublishes all of that user's sites.

---

## 14. Billing

- `packages/billing/scripts/sync-stripe.ts` creates or updates Stripe products and prices from `PLANS`. Lookup keys: `starter_month`, `starter_year`, `pro_month`, `pro_year`, `business_month`, `business_year`, `topup_100`.
- `POST /api/billing/checkout` `{ plan, interval }` → Stripe Checkout Session (mode `subscription`), `client_reference_id = workspaceId`.
- `POST /api/billing/topup` → Checkout Session (mode `payment`, `topup_100`).
- `POST /api/billing/portal` → Customer Portal session.
- `POST /api/stripe/webhook` handles, with idempotency through `stripe_events`:
  - `checkout.session.completed`: link `stripe_customer_id`. For `payment` mode, `grantCredits(kind: 'topup', amount: 100)`.
  - `customer.subscription.created` / `updated`: set `plan`, `billing_interval`, `subscription_status`, `current_period_end`.
  - `customer.subscription.deleted`: run `downgradeToFree(workspaceId)`.
  - `invoice.paid`: for monthly billing, `grantCredits(kind: 'monthly', amount: PLANS[plan].monthlyCredits, expiresAt: period end)`. For yearly billing, grant the first month and set `next_credit_grant_at = now + 1 month`.
  - `invoice.payment_failed`: email the owner. Stripe's own retry rules decide when the subscription ends.
- `downgradeToFree`: set plan `free`; keep the most recently published site live and set others to `unpublished`; remove custom domains (Cloudflare delete + KV delete); re-run `kv.putHost` with `plan: 'free'` so the badge and CSP return; editors beyond 1 lose access (rows kept, marked by a `disabled_at` column on `workspace_members`).
- Cron `credits.grant` (hourly): for every workspace where `next_credit_grant_at <= now()` and (plan is `free`, or billing is yearly with an active subscription), grant the monthly bucket and push `next_credit_grant_at` forward one month (free: 30 days).
- Cron `credits.expire` (hourly): for buckets with `expires_at <= now()` and `remaining > 0`, write a ledger row (`reason: 'expire'`) and set `remaining = 0`.

---

## 15. User-app backend (Phase 4)

### 15.1 Entities

`entities/<Name>.json` in the project is the source of truth:

```json
{
  "name": "Task",
  "fields": {
    "title": { "type": "string", "required": true, "maxLength": 200 },
    "done": { "type": "boolean", "default": false },
    "due": { "type": "date" },
    "priority": { "type": "enum", "values": ["low", "medium", "high"] }
  },
  "rules": { "read": "owner", "create": "authenticated", "update": "owner", "delete": "owner" }
}
```

Field types: `string`, `text`, `number`, `integer`, `boolean`, `date`, `datetime`, `enum`, `email`, `url`, `json`, `file` (stores an `app_files.id`), `ref` (stores another entity's record ID, with `entity`). Rule values: `public`, `authenticated`, `owner`, `admin`. Defaults: read `owner`, create `authenticated`, update `owner`, delete `owner`.

`syncEntities(db, projectId, files)` in `apps/agent` (after each version) and in `apps/worker` (before each deploy) upserts `app_entities` from the files.

### 15.2 Data API routes (`apps/data-api`, all under `/v1/apps/:appId`, where `appId = projectId`)

| Method and path | Auth | Does |
|---|---|---|
| `POST /auth/otp/start` `{ email }` | none | Sends a 6-digit code by Resend. 5 per email per hour, 20 per IP per hour |
| `POST /auth/otp/verify` `{ email, code }` | none | Returns `{ token, user }`. Token is random 32 bytes, stored hashed, 30-day life |
| `GET /auth/me` | app user | Current user |
| `POST /auth/logout` | app user | Deletes the session |
| `GET /entities/:entity` `?where=<json>&sort=<field>&order=asc|desc&limit=<1-100>&cursor=<id>` | per rules | List |
| `GET /entities/:entity/:id` | per rules | Get one |
| `POST /entities/:entity` | per rules | Create (validated against the entity schema) |
| `PATCH /entities/:entity/:id` | per rules | Update |
| `DELETE /entities/:entity/:id` | per rules | Delete |
| `POST /files` `{ contentType, size }` | app user | Returns a presigned R2 PUT URL and the file ID |
| `POST /integrations/ai.generate` `{ prompt, jsonSchema? }` | app user | Claude Haiku 5.5. Counts 1 integration call |
| `POST /integrations/email.send` `{ to, subject, html }` | app user | `to` must be the caller or an app admin. Counts 1 integration call |

`where` operators: equality, `$ne`, `$gt`, `$gte`, `$lt`, `$lte`, `$in`, `$contains` (string). Field names are checked against the entity schema before any SQL is built. All values are parameters.

The project owner previewing their app gets an `app admin` token: `apps/web` route `/api/projects/:projectId/preview-token` returns a data-API session for an `app_users` row with role `admin` tied to the builder's email.

### 15.3 `@vb/sdk`

```ts
export function createClient(opts: { appId: string; baseUrl: string; storage?: Storage }): VbClient;
export interface VbClient {
  auth: { startOtp(email: string): Promise<void>; verifyOtp(email: string, code: string): Promise<AppUser>; me(): Promise<AppUser | null>; logout(): Promise<void>; onChange(cb: (u: AppUser | null) => void): () => void };
  entities: Record<string, EntityClient>; // proxy: vb.entities.Task
  files: { upload(file: File): Promise<{ id: string; url: string }> };
  ai: { generate<T = string>(prompt: string, jsonSchema?: object): Promise<T> };
  email: { send(args: { to: string; subject: string; html: string }): Promise<void> };
}
export interface EntityClient<T = Record<string, unknown>> {
  list(opts?: { sort?: string; order?: 'asc' | 'desc'; limit?: number; cursor?: string }): Promise<{ items: (T & RecordMeta)[]; nextCursor: string | null }>;
  filter(where: Record<string, unknown>, opts?: { sort?: string; order?: 'asc' | 'desc'; limit?: number; cursor?: string }): Promise<{ items: (T & RecordMeta)[]; nextCursor: string | null }>;
  get(id: string): Promise<T & RecordMeta>;
  create(data: T): Promise<T & RecordMeta>;
  update(id: string, patch: Partial<T>): Promise<T & RecordMeta>;
  delete(id: string): Promise<void>;
}
export type RecordMeta = { id: string; createdAt: string; updatedAt: string; ownerId: string | null };
export function LoginForm(props: { onDone?: () => void }): JSX.Element; // React component, root element carries data-vb-auth
```

Previews load the SDK from `https://cdn.virtuosobuild.com/sdk/v1/index.js` through the import map. Production builds bundle it from the workspace package.

---

## 16. Editor extras (Phase 5)

- **Visual editor:** in preview builds with `vbLoc: true`, the bundler adds `data-vb-loc="<path>:<line>:<col>"` to every host JSX element. An overlay script in `frame.html` highlights elements on hover and posts `{ type: 'vb:select', loc, tag, text, className }`. The side panel edits text, Tailwind classes (spacing, color, size, weight, align) and `href`/`src`/`alt`. `@vb/codemod` `applyVisualEdit(source, loc, edit)` patches the exact JSX node with `@babel/parser` + `recast`. Each save creates a version with `source: 'visual'`. No credits.
- **Code editor:** Monaco in the editor. Read-only on Free (`assertCan(plan, { kind: 'codeEdit' })` on save). Saves create a version with `source: 'user'`. (Shipped in Phase 2 together with plan gating.)
- **GitHub export (Pro and up):** GitHub App `virtuosobuild`. Job `github.export` creates the repo if missing and writes one commit with the full file tree through the Git Data API (blobs → tree → commit → update ref).
- **Templates:** admins publish a project version as a template. Gallery at `/templates` (public, SEO pages). "Remix" creates a new project from the template version (`source: 'remix'`) and bumps `remix_count`. Launch with 12 official templates.
- **SEO:** production builds prerender each route in `vb.config.json.routes` with `react-dom/server` `renderToString` + `StaticRouter` into `<route>/index.html`, and write `sitemap.xml` and `robots.txt`.
- **Site analytics:** project page shows views and unique visitors for 30 days from Analytics Engine.

---

## 17. Security rules

- Secrets only on the OVH server (`secrets.env` and `app.env` in `/docker/virtuosobuild`) and in Cloudflare settings. Nothing secret in the repo. `.env.example` lists names.
- `apps/web` sets a strict CSP and `frame-ancestors 'none'`.
- The preview iframe and published sites live on `vbsite.app`, never on `virtuosobuild.com`.
- `postMessage` handlers check `event.origin` on both sides.
- Agent tool paths pass `validatePath`. No `..`, no leading `/`, only `[A-Za-z0-9._/-]`, length ≤ 200.
- Rate limits (Redis, sliding window): agent run starts 20 per user per minute; API writes 120 per user per minute; data API 600 per app per minute and 60 per IP per minute for auth routes.
- Stripe webhook signature checked with `STRIPE_WEBHOOK_SECRET`.
- Internal JWTs signed HS256 with `INTERNAL_JWT_SECRET`, 5-minute life, audience checked.
- Admin routes check `user.role = 'admin'` on the server.

---

## 18. Observability and cost control

- Sentry in every app (`SENTRY_DSN_*`). PostHog events: `signup`, `project_created`, `run_finished` (tier, credits, cost), `publish_succeeded`, `publish_held`, `checkout_started`, `subscribed`, `limit_hit` (code).
- `agent_runs` keeps exact token usage and cost for every run.
- Admin economics page (Phase 2) `/admin/economics`: per plan and per tier for the last 30 days — runs, credits charged, raw cost, revenue share, margin.
- Spend alarm: worker cron `ai.spendAlarm` (every 15 minutes) sums `cost_usd_micros` for the last hour. Above `AI_HOURLY_SPEND_ALARM_USD` it emails admins. Above twice that, it sets Redis flag `kill:free-runs` and the agent service rejects new free-plan runs until an admin clears it.

---

## 19. Later (not planned yet)

MCP server for outside agents, two-way GitHub sync, separate dev/live data per app, team roles beyond owner/editor, localization add-on, password-protected sites, a creator marketplace for paid templates, physical Money cards and Money outside the US, subscriptions sold inside user stores. (Payments inside user apps and A/B testing moved to Phases 8 and 7.)

---

## 20. Environment variables

| Name | Used by |
|---|---|
| `DATABASE_URL` | web, agent, worker, data-api |
| `REDIS_URL` | web, agent, worker, data-api |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | web |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | web |
| `INTERNAL_JWT_SECRET` | web, agent, data-api |
| `ANTHROPIC_API_KEY` | agent, worker, data-api |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | web, worker |
| `RESEND_API_KEY`, `EMAIL_FROM` | web, worker, data-api |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | web |
| `IP_HASH_SALT` | web, data-api |
| `CF_ACCOUNT_ID`, `CF_API_TOKEN`, `CF_ZONE_ID`, `CF_KV_HOSTS_ID`, `CF_R2_BUCKET`, `CF_R2_ACCESS_KEY_ID`, `CF_R2_SECRET_ACCESS_KEY` | worker, web |
| `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_APP_SLUG` | web, worker |
| `SENTRY_DSN_WEB`, `SENTRY_DSN_SERVER` | all |
| `POSTHOG_KEY` | web |
| `AI_HOURLY_SPEND_ALARM_USD` | worker |
| `ADMIN_ALERT_EMAILS` | worker |
| `PUBLIC_WEB_URL`, `PUBLIC_AGENT_URL`, `PUBLIC_DATA_URL`, `PUBLIC_PREVIEW_URL`, `SITES_ROOT_DOMAIN` | all |
| `EMAIL_TRANSPORT` (`resend` or `memory`) | web, worker, data-api |
| `CF_R2_FILES_BUCKET`, `CF_R2_CDN_BUCKET`, `PUBLIC_FILES_URL`, `PUBLIC_CDN_URL` | worker, data-api, web (Phase 3–4) |
| `VISITOR_SALT` | site-router (Phase 5) |
| `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET` | web (Phase 5, verifies who installed the GitHub App) |
| `AGENT_MODEL` (`anthropic` or `fake`, never `fake` in production) | agent |

---

## 21. Testing

- Unit tests with Vitest next to source (`*.test.ts`).
- DB tests use `createTestDb()` (PGlite with migrations). No shared state between tests.
- Agent tests use a `FakeModelClient` that replays scripted stream events (`packages/agent-core/src/testing/fake-model.ts`, exported from `@vb/agent-core` so `apps/agent` can run end to end with `AGENT_MODEL=fake`; production refuses it). No real API calls in CI.
- One live smoke test per tier (`pnpm test:live`), run by hand before releases, spends real tokens.
- `apps/site-router` tests run in `@cloudflare/vitest-pool-workers` with in-memory R2/KV.
- End to end (`e2e/`, Playwright, `--trace off`): signup → verify (email captured by a test inbox route in non-production) → create project (fake model) → preview renders "Hello" → publish → site served by a local Wrangler dev server.
### 21.1 Test seed helpers (`@vb/db/testing`)

One shared module, `packages/db/src/testing.ts`. Each phase adds to it. It inserts rows straight through `schema`, so `@vb/db` keeps no internal dependencies.

```ts
// Phase 0
export function seedUser(db: Db, opts?: { email?: string; name?: string; emailVerified?: boolean; role?: 'user' | 'admin' }): Promise<{ userId: string; email: string }>;
export function seedAdmin(db: Db): Promise<{ userId: string; email: string }>;
export function seedWorkspace(db: Db, opts?: { plan?: PlanId; billingInterval?: 'month' | 'year' | null; members?: number }): Promise<{ workspaceId: string; ownerId: string; memberIds: string[] }>;
// Phase 1
export function seedProject(db: Db, opts?: { workspaceId?: string; plan?: PlanId; kind?: ProjectKind }): Promise<{ userId: string; workspaceId: string; projectId: string }>; // no version
export function seedProjectWithFiles(db: Db, files: Record<string, string>, opts?: { workspaceId?: string; plan?: PlanId }): Promise<{ userId: string; workspaceId: string; projectId: string; versionId: string }>;
export function seedProjectWithVersion(db: Db, opts?: { workspaceId?: string; plan?: PlanId }): Promise<{ userId: string; workspaceId: string; projectId: string; versionId: string }>; // small 3-file project
// Phase 2
export function seedRun(db: Db, opts: { workspaceId: string; tier: ModelTier; costUsdMicros: number; creditsCharged: number; creditsRefunded?: number; startedAt?: Date }): Promise<string>;
```

- CI (`.github/workflows/ci.yml`): `pnpm install --frozen-lockfile`, `pnpm biome ci`, `pnpm turbo typecheck test build`. End to end runs on pushes to `main`.

---

## 22. Phases and launch gates

| Phase | Plan file | Delivers | Rough size (2–3 devs) |
|---|---|---|---|
| P0 Foundation | `2026-12-13-p0-foundation.md` | Monorepo, CI, DB, auth, workspaces, app shell, OVH deploy | 1 week |
| P1 Builder core | `2026-12-13-p1-builder-core.md` | Projects, file versions, template, bundler, preview, agent loop, chat UI, version restore | 3 weeks |
| P1.5 Design system and brand | `2026-12-13-p1-5-design-system-brand.md` | Style presets, brand tokens, section library, brand step at project start, Brand tab, workspace brands, `set_theme`, design checks, binary `public/` files | 1.5 weeks |
| P2 Credits and billing | `2026-12-13-p2-credits-billing.md` | Plans, credit buckets, gating, Stripe, top-ups, code editor gating, usage + economics pages, spend alarm | 1.5 weeks |
| P3 Publish, hosting, safety | `2026-12-13-p3-publish-hosting.md` | Build job, R2, site router, subdomains, badge, CSP, scans, reports, moderation, custom domains, sleeping sites, signup checks | 2.5 weeks |
| P4 App backend | `2026-12-13-p4-app-backend.md` | Entities, data API, app-user auth, SDK, files, AI and email integrations, agent app mode | 3 weeks |
| P5 Editor and growth | `2026-12-13-p5-editor-growth.md` | Visual editor, GitHub export, templates gallery, prerender + sitemap, site analytics | 3 weeks |
| P6 Brand, media, content | `2026-12-13-p6-brand-media-content.md` | Free bug fixes, action credits, brand builder, AI images and video, blog builder and autopilot | 3 weeks |
| P7 SEO, launch, growth | `2026-12-13-p7-seo-launch-growth.md` | Keyword data, programmatic pages, GEO, SEO audits, launch kit, growth agent, A/B testing | 3.5 weeks |
| P8 Commerce | `2026-12-13-p8-commerce.md` | Stripe Connect, payment links, invoices, store with Printful and CJ, bookings, SDK commerce calls | 4 weeks |
| P9 Agency and business services | `2026-12-13-p9-agency-services.md` | Agency plan, client workspaces, white label, client billing, handover, human finish, formation referral, Money | 4 weeks |
| P10 Automations and agents | `2026-12-18-p10-automations-agents.md` | Activepieces fork with workspace tenancy, limits and credits, VirtuosoBuild pieces, agents, brand (section 27) | 11–13 weeks (1-week spike first) |

- **Private beta** (invite list, real payments on): after P3.
- **Public launch:** after P4, once the economics page shows margin at or above goal 4 for two weeks of beta use.
- P5 ships in pieces after launch.
- P6 starts right after launch. P7 and P8 can run in parallel. P9 needs P8's Stripe Connect work.
- P10 needs P4, P6 and P7. Its commerce triggers need P8. It can start once P8 is done, in parallel with P9.

---

## 23. Risks

| Risk | What we do |
|---|---|
| AI cost runs higher than credit price | Per-run cost tracking from day one; credit costs per tier are one constant to change; spend alarm with kill switch |
| Haiku 5.5 output quality too low for the free tier | Phase 1 includes a 20-prompt quality check on all three tiers before Phase 2 starts |
| esm.sh downtime breaks previews | Pin versions; mirror the allowlisted packages to `cdn.virtuosobuild.com/npm/` in Phase 3 and switch the import map base by env |
| Phishing gets through | Separate domain on the Public Suffix List, strict CSP on free sites, scans, reports, auto-hold |
| Users want npm packages we do not allow | Track `add_dependency` errors; grow the allowlist each month |
| Preview writes into live app data | Documented v1 limit; dev/live split is in Later |
| Cloudflare for SaaS apex domain limits | Launch with `www` + redirect guidance |

---

## 24. Decisions made while writing the phase plans

The phase plans had to settle these points. They are part of the spec now.

**Packages and files**
- `@vb/billing` is created in Phase 1 with `MODEL_TIERS`, `MODEL_PRICES` and `costUsdMicros` (rounded with `Math.round`). Phase 2 adds plans, credits and Stripe to it.
- `PlanLimits` field names are fixed by Phase 2 Task 1: `monthlyCredits`, `dailyCreditCap`, `modelTiers`, `maxProjects`, `maxPublishedSites`, `customDomains`, `badge`, `bandwidthGb`, `maxEditors`, `maxAppRecords`, `appStorageMb`, `integrationCallsPerMonth`, `codeEdit`, `githubExport`, `canBuyTopups`, `sitesSleep`, `restrictedCsp`. `@vb/billing/plans` is a client-safe subpath with no database code.
- The preview frame source lives in `apps/web/preview-frame/` and builds to `apps/web/preview-frame/dist/frame.html`. Phase 3 uploads that file to R2 `_preview/frame.html`. Locally it is served on port 3005.
- `@vb/cloudflare` also holds the shared hosting operations (`siteHostnames`, `hostEntryFor`, `syncSiteHosts`, `syncWorkspaceSites`, `activateDeploy`), so it depends on `@vb/db`. The Worker imports types only, from `@vb/cloudflare/types`.
- `EntitySchema`, `EntityRules`, `parseEntityFile` and `validateRecordData` live in `@vb/shared`. `syncEntities` lives in `@vb/project-fs`.
- `apps/web/src/server/http.ts` also has `RateLimitedError` (429, Phase 3) and `requireAdmin()` lives in `apps/web/src/server/admin.ts` (first phase that needs it creates it).

**Agent runs**
- A turn that hits `max_tokens` while it has tool calls does not run those tools. The run ends `done` if files changed, otherwise `failed` with error `max_tokens`.
- A run that fails or is canceled after writing files still saves a version, with summary prefix `Partial: `, and keeps its charge.
- `esm.sh` URLs add `&external=react,react-dom` for every package except React itself, so the preview has one copy of React.
- `define_entity` takes fields as an array (strict tool schemas need fixed keys) and turns them into the map in section 15.1. It is always in `TOOLS` so the tool list never changes and the cache prefix stays stable.

**Billing**
- The kill switch for free runs answers HTTP 503 with code `internal` and the message "Free building is paused for a few minutes. Please try again soon."
- Credits refunded into a bucket that already expired come back as a `bonus` bucket that lasts 7 days.
- For yearly billing, each monthly grant expires at the next grant date.
- `downgradeToFree` takes `DowngradeHooks`. Phase 2 ships no-op hooks. Phase 3 fills them with `syncWorkspaceSites` and custom hostname deletion.
- One credit test runs on real Postgres (`TEST_PG_URL`) to prove row locking, since PGlite cannot.

**Publishing and safety**
- Held deploys are uploaded to R2 too, so an admin approval goes live at once.
- The moderation queue shows a text excerpt of the page in place of a screenshot.
- If the classifier call fails, `classifier` is `null` and any `high` finding means `hold` on every plan.
- `createAuth` takes an optional `signupGuard` (Turnstile, disposable email, IP limit) and checks `user.banned_at` when a session is created.

**App backend**
- `POST /internal/preview-session` on the data API, called by `apps/web` with an internal token for audience `data-api`, creates the builder's preview admin session.
- `email.send` may send to the caller, any app admin, or the workspace owner.
- When an entity file is deleted, its `app_entities` row stays and is reported as orphaned. Its records are kept.
- The `where` filter has no `$or` / `$and` in v1.
- `useIntegrationCall(db, { workspaceId, plan, now })` in `@vb/billing` counts integration calls.
- `@vb/sdk` is added to the worker image's installed packages in Phase 4.

**Editor and growth**
- GitHub export writes to a repo the user picks (or creates on GitHub first). An installation token cannot create repos on personal accounts. Empty repos get a first README commit.
- Prerendering runs user code on the server inside `isolated-vm` (no Node APIs, memory and time limits). `@vb/bundler` gains `bundleForPrerender`. The template's `main.tsx` uses `hydrateRoot` when the root already has markup.
- `sitemap.xml` and `robots.txt` are built by the site router per request host, so custom domains stay correct without a rebuild. Each deploy writes a `routes.json`.
- The site router adds a third Analytics Engine blob, `visitorHash` (`sha256(ip + userAgent + day + VISITOR_SALT)`), for unique visitor counts.
- The preview overlay protocol adds `vb:hover`, `vb:inspect`, `vb:inspect-exit` and `vb:flash`. The frame reads its allowed parent origin from a `data-parent-origin` attribute set at upload time.

**Phase 1.5**
- `@vb/shared` adds `STYLE_PRESET_IDS`, `hexColorSchema`, `brandPaletteSchema`, `brandFontsSchema`, `designTokensSchema`, `brandInputSchema`, `designWarningSchema` and the `DesignWarning` type (moved here from `@vb/design` so `AgentEvent` can use it; `@vb/design` re-exports it). `AgentEvent` adds `{ type: 'design.warnings'; runId: string; warnings: DesignWarning[] }`. `agent_runs` adds `design_warnings jsonb null`; the next run of the project gets them in a `<design_warnings>` block (at most 20). `RunInput` adds `designWarnings?`.
- Binary project files move here from Phase 6: `BINARY_PREFIX`, `encodeBinary`, `decodeBinary`, `isBinaryContent`, `binaryByteLength`, `checkFileSizes` in `@vb/project-fs`, and `PATH_RULES.maxBinaryFileChars` (1,000,000) and `maxBinaryProjectChars` (15,000,000). `WorkingTree` text limits skip binary files. `read_file` on a binary file returns `(binary file, N bytes)`; `write_file` and `edit_file` refuse binary content.
- `BRAND_MANAGED_PATHS` (`src/theme.css`, `public/logo.svg|png|webp`) are refused by `validatePath(…, 'write')` with a reason that names `set_theme`.
- Logo uploads are at most 700 KB so the `base64:` form fits the binary file limit (this replaces "1 MB" in 26.1). SVG logos pass `sanitizeSvg` (in `@vb/design`) and are stored as plain text in `public/logo.svg`; PNG and WebP are checked by magic bytes.
- `src/theme.css` starts with `/* vb-tokens <JSON> */`; `readBrand` reads the tokens from that line. `index.html` holds font links between `<!-- vb-fonts -->` and `<!-- /vb-fonts -->`.
- `@vb/design` also exports `FONT_FAMILIES`, `fontStack`, `normalizeHex`, `readableOn`, `mixHex`, `sanitizeSvg`, `LOGO_COMPONENT_SOURCE` and `INDEX_CSS_BRAND_BLOCK` (the template uses the same two strings). `applyBrand` upgrades Phase 1 projects by adding the theme import, the `@theme inline` block and `Logo.tsx` when they are missing.
- `@vb/bundler` adds `collectPublicAssets` (every file under `public/`, text or binary). Preview: `.json` imports load as JSON, the `vb-fonts` block is placed at the start of the preview HTML, and `previewCompileCss` inlines local `@import "./x.css"` from `src/index.css`. `vb:render` adds `publicAssets: Record<string, { type: string; b64: string }>`; the frame maps those paths to blob URLs with a `MutationObserver`.
- Template tokens map to Tailwind names `bg-primary` and the other shadcn color names, `rounded-brand`, `rounded-button`, `shadow-brand`, `font-heading`, `font-body` and `py-section`. The template `button.tsx` sets `data-slot="button"` and `data-variant`.
- `TOOLS` appends `set_theme` last in Phase 1.5. `SYSTEM_PROMPT_VERSION` becomes `p1.5-2026-12-13`.
- `apps/web`: `guessBusinessName` (`features/brand/guess-name.ts`), `defaultBrand`, `validateBrandInput`, `resolveBrand`, `setProjectBrand` and the brand kit functions live in `apps/web/src/server/brand.ts`. `BadRequestError` (400) joins `http.ts` if Phase 0 did not add it. `seedBrandKit(db, { workspaceId, tokens, projectId?, presetId?, name? })` joins `@vb/db/testing`.

**Phase 6**
- `ContentFrontmatter` adds `draft?: boolean`. Draft files show in preview and never ship in production builds, routes or sitemaps.
- `credit_actions` adds `cost_usd_micros bigint default 0` and `created_at`. `brand_kits` (from Phase 1.5) adds `logo_asset_id` and `logo_options jsonb default '[]'` (the 4 logo asset IDs). AI kits fill the Phase 1.5 `tokens` column (`DesignTokens`, preset picked by the model) and are applied with `applyBrand`. The `brandKits` limit counts only saved workspace brands (`project_id is null`); per-project brands from the brand step never count.
- `@vb/billing` adds `chargeAction`, `refundAction` (no-op when already refunded), `finishAction` (stores real cost), `useFreeFix` and `releaseFreeFix`. Action credits count toward the Free daily cap. The spend alarm and economics page include action cost; economics rows gain `mode`.
- `PlanCheck` adds `{ kind: 'feature'; feature }`, `{ kind: 'brandKitCount'; current }`, `{ kind: 'seoPageCount'; current; adding }`, `{ kind: 'blogAutopilot'; postsThisMonth }`, `{ kind: 'abTestCount'; current }`, `{ kind: 'clientWorkspaceCount'; current }`. `PLAN_ORDER` ends with `agency`; checkout does not sell `agency` until Phase 9.
- `@vb/project-fs` adds `commitFiles` (applies changes on top of the latest version under a row lock). Agent runs save through it, so a run never drops files a job committed while it was running. Binary `public/` files come from Phase 1.5; Phase 6 adds no binary rules.
- Fix runs: build errors are read from `deploys.error` on the server (the client sends only `deployId`); preview error text is cut to 2,000 characters, stack to 4,000, note to 200. Fix runs cannot call `add_dependency`, `define_entity` or `generate_image`. A fix run that fails with no changes gives the free fix back.
- `RunInput` adds `mode?`, `maxTurns?` and `hostTools?` (`generateImage`). `generate_image` is the last entry in `TOOLS`, writes only `public/images/*.webp`, charges `image.draft`, and is offered only in `build` runs. `SYSTEM_PROMPT_VERSION` becomes `p6-2026-12-13`.
- `@vb/agent-core` exports `runStructured` (one forced strict tool call, zod-checked) for worker jobs.
- Fonts are mirrored to `vb-cdn` at `fonts/<slug>/<weight>.woff2` plus `fonts/<slug>.css`. `@vb/design` `fontLinks(fonts, opts?)` and `applyBrand(files, brand, opts?)` take an optional `fontBaseUrl`; with it, sites link the CDN CSS in place of Google Fonts. `RunInput.fontBaseUrl` passes it to `set_theme`. Web, agent and worker set it to `PUBLIC_CDN_URL + '/fonts'` (the agent gets `PUBLIC_CDN_URL` in this phase). The Phase 3 CSP allowance for Google Fonts stays for older sites.
- `readRoutes` adds content routes (`/blog`, `/blog/<slug>`, `/<page slug>`), capped at 2,050 on top of the 50 config routes. Each content route gets its own title and description.
- `queueDeployForSite` lives in `@vb/cloudflare` and is shared by publishing and `content.publish`.
- Autopilot posts start with slug `draft-<id>` and get their real slug from the written title.
- `FAL_MODE` (`live` or `fake`, never `fake` in production) for agent and worker.

**Phase 7**
- Phase 7 adds no `PlanCheck` kinds. It uses Phase 6's `seoPageCount`, `abTestCount` and `feature` checks and Phase 6's action helpers `chargeAction(db, { workspaceId, plan, action, refTable, refId }) → { actionId, credits }` and `refundAction(db, actionId)`.
- `vb.config.json.business` is checked by `vbBusinessSchema` / `readBusiness` in `@vb/shared`. `SeoIssue`, `SeoIssueCode` and `SeoPattern` also live in `@vb/shared`.
- `seo_page_sets` adds `error text null`. `experiments` adds `b_version_id`, and `b_deploy_id` is null until the variant build is queued.
- `deploys` adds `purpose text not null default 'publish'` (`'publish' | 'variant'`) and the status `'ready'` (built and uploaded, not live). A variant deploy never calls `activateDeploy`. `hostEntryFor` takes an optional 4th argument, the running experiment.
- `routes.json` adds `assetBytes`. Each deploy also writes `llms.json`; the site router builds `/llms.txt` per host from it with `buildLlmsTxt`. JSON-LD written at build time uses the literal `{{origin}}`, which the router replaces per host. The router adds a canonical link when a page has none.
- `@vb/cloudflare` adds `r2.getText(key)`, `analytics.experimentStats`, `analytics.weekSummary` and `analytics.goalCounts`.
- Site router Analytics Engine points: `vb_visits` blobs are `[siteId, country, visitorHash, variant, experimentId, path]`; `vb_events` blobs are `[siteId, experimentId, variant, goal, visitorHash]`. Binding `EVENTS`. The router injects `/_vb/t.js` into every live HTML page. During an experiment, HTML is served with `cache-control: no-store`.
- Republishing a site stops its running experiment.
- Agent runs started from a growth proposal use `mode: 'growth'` and are charged like `build` runs.
- The spend alarm and economics page include `growth_reports.cost_usd_micros`.
- Capybaroar API paths in the Phase 7 plan are assumed and must be checked against Capybaroar's docs before Task 15.

**Phase 8 (commerce)**
- New table `store_settings` (`project_id` PK, `currency` default `'usd'`, `shipping_cents`, `free_shipping_over_cents null`, `ship_countries text[]` default `{US}`, `next_order_number`, `support_email null`). Shipping is one flat rate per store in v1.
- Stripe sends commerce events through two endpoints at the same URL `/api/stripe/connect-webhook`: the Connect endpoint (`STRIPE_CONNECT_WEBHOOK_SECRET`, `account.updated`) and a platform endpoint (`STRIPE_COMMERCE_WEBHOOK_SECRET`, checkout, refund and invoice events). Every commerce Checkout Session has `metadata.vb_kind` (`'order' | 'booking'`), `vb_ref`, `vb_project`. The Phase 2 webhook ignores sessions that have `vb_kind`.
- `Mailer.send` accepts `attachments` (`{ filename, content /* base64 */, contentType }[]`) and `replyTo`. `@vb/cloudflare` `r2.presignGet(bucket, key, expiresSec, downloadName)` gives 24-hour digital download links.
- Hosted pages on `virtuosobuild.com`: `/o/[orderId]?token=` (order status) and `/b/[bookingId]?t=` (manage or cancel a booking), so emails work even when the user's site has no such page.
- Store and booking data API routes are public and never send the app-user token. Success and cancel URLs must use the request `Origin`, which must be one of the project's own hosts or `preview.vbsite.app`.
- The agent's first message gets a `<commerce>` block right after `<project>` (products, services, payment links, ready state). `staticScan` adds rule `fake_checkout` (high).
- Phase 8 uses Phase 6's `{ kind: 'feature'; feature: FeatureFlag }` check. Seed helpers `seedConnectAccount`, `seedStore`, `seedBookingService` (and `migrateFresh` if missing) join `@vb/db/testing`.

**Phase 9 (agency and business services)**
- Phase 9 uses Phase 6's `{ kind: 'clientWorkspaceCount'; current: number }` check (→ `client_workspace_limit`). `parseLookupKey` also returns `{ kind: 'wholesale'; plan }` and `{ kind: 'finish'; package }`. `WHOLESALE_PRICE_CENTS` (`starter` 750, `pro` 1950, `business` 4450) lives in `@vb/billing`.
- Wholesale seats go on a separate monthly subscription (`metadata.vb_kind = 'wholesale'`), so yearly agency plans work. `agencies` adds `wholesale_subscription_id text null` and `app_domain_updated_at timestamptz null`. The Stripe webhook ignores wholesale subscriptions when it sets a workspace plan and reads the plan from the item whose lookup key is a plan key. `WebhookDeps` gains optional `onPlanChanged` and `onFinishPaid` hooks.
- `finish_orders.status` adds `'pending_payment'`. The row is made when checkout starts and becomes `paid` on `checkout.session.completed` (`metadata.kind = 'finish'`).
- Agency access to client workspaces (role `editor`) and designer access to a project (while a `finish_orders` row is `assigned`, `in_progress` or `review`) are computed by `@vb/agency` (`resolveWorkspaceRole`, `canAccessProject`). Neither writes `workspace_members` rows. `getProjectForUser` and the agent service use `canAccessProject`.
- `requireWorkspace(user)` reads cookie `vb_ws` (set by `POST /api/workspaces/switch`) and falls back to the personal workspace when the user cannot open it.
- White label: `resolveWhiteLabel` checks the request host (active agency domain only), then cookie `vb_wl` (set by `/a/<agency workspace slug>`), then the current workspace's `agency_id`. Branding applies only while the agency workspace is on the `agency` plan. `Mailer.send` takes optional `fromName`; `createMailer` takes an optional `fetchImpl`. `createAuth` takes optional `trustedOrigins`, fed with active agency domains (Redis cache `wl:origins`, 60 s).
- New env vars `AGENCY_DOMAIN_TARGET` (the CNAME target shown for agency editor domains, `cname.vbsite.app`) and `AGENCY_ORIGIN_HOST` (`app-origin.vbsite.app`). Test-only flags `VB_FAKE_STRIPE` and `VB_FAKE_AGENCY_DOMAINS` are refused in production.
- When an agency's subscription is deleted, its client workspaces run `downgradeToFree` and lose `wholesale_plan`, but keep `agency_id` so the agency can still hand them over.
- Seed helpers added to `@vb/db/testing`: `seedAgency`, `seedClientWorkspace`, `seedDesigner`, `seedFinishOrder`.

---

## 25. Business suite and growth (Phases 6–9)

From Phase 6 on, VirtuosoBuild becomes a business in a box. A user gets a brand, a site or app, content, search traffic, a launch, a store, bookings, payments, a business bank account and help forming the company, all in one place. Pitch: **"Other AI builders make you a site. VirtuosoBuild gets it customers."**

| Feature | Phase | Built on |
|---|---|---|
| Free bug fixes | P6 | Agent run `mode: 'fix'` |
| AI brand builder (logo, colors, fonts, voice) | P6 | fal.ai + Claude Haiku 5.5 |
| AI images and video in the editor | P6 | fal.ai |
| AI blog builder and blog autopilot | P6 | Claude Sonnet 5.5 + `content/` files |
| SEO with real keyword data | P7 | DataForSEO |
| Programmatic pages (service, city, comparison) | P7 | `content/pages/` files |
| GEO (AI search visibility) | P7 | `llms.txt`, JSON-LD, Claude + Gemini answer checks |
| SEO audit on every deploy | P7 | Worker job `seo.audit` |
| Launch kit (social launch posts) | P7 | Capybaroar API |
| Growth agent (weekly report and fixes) | P7 | Worker cron + Claude Sonnet 5.5 |
| A/B testing | P7 | Site router traffic split |
| Payments (payment links, invoices, checkout) | P8 | Stripe Connect Express |
| Store (own, print on demand, dropshipping) | P8 | Stripe Connect + Printful + CJdropshipping |
| Bookings | P8 | Data API + Resend reminders |
| Agency mode (client workspaces, white label, client billing, handover) | P9 | New `agency` plan + Stripe Connect |
| Human finish (designer polish add-on) | P9 | Stripe Checkout + designer queue |
| Business formation | P9 | Partner referral (doola) |
| Money (business account and cards, US only) | P9 | Stripe Financial Accounts + Stripe Issuing |

### 25.1 New decisions

| ID | Decision | Default | Other options |
|---|---|---|---|
| D21 | Image and video models | fal.ai: `fal-ai/flux/schnell` (draft images), `fal-ai/flux-pro/v1.1` (final images, logos), `fal-ai/kling-video/v2.1/standard/image-to-video` (5 s video) | Replicate |
| D22 | Keyword and SERP data | DataForSEO (Keywords Data + SERP + Labs APIs) | Semrush API, Ahrefs API |
| D23 | Social posting for the launch kit | Capybaroar API (sister product), one Capybaroar brand per workspace | Metricool, Ayrshare |
| D24 | Payments inside user sites and apps | Stripe Connect Express accounts, destination charges with `application_fee_amount` | Stripe Standard accounts, Lemon Squeezy |
| D25 | Print on demand | Printful API (OAuth per workspace) | Printify |
| D26 | Dropshipping | CJdropshipping API (API key per workspace) | AliExpress DS |
| D27 | Business formation partner | doola referral link with our partner code | Stripe Atlas, Northwest |
| D28 | Money (business account, cards) | Stripe Financial Accounts + Stripe Issuing on the connected account, US only, behind `MONEY_ENABLED` | Unit, Column |
| D29 | Agency custom editor domain | Cloudflare for SaaS custom hostnames on `vbsite.app`, sent to the OVH server through `app-origin.vbsite.app` | Traefik with a Let's Encrypt certificate per domain |
| D30 | Second engine for GEO checks | Gemini (`gemini-2.5-flash`) next to Claude Haiku 5.5 | OpenAI |
| D31 | Stored third-party tokens | AES-256-GCM with `SECRETS_ENCRYPTION_KEY` in `@vb/secrets` | KMS |

### 25.2 Plans: the `agency` plan and new limits

`PlanId` becomes `'free' | 'starter' | 'pro' | 'business' | 'agency'`. Agency limits for the rows already in table 3.1:

| Limit (table 3.1 row) | Agency |
|---|---|
| Price, billed monthly / yearly (USD/mo) | 199 / 166 |
| Monthly credits | 6,000 |
| Model tiers | `fast`, `smart`, `max` |
| Projects | unlimited |
| Published sites | 150 |
| Custom domains | 1 per site |
| Badge | no |
| Bandwidth per month | 1,000 GB |
| Editors per workspace | 25 |
| App records | 2,000,000 |
| App file storage | 300 GB |
| Integration calls per month | 150,000 |
| Code edit, GitHub export, top-ups | yes |
| Sites sleep, restricted CSP | no |

New `PlanLimits` fields (added to `packages/billing/src/plans.ts`):

| Field | Free | Starter | Pro | Business | Agency |
|---|---|---|---|---|---|
| `freeFixesPerDay` | 3 | 20 | 50 | 100 | 300 |
| `brandKits` (`null` = unlimited) | 1 | 3 | null | null | null |
| `mediaVideo` | no | no | yes | yes | yes |
| `seoTools` (keywords, audits, GEO) | no | yes | yes | yes | yes |
| `seoPagesPerSite` | 0 | 25 | 200 | 1,000 | 1,000 |
| `blogAutopilotPostsPerMonth` | 0 | 4 | 12 | 30 | 100 |
| `launchKit` | no | yes | yes | yes | yes |
| `growthAgent` | no | no | yes | yes | yes |
| `abTests` (running at once) | 0 | 0 | 3 | 10 | 25 |
| `commerce` (payments, store) | no | yes | yes | yes | yes |
| `bookings` | no | yes | yes | yes | yes |
| `platformFeeBps` (our cut of each sale) | — (locked) | 200 | 100 | 50 | 50 |
| `money` | no | yes | yes | yes | yes |
| `humanFinish` | no | yes | yes | yes | yes |
| `whiteLabel` | no | no | no | no | yes |
| `clientWorkspaces` | 0 | 0 | 0 | 0 | 50 |

`platformFeeBps` is `null` on Free. Stripe lookup keys added in section 14: `agency_month`, `agency_year`, `wholesale_starter_month`, `wholesale_pro_month`, `wholesale_business_month`, `finish_polish`, `finish_full`.

### 25.3 Credit costs for actions

AI actions outside chat cost credits from the same buckets. Numbers live in `ACTION_CREDITS` in `packages/billing/src/actions.ts`.

| `CreditAction` | Credits | What it covers | Expected raw cost |
|---|---|---|---|
| `brand.generate` | 4 | 4 logo options, palette, font pair, voice notes | about $0.20 |
| `image.draft` | 1 | one `flux/schnell` image | about $0.003 |
| `image.final` | 2 | one `flux-pro` image | about $0.05 |
| `video.generate` | 25 | one 5 s image-to-video clip | about $0.50 |
| `blog.post` | 6 | one SEO post (Sonnet) + one cover image | about $0.15 |
| `seo.keywords` | 2 | one keyword research job (up to 100 ideas) | about $0.08 |
| `seo.pages` | 5 | one batch of up to 25 programmatic pages (Haiku) | about $0.05 |
| `geo.check` | 3 | one check of up to 10 questions on 2 engines | about $0.06 |
| `launch.kit` | 5 | posts for up to 5 networks + 2 images | about $0.12 |

Free (0 credits): fix runs (capped by `freeFixesPerDay`), the weekly growth report, SEO audits, A/B test results, booking reminders, order emails.

`spendCredits` gains `reason: 'action'` with `refId` = the action row ID. `credit_ledger.reason` adds `'action'`. Refund rule: an action that fails before producing its output is refunded in full.

### 25.4 New shared names (`@vb/shared`)

```ts
export type PlanId = 'free' | 'starter' | 'pro' | 'business' | 'agency';
export type RunMode = 'build' | 'fix' | 'growth';
export type FeatureFlag =
  | 'mediaVideo' | 'seoTools' | 'launchKit' | 'growthAgent' | 'commerce'
  | 'bookings' | 'money' | 'humanFinish' | 'whiteLabel';
export type CreditAction =
  | 'brand.generate' | 'image.draft' | 'image.final' | 'video.generate' | 'blog.post'
  | 'seo.keywords' | 'seo.pages' | 'geo.check' | 'launch.kit';

// LimitCode adds:
//   'feature_locked' | 'fix_limit' | 'brand_kit_limit' | 'seo_page_limit'
//   | 'blog_autopilot_limit' | 'ab_test_limit' | 'client_workspace_limit'
// LimitError gains an optional 4th argument `feature?: FeatureFlag`, and ApiErrorBody.error gains `feature?: FeatureFlag`.

// AgentToolName adds 'generate_image' (Phase 6). It is in TOOLS from Phase 6 on.

// BrandPalette, BrandFonts and DesignTokens come from Phase 1.5 (section 26.3).
export type ContentFrontmatter = {
  title: string; description: string; slug: string; date: string /* ISO */; cover?: string;
  tags?: string[]; kind: 'post' | 'page'; schema?: 'Article' | 'Service' | 'LocalBusiness' | 'Product' | 'FAQPage';
};
export type GrowthProposal = {
  id: string; kind: 'copy' | 'seo' | 'content' | 'speed' | 'experiment' | 'launch';
  title: string; why: string; prompt: string /* text for an agent run */; impact: 'low' | 'medium' | 'high';
};
```

`JOBS` adds: `mediaGenerate: 'media.generate'`, `brandGenerate: 'brand.generate'`, `blogWrite: 'blog.write'`, `blogAutopilot: 'blog.autopilot'`, `contentPublish: 'content.publish'`, `seoKeywords: 'seo.keywords'`, `seoPages: 'seo.pages'`, `seoAudit: 'seo.audit'`, `geoCheck: 'geo.check'`, `launchSchedule: 'launch.schedule'`, `growthWeekly: 'growth.weekly'`, `experimentsDecide: 'experiments.decide'`, `commerceFulfill: 'commerce.fulfill'`, `commerceTracking: 'commerce.tracking'`, `bookingsRemind: 'bookings.remind'`, `agencyBillingSync: 'agency.billingSync'`, `finishSla: 'finish.sla'`.

`PATH_RULES.writableRoots` adds `'content/'`. `VersionSource` adds `'content'` (blog and page publishing) and `'designer'` (human finish).

### 25.5 New packages

| Package | Phase | Holds |
|---|---|---|
| `@vb/secrets` | P6 | `encryptSecret(plain, key)`, `decryptSecret(blob, key)` (AES-256-GCM, base64 `iv.tag.data`) |
| `@vb/media` | P6 | fal.ai client, `generateImage`, `generateVideo`, `generateLogoSet`, R2 upload of results |
| `@vb/design` | P1.5 | Presets, `FONT_PAIRS`, contrast rules, `applyBrand`, design checks (section 26.3). Phase 6 adds `copyFontsToCdn` and uses `applyBrand` for AI brands |
| `@vb/content` | P6 | frontmatter parse and write, `listContent(files)`, `postFile(...)`, slug rules |
| `@vb/seo` | P7 | DataForSEO client, page set generator, audit rules, JSON-LD builders, `buildLlmsTxt` |
| `@vb/growth` | P7 | Capybaroar client, growth report builder, experiment stats (two-proportion z-test) |
| `@vb/commerce` | P8 | Stripe Connect helpers, Printful client, CJ client, order state machine, booking slot calculator |
| `@vb/agency` | P9 | white label resolution, wholesale math, handover rules |

Dependency direction stays the same: these packages depend on `@vb/shared`, `@vb/db`, `@vb/billing` and `@vb/secrets` only. `@vb/bundler` depends on `@vb/content` for the content plugin.

### 25.6 Data model additions

`schema/agent.ts`: `agent_runs` adds `mode text not null default 'build'` (`RunMode`).

`schema/workspaces.ts`: `workspaces` adds `agency_id text null → agencies.id`, `wholesale_plan text null`. `user.role` adds `'designer'`.

`schema/brand.ts` (created in P1.5, section 26.6; P6 adds to it):
- `brand_kits`: P6 adds `logo_asset_id null` and `logo_options jsonb default '[]'`, and fills `voice` (tone notes, max 600 chars).
- `media_assets`: `id`, `workspace_id`, `project_id null`, `kind` (`'image' | 'video' | 'logo'`), `quality` (`'draft' | 'final'`), `prompt text`, `model text`, `status` (`'queued' | 'ready' | 'failed'`), `r2_key null`, `content_type null`, `width int null`, `height int null`, `duration_ms int null`, `fal_request_id null`, `cost_usd_micros bigint default 0`, `credits_charged int`, `error null`.
- `credit_actions`: `id`, `workspace_id`, `action` (`CreditAction`), `credits int`, `status` (`'charged' | 'refunded'`), `ref_table text`, `ref_id text`. One row per charged action. Ledger `ref_id` points here.

`schema/content.ts` (P6):
- `blog_posts`: `id`, `project_id`, `slug`, `title`, `description`, `keyword_id null`, `cover_asset_id null`, `status` (`'draft' | 'scheduled' | 'published' | 'failed'`), `publish_at null`, `published_at null`, `published_version_id null`, `source` (`'user' | 'ai' | 'autopilot'`), unique (`project_id`, `slug`). The post body lives in the project file `content/blog/<slug>.md`; this table holds the schedule and status.
- `blog_settings`: `project_id primary key`, `autopilot bool default false`, `posts_per_month int`, `topics text[]`, `tone text`, `next_run_at timestamptz null`.

`schema/seo.ts` (P7):
- `seo_keywords`: `id`, `project_id`, `keyword`, `location_code int`, `language_code`, `search_volume int`, `difficulty int null`, `cpc_cents int null`, `intent text null`, `status` (`'idea' | 'targeted' | 'used'`), `fetched_at`, unique (`project_id`, `keyword`, `location_code`).
- `seo_page_sets`: `id`, `project_id`, `pattern` (`'service_city' | 'service' | 'comparison' | 'custom'`), `variables jsonb` (`{ services: string[]; cities: string[]; competitors: string[] }`), `page_count int`, `status` (`'generating' | 'ready' | 'failed'`), `version_id null`.
- `seo_audits`: `id`, `project_id`, `deploy_id`, `score int` (0–100), `issues jsonb` (`SeoIssue[]`).
- `geo_checks`: `id`, `project_id`, `question text`, `engine` (`'claude' | 'gemini'`), `mentioned bool`, `cited bool`, `answer_excerpt text`, `checked_at`.
- `search_console_links`: `project_id primary key`, `site_url`, `refresh_token_enc text`, `connected_at`.

`schema/growth.ts` additions (P7):
- `social_links`: `workspace_id primary key`, `capybaroar_brand_id`, `connected_channels jsonb`, `updated_at`.
- `launch_campaigns`: `id`, `project_id`, `status` (`'draft' | 'scheduled' | 'posted' | 'failed'`), `posts jsonb` (`{ channelId, network, text, mediaAssetIds, scheduledAt }[]`), `capybaroar_post_ids jsonb null`, `credits_charged int`.
- `growth_reports`: `id`, `project_id`, `week_start date`, `metrics jsonb`, `proposals jsonb` (`GrowthProposal[]`), `emailed_at null`, `cost_usd_micros bigint`, unique (`project_id`, `week_start`).
- `experiments`: `id`, `site_id`, `name`, `status` (`'draft' | 'running' | 'stopped' | 'decided'`), `goal` (`'click' | 'form_submit' | 'purchase' | 'booking'`), `goal_selector text null`, `split_pct int` (share of visitors who see B, 10–90), `a_deploy_id`, `b_deploy_id`, `winner null` (`'a' | 'b'`), `started_at null`, `ended_at null`. At most one running experiment per site.

`schema/commerce.ts` (P8):
- `connect_accounts`: `workspace_id primary key`, `stripe_account_id unique`, `charges_enabled bool`, `payouts_enabled bool`, `details_submitted bool`, `country`, `default_currency`, `updated_at`.
- `supplier_links`: `workspace_id`, `provider` (`'printful' | 'cj'`), `credentials_enc text`, `external_store_id null`, `connected_at`, PK (`workspace_id`, `provider`).
- `products`: `id`, `project_id`, `slug`, `name`, `description`, `images jsonb` (`string[]` asset IDs or URLs), `price_cents`, `currency`, `compare_at_cents null`, `kind` (`'physical' | 'digital' | 'pod' | 'dropship'`), `source` (`'manual' | 'printful' | 'cj'`), `external_id null`, `inventory int null`, `digital_r2_key null`, `status` (`'draft' | 'active' | 'archived'`), unique (`project_id`, `slug`).
- `product_variants`: `id`, `product_id`, `name`, `options jsonb`, `price_cents`, `sku null`, `external_variant_id null`, `inventory int null`.
- `orders`: `id`, `project_id`, `number int` (per project, unique with `project_id`), `customer_email`, `customer_name`, `shipping_address jsonb null`, `status` (`'pending' | 'paid' | 'fulfilling' | 'shipped' | 'delivered' | 'canceled' | 'refunded'`), `subtotal_cents`, `shipping_cents`, `tax_cents`, `total_cents`, `platform_fee_cents`, `currency`, `stripe_checkout_session_id unique`, `stripe_payment_intent_id null`, `access_token_hash`, `paid_at null`.
- `order_items`: `id`, `order_id`, `product_id`, `variant_id null`, `name`, `quantity`, `unit_price_cents`.
- `fulfillments`: `id`, `order_id`, `provider` (`'printful' | 'cj' | 'manual' | 'digital'`), `external_order_id null`, `status` (`'pending' | 'submitted' | 'in_production' | 'shipped' | 'delivered' | 'failed'`), `carrier null`, `tracking_number null`, `tracking_url null`, `cost_cents null`, `error null`.
- `payment_links`: `id`, `project_id null`, `workspace_id`, `title`, `amount_cents`, `currency`, `stripe_payment_link_id`, `url`, `active bool`.
- `invoices`: `id`, `workspace_id`, `customer_email`, `customer_name`, `items jsonb`, `total_cents`, `currency`, `status` (`'draft' | 'open' | 'paid' | 'void'`), `stripe_invoice_id unique null`, `hosted_url null`, `due_date date`.
- `booking_services`: `id`, `project_id`, `slug`, `name`, `description`, `duration_min`, `buffer_min default 0`, `price_cents default 0`, `deposit_cents default 0`, `location` (`'in_person' | 'video' | 'phone'`), `location_detail`, `active bool`, unique (`project_id`, `slug`).
- `booking_hours`: `id`, `project_id`, `weekday int` (0 = Sunday), `start_min int`, `end_min int`, `timezone text`.
- `booking_blackouts`: `id`, `project_id`, `starts_at`, `ends_at`, `reason null`.
- `bookings`: `id`, `project_id`, `service_id`, `starts_at`, `ends_at`, `customer_email`, `customer_name`, `customer_phone null`, `notes null`, `status` (`'pending_payment' | 'confirmed' | 'canceled' | 'completed' | 'no_show'`), `stripe_checkout_session_id null`, `manage_token_hash`, `reminder_sent_at null`. Partial unique index on (`service_id`, `starts_at`) where `status in ('pending_payment', 'confirmed')`. Overlap is checked inside a transaction that locks the service row.

`schema/agency.ts` (P9):
- `agencies`: `id`, `workspace_id unique` (the agency's own workspace, plan `agency`), `brand_name`, `logo_r2_key null`, `primary_color`, `support_email`, `app_domain text unique null`, `app_domain_status` (`'none' | 'pending' | 'active' | 'failed'`), `cf_hostname_id null`, `stripe_account_id null` (for client billing).
- `client_billing`: `workspace_id primary key` (client workspace), `agency_id`, `retail_price_cents`, `interval` (`'month' | 'year'`), `stripe_subscription_id null` (on the agency's connected account), `status`.
- `handovers`: `id`, `agency_id`, `workspace_id`, `client_email`, `mode` (`'transfer' | 'shared'`), `token_hash`, `status` (`'pending' | 'accepted' | 'canceled' | 'expired'`), `expires_at`.
- `finish_orders`: `id`, `workspace_id`, `project_id`, `package` (`'polish' | 'full'`), `price_cents`, `brief text`, `stripe_checkout_session_id unique`, `status` (`'paid' | 'assigned' | 'in_progress' | 'review' | 'done' | 'refunded'`), `designer_user_id null`, `due_at`, `delivered_version_id null`.
- `formation_referrals`: `id`, `workspace_id`, `partner` (`'doola'`), `business_name`, `entity_type` (`'llc' | 'c_corp'`), `state`, `ref_code unique`, `status` (`'started' | 'clicked' | 'completed'`).
- `money_accounts`: `workspace_id primary key`, `stripe_financial_account_id`, `status` (`'pending' | 'active' | 'restricted' | 'closed'`), `created_at`.
- `money_cards`: `id`, `workspace_id`, `stripe_card_id unique`, `cardholder_name`, `last4`, `spending_limit_cents`, `status` (`'active' | 'inactive' | 'canceled'`).

### 25.7 Phase 6: brand, media, content, free fixes

- **Free bug fixes.** The preview error bar and a failed deploy build show "Fix it (free)". `POST /v1/projects/:projectId/runs` takes `{ mode: 'fix', error: { message, stack, source: 'preview' | 'build' }, note? }`. The agent service checks `useFreeFix(redis, workspaceId, plan)` (Redis key `fix:{workspaceId}:{yyyy-mm-dd}`, limit `freeFixesPerDay`, throws `LimitError('fix_limit')`) and charges 0 credits. The prompt is built from the error text, plus an optional user note up to 200 characters. A fix run uses the project's tier with `maxTurns: 12`, and the system prompt gets a fix block: change only what is needed to fix the error, add no features. Over the cap, "Fix it" falls back to a normal paid message. Economics page and spend alarm show fix runs as their own row.
- **Brand builder.** `/p/[projectId]/brand` and `/brand` (workspace). The user gives a business name, a one-line description and a style word. Job `brand.generate` (4 credits): Haiku writes 4 logo prompts, the palette and voice notes as strict JSON; `generateLogoSet` makes 4 `flux-pro` logos; `FONT_PAIRS` picks a pair. The user picks one logo and can edit colors. The result is a normal Phase 1.5 brand kit. "Apply to site" calls `applyBrand` (section 26.3) and saves a version with `source: 'user'`. The no-AI brand step from Phase 1.5 stays free on every plan.
- **Images and video.** Media panel in the editor: prompt, size, quality. Job `media.generate` calls fal.ai through the queue API and stores results in R2 bucket `vb-cdn` under `media/<workspaceId>/<assetId>.<ext>`, served at `cdn.virtuosobuild.com`. Video is Pro and up. The agent gets tool `generate_image` `{ prompt, aspect: '1:1' | '16:9' | '4:5', path }`: it charges `image.draft`, waits up to 30 s, and writes the image into `public/` as a binary file (`file_blobs` stores base64 content with a `base64:` prefix; the bundler copies it as an asset).
- **Blog builder.** Template adds `src/vb/content.tsx` (`usePosts()`, `usePost(slug)`, `<Markdown>`) and routes `/blog` and `/blog/:slug`, fed by the virtual module `virtual:vb/content` that `@vb/bundler` builds from `content/**/*.md` in both preview and production. Production prerender adds every post and page route, and `routes.json` lists them. "Write a post" (6 credits) runs job `blog.write`: Sonnet writes markdown from a title or keyword, `image.final` makes the cover, and the post is saved as a draft file in a new version (`source: 'content'`). Scheduled posts publish through job `content.publish`, which deploys the site if it is live. Autopilot (cron `blog.autopilot`, hourly) writes `posts_per_month` posts spread across the month, each charged 6 credits, and stops at `blogAutopilotPostsPerMonth` or when credits run out (email to owner).

### 25.8 Phase 7: SEO, GEO, launch and growth

- **Keywords.** `/p/[projectId]/seo`. "Find keywords" (2 credits) runs job `seo.keywords`: DataForSEO Labs `keyword_ideas` + `search_volume` for the site topic and location, stored in `seo_keywords`. The user marks keywords as targets. "Write a post for this keyword" hands off to `blog.write`.
- **Programmatic pages.** The user picks a pattern and fills services, cities or competitors. `seo.pages` (5 credits per 25 pages) uses Haiku to write one unique page each into `content/pages/<slug>.md` with `kind: 'page'` and a `schema` type, in one new version. Count is limited by `seoPagesPerSite`. Each page must pass a uniqueness check (word-shingle overlap below 60% with every other page in the set) or it is rewritten once, then dropped.
- **GEO.** Every production build writes `llms.txt` (site summary, key pages, posts) and JSON-LD from `vb.config.json.business` (new optional block: `name`, `type`, `address`, `phone`, `hours`, `priceRange`, `sameAs`) and from page frontmatter. The site router serves `/llms.txt` per host like `sitemap.xml`. "Check AI visibility" (3 credits) runs `geo.check`: up to 10 buyer questions are asked to Claude Haiku 5.5 (with web search tool) and Gemini; we record whether the business is named or the site is cited.
- **SEO audit.** After each live deploy, free job `seo.audit` scores the built HTML (titles, descriptions, one `h1`, alt text, broken internal links, canonical, JSON-LD present, page weight, sitemap coverage). Score and issues show on the SEO page with a "Fix with AI" button (normal agent message).
- **Launch kit.** `/p/[projectId]/launch`. The workspace connects social channels through a Capybaroar connect link (one Capybaroar brand per workspace, stored in `social_links`). "Make launch posts" (5 credits): Sonnet writes posts for each connected network within its character limit, plus 2 images. The user edits, then schedules; job `launch.schedule` creates the Capybaroar posts. Default schedule: day 0, day 2, day 7.
- **Growth agent (Pro and up).** Cron `growth.weekly` (Mondays 14:00 UTC) builds `growth_reports` for every live site with at least one visit: 7-day views, uniques, top pages, top countries, conversion events, Search Console clicks and queries (if linked), latest audit, experiment status, GEO results. Sonnet turns that into up to 5 `GrowthProposal`s. Email to the owner with "Apply" links. Apply opens the editor with the proposal prompt filled in (normal credit cost) or starts the matching job. Report cost is capped at $0.40 per site per week.
- **A/B testing (Pro and up).** The user duplicates the current version, edits variant B, picks a goal and split, and starts the test. `HostEntry` gains `experiment?: { id: string; bPrefix: string; splitPct: number }`. The site router assigns a variant with cookie `vb_xp_<id>` (30 days), serves files from the matching prefix, and logs the variant as Analytics Engine blob 4. Published sites load `/_vb/t.js` (served by the router) which posts goal events to `/_vb/event`; the router writes them to dataset `vb_events` (`blobs: [siteId, experimentId, variant, goal]`). Cron `experiments.decide` (hourly) runs a two-proportion z-test; at p < 0.05 with at least 200 visitors per arm it marks the winner and emails the owner; "Ship winner" activates that deploy.

### 25.9 Phase 8: payments, store, bookings

- **Stripe Connect.** `/settings/payments` starts Express onboarding (`accounts.create` type `express`, then `accountLinks.create`). `POST /api/stripe/connect-webhook` (secret `STRIPE_CONNECT_WEBHOOK_SECRET`, idempotent through `stripe_events`) handles `account.updated`, `checkout.session.completed`, `checkout.session.expired`, `charge.refunded`, `invoice.paid`, `invoice.voided`. Charges are destination charges on our platform account with `transfer_data.destination` and `application_fee_amount = round(total × platformFeeBps / 10,000)`.
- **Payment links and invoices.** Dashboard pages create Stripe Payment Links and Stripe Invoices on behalf of the connected account. The agent can place a payment link button in a site.
- **Store.** `/p/[projectId]/store`: products, variants, orders. Sources: manual (physical or digital), Printful (OAuth; import sync products and variants), CJ (API key; search catalog, import with a markup the user sets). Data API routes, all under `/v1/apps/:appId/store`: `GET /products`, `GET /products/:slug`, `POST /checkout` `{ items: { productId, variantId?, quantity }[], successPath, cancelPath }` → `{ url }` (Stripe Checkout with shipping address collection for physical items), `GET /orders/:id?token=`. On `checkout.session.completed` the order becomes `paid`, the customer and owner get emails, and job `commerce.fulfill` sends POD and dropship items to Printful (`POST /orders`, confirmed) or CJ (`createOrderV2`). Digital items get a signed R2 download link (24 h). Printful webhooks (`POST /api/webhooks/printful`) and cron `commerce.tracking` (hourly, CJ) update `fulfillments` and send shipping emails.
- **Bookings.** `/p/[projectId]/bookings`: services, weekly hours, blackouts, calendar list. Data API routes under `/v1/apps/:appId/bookings`: `GET /services`, `GET /slots?serviceId&from&to` (computed by `computeSlots` from hours, blackouts, existing bookings, buffer, 2-hour minimum notice, 60-day window), `POST /` `{ serviceId, startsAt, name, email, phone?, notes? }` → confirmed, or `pending_payment` with a Checkout URL when the service has a price or deposit, `POST /:id/cancel` with the manage token. Confirmation email has an `.ics` file. Cron `bookings.remind` (every 15 minutes) sends a reminder 24 hours before. Pending payments expire after 30 minutes.
- **SDK.** `@vb/sdk` adds `vb.store.products()`, `vb.store.product(slug)`, `vb.store.checkout(...)`, `vb.store.order(id, token)`, `vb.bookings.services()`, `vb.bookings.slots(...)`, `vb.bookings.book(...)`, `vb.bookings.cancel(id, token)`. The system prompt gets a commerce section; the agent builds store and booking UIs with these calls.
- **Safety.** `staticScan` gains rule `fake_checkout` (card fields next to a store). Free sites cannot use commerce (plan lock), so the free CSP is unchanged.

### 25.10 Phase 9: agency, human finish, formation, money

- **Agency plan and client workspaces.** An `agency` workspace gets an `agencies` row. Agencies create client workspaces (up to `clientWorkspaces`) from `/agency/clients`, each with `agency_id` set and a `wholesale_plan` (`starter`, `pro` or `business`). The client workspace gets that plan's limits. The agency pays wholesale at 50% of list monthly price: job `agency.billingSync` keeps one subscription item per wholesale plan on the agency's Stripe subscription with quantity = number of client workspaces on that plan. Agency members can open every client workspace.
- **White label.** Agency settings: brand name, logo, color, support email, optional editor domain (`build.agency.com`, added as a Cloudflare for SaaS custom hostname that sends traffic to the OVH server, polled until active). On that domain, or on `virtuosobuild.com/a/<slug>`, `apps/web` resolves the agency (`resolveWhiteLabel(host)`) and swaps logo, name, colors and email sender name. Client sites never show our badge. Emails go from `EMAIL_FROM` with the agency name as display name.
- **Client billing.** The agency connects Stripe (the same Express onboarding) and sets a retail price per client. We create the subscription on the agency's connected account with no platform fee. If the client stops paying, the agency is emailed; we never cut the client off on our side.
- **Handover.** "Hand over to client" sends an invite link (7 days). `transfer` moves the workspace out of the agency (client picks their own plan at checkout; the agency loses access). `shared` keeps the agency as an editor and the client as owner.
- **Human finish.** "Get a designer to polish this" on any paid plan: `polish` $149 (2 business days) or `full` $499 (5 business days), Stripe Checkout one-time. Paid orders appear in `/studio` for users with role `designer`. Claiming an order adds the designer as a temporary editor of the project until the order is done. The designer edits in the normal editor; "Deliver" creates a version with `source: 'designer'` and emails the owner. Cron `finish.sla` (hourly) alerts admins when an order is past `due_at`. Refunds are manual from admin.
- **Business formation.** `/business/formation`: a short wizard (business name, LLC or C-corp, state). We save a `formation_referrals` row and send the user to the doola referral URL with our `ref_code`. A partner postback (`POST /api/partners/formation` with a shared secret) marks it `completed`. After that, the dashboard suggests the next steps: EIN, connect Stripe, open Money.
- **Money (US only, `MONEY_ENABLED`).** Needs an active connected account. "Open business account" requests Stripe capabilities `treasury` and `card_issuing`, creates a Financial Account, and shows balance, transactions (live from Stripe), payouts from sales into it, and virtual cards (`issuing.cards.create`) with a monthly spending limit. Physical cards and anything outside the US are Later.

### 25.11 Environment variables added

| Name | Used by |
|---|---|
| `FAL_KEY` | worker, agent |
| `SECRETS_ENCRYPTION_KEY` (32 bytes, base64) | web, worker, data-api |
| `DATAFORSEO_LOGIN`, `DATAFORSEO_PASSWORD` | worker |
| `GEMINI_API_KEY` | worker |
| `GOOGLE_SC_CLIENT_ID`, `GOOGLE_SC_CLIENT_SECRET` | web, worker |
| `CAPYBAROAR_API_URL`, `CAPYBAROAR_API_KEY` | web, worker |
| `STRIPE_CONNECT_WEBHOOK_SECRET`, `STRIPE_COMMERCE_WEBHOOK_SECRET` | web |
| `PRINTFUL_CLIENT_ID`, `PRINTFUL_CLIENT_SECRET`, `PRINTFUL_WEBHOOK_SECRET` | web, worker |
| `AGENCY_DOMAIN_TARGET`, `AGENCY_ORIGIN_HOST` | web, worker |
| `FAL_MODE` (`live` or `fake`, never `fake` in production) | worker, agent |
| `FORMATION_PARTNER_URL`, `FORMATION_PARTNER_SECRET` | web |
| `MONEY_ENABLED` (`true` / `false`) | web |

### 25.12 Phases 6–9 launch notes

- P6 ships first because free bug fixes are the strongest selling point against Lovable and others. Put "Bug fixes are free" on the pricing page the day P6 lands.
- P7 and P8 can run in parallel with two teams. P8 needs Stripe Connect approval for the platform before it starts.
- P9 money features need Stripe Treasury and Issuing approval. Apply when P8 starts. If approval is late, ship P9 without Money.
- Re-run the margin check (goal 4) with action credits included before turning on autopilot and growth reports for all paid plans.

---

## 26. Design system and brand kit (Phase 1.5)

Every generated site is built on the user's brand from the first message. Phase 1.5 ships right after Phase 1, before credits and publishing. It uses no AI and costs no credits on any plan.

### 26.1 What the user sees

1. **Brand step at project start.** After the user types a prompt on the dashboard, a "Your brand" sheet opens before the first run:
   - business name (filled from the prompt's first proper noun when there is one)
   - style: a grid of 12 style presets, each a live thumbnail of the same sample page
   - main color (the rest of the palette is worked out from it and the preset)
   - font pair (from `FONT_PAIRS`)
   - logo upload (SVG, PNG or WebP, at most 700 KB), or a text logo made from the name. An uploaded logo suggests a main color from its pixels.
   - "Use a saved brand" (workspace brand kits)
   - "Pick for me": `suggestPreset(prompt)` matches keywords to a preset, no AI call
2. The project is created from the template with the brand applied, then the first run starts. The agent sees the brand in a `<brand>` block.
3. **Brand tab in the editor.** The user can change preset, colors, fonts, radius and logo at any time. The preview updates live. Saving creates a version with `source: 'user'`. Free, like visual edits.
4. **Workspace brands** at `/brand`: save a brand kit once, use it on every new project. "Save as brand" on the Brand tab saves the current project's brand.

### 26.2 Style presets

12 presets in `packages/design/src/presets.ts`: `clean`, `bold`, `luxury`, `playful`, `tech`, `organic`, `editorial`, `brutal`, `warm`, `corporate`, `midnight`, `retro`. Each sets every field of `DesignTokens`. Every preset passes WCAG AA contrast for body text and buttons in light and dark mode (tested).

### 26.3 Shared names

```ts
// @vb/shared (moved here from section 25.4, Phase 1.5 adds them)
export type BrandPalette = { primary: string; secondary: string; accent: string; background: string; foreground: string; muted: string }; // hex
export type BrandFonts = { heading: string; body: string }; // family names from FONT_PAIRS
export type StylePresetId =
  | 'clean' | 'bold' | 'luxury' | 'playful' | 'tech' | 'organic'
  | 'editorial' | 'brutal' | 'warm' | 'corporate' | 'midnight' | 'retro';
export type DesignTokens = {
  palette: BrandPalette; darkPalette: BrandPalette;
  fonts: BrandFonts;
  radius: 'none' | 'sm' | 'md' | 'lg' | 'full';
  shadow: 'none' | 'soft' | 'hard';
  density: 'compact' | 'normal' | 'airy';
  buttonStyle: 'solid' | 'outline' | 'pill';
  headingCase: 'normal' | 'upper';
};
export type BrandInput = {
  name: string; presetId: StylePresetId; tokens: DesignTokens;
  logo: { kind: 'text' } | { kind: 'svg' | 'png' | 'webp'; content: string /* 'base64:' file content */ };
};
// AgentToolName adds 'set_theme' (Phase 1.5).

// @vb/design (new package, Phase 1.5; depends on @vb/shared only, runs in browser and Node)
export const STYLE_PRESETS: Record<StylePresetId, { id: StylePresetId; name: string; description: string; tokens: DesignTokens }>;
export const FONT_PAIRS: { id: string; heading: string; body: string; weights: number[]; mood: string }[]; // 16 pairs
export function contrastRatio(fg: string, bg: string): number;
export function fixPalette(p: BrandPalette): BrandPalette;            // nudges lightness until AA passes
export function derivePalette(primary: string, presetId: StylePresetId): { palette: BrandPalette; darkPalette: BrandPalette };
export function suggestPreset(prompt: string): StylePresetId;          // keyword table, default 'clean'
export function extractPalette(pixels: Uint8ClampedArray): string[];   // RGBA in, up to 5 hex colors out (k-means, 8 iterations)
export function tokensToCss(tokens: DesignTokens): string;             // contents of src/theme.css
export function fontLinks(fonts: BrandFonts): string;                  // <link> tags for index.html
export function applyBrand(files: FileMap, brand: BrandInput): FileMap; // writes theme.css, index.html fonts, public/logo.*, vb.config.json brand
export function readBrand(files: FileMap): BrandInput | null;
export function checkDesignRules(files: FileMap): DesignWarning[];
export type DesignWarning = { path: string; line: number; rule: 'raw_color' | 'arbitrary_color' | 'inline_font' | 'missing_alt'; text: string };
```

### 26.4 Template changes (section 9.1)

```
src/theme.css                   generated by tokensToCss: CSS variables for light and dark, radius, shadow, spacing scale, fonts
src/index.css                   @import "tailwindcss"; @import "./theme.css"; @theme inline maps tokens to Tailwind names
                                (bg-primary, text-foreground, bg-muted, rounded-brand, shadow-brand, font-heading, font-body)
src/components/brand/Logo.tsx   reads vb.config.json brand; shows /logo.* or the text logo
src/components/sections/        Navbar, Hero (variant: centered | split | image), LogoCloud, Features (variant: grid | alternating),
                                Stats, Testimonials, Pricing, FAQ, CTA, Contact, Footer. All styled only with tokens.
public/logo.svg|png|webp        when the brand has an image logo
vb.config.json                  adds "brand": { "name", "presetId", "logo": "/logo.png" | null }
```

- `src/theme.css` and `public/logo.*` are read-only to `write_file`, `edit_file` and `delete_file`. Only `set_theme` and the Brand tab change them.
- shadcn/ui components in `src/components/ui` use the token names, so they follow the brand.
- Binary files: project files under `public/` may hold binary content stored as `base64:<data>` in `file_blobs` (one file at most 1,000,000 characters, all binary files together at most 15,000,000). The bundler copies them to `BundleOutput.assets`. The preview frame serves them as blob URLs. This moves from Phase 6 to Phase 1.5. Phase 3 upload and Phase 5 GitHub export handle binary assets.
- Fonts load from Google Fonts until Phase 6 copies them to our CDN. Until then the free-site CSP (Phase 3) allows `fonts.googleapis.com` for styles and `fonts.gstatic.com` for fonts.

### 26.5 Agent changes

- New tool `set_theme` `{ presetId: StylePresetId | null, primary: string | null, fonts: { heading: string; body: string } | null, radius: DesignTokens['radius'] | null }`. It rebuilds tokens with `derivePalette` and `fixPalette` and rewrites `src/theme.css` and the font links. Null fields keep their current value.
- The first user message gets a `<brand>` block after `<project>`: name, preset, palette hex values, fonts, radius, button style, and the list of section components.
- System prompt design rules (section 10.4 item 3) add: use token classes only (`bg-primary`, `text-foreground` and the rest); never hex colors, `rgb()` or arbitrary color classes like `bg-[#123456]`; start pages from `src/components/sections`; use the `Logo` component in headers and footers; only change the theme with `set_theme` when the user asks for a new look.
- After each run, `checkDesignRules` runs on changed files. Warnings show under the run in the chat, and the next run gets them in a `<design_warnings>` block. They never block a version.

### 26.6 Data model (`schema/brand.ts`, created in Phase 1.5)

- `brand_kits`: `id`, `workspace_id`, `project_id null` (null = a saved workspace brand), `name`, `preset_id`, `tokens jsonb` (`DesignTokens`), `logo_kind` (`'text' | 'svg' | 'png' | 'webp'`), `logo_blob_hash text null → file_blobs.hash`, `voice text not null default ''`, `status text not null default 'ready'` (`'generating' | 'ready' | 'failed'`), `updated_at`.
- Phase 6 adds `logo_asset_id null` and `logo_options jsonb default '[]'` for AI logos, and fills `voice`.

### 26.7 Routes

- `GET /api/brand/presets` → presets with thumbnail sample data (static, cached).
- `POST /api/projects` gains optional `brand: BrandInput | { brandKitId: string }`. Without it, the project gets `suggestPreset(prompt)` and a text logo.
- `PUT /api/projects/:projectId/brand` `{ brand: BrandInput }` → applies the brand and saves a version.
- `GET /api/brand-kits`, `POST /api/brand-kits`, `PATCH /api/brand-kits/:id`, `DELETE /api/brand-kits/:id` for workspace brands. The per-plan count limit (`brandKits`) starts in Phase 6.

### 26.8 Phase 1.5 exit check

- A new project from every preset renders in the preview with the right fonts, colors and logo, in light and dark mode.
- The 20-prompt quality check from Phase 1 runs again with brands on. At least 18 of 20 results have zero `raw_color` warnings.
- Changing the preset on the Brand tab restyles an existing generated site with no agent run.

---

## 27. Automations and agents (Phase 10)

VirtuosoBuild Automations is a fork of the MIT-licensed parts of Activepieces, run as its own service on `automations.virtuosobuild.com`. It gives every workspace flows, agents, runs, connections, tables, templates and a pinned set of about 150 integrations to start. VirtuosoBuild adds multi-tenancy and sign-in through its own Better Auth, plan limits and credits, VirtuosoBuild triggers and actions, agents and our brand. Plan: `plans/2026-12-18-p10-automations-agents.md`. Research: `docs/research/2026-12-18-activepieces-features-and-clone-plan.md`.

### 27.1 Decisions

| ID | Decision | Default | Other options |
|---|---|---|---|
| D32 | Automation product | Fork of Activepieces (MIT parts only) in repo `dev-perceptric/vb-automations`, kept on its own toolchain (bun, Fastify, TypeORM, BullMQ) | Our own engine plus Activepieces pieces through an adapter (fallback if the Task 1 spike fails) |
| D33 | Paid-license code | Never read, copied or kept. Removed from the fork and blocked by a CI guard; upstream merges come from a filtered `upstream-mit` branch | — |
| D34 | Fork changes | "Thin seams": upstream files change only at listed seam files; VirtuosoBuild code lives in `vb/` folders and `packages/pieces/custom/vb-*` | Spread edits |
| D35 | Tenancy | One VirtuosoBuild workspace = one Activepieces project, under one platform | Platform per workspace |
| D36 | AI and agents | AI steps and agents run on VirtuosoBuild's Claude setup (`apps/agent`), charged in credits. Activepieces' own AI providers are off; its agent runtime is paid code, so agents are our own | Activepieces AI providers |
| D37 | Login for the fork | People sign in only on VirtuosoBuild (Better Auth, D9). VirtuosoBuild issues 10-minute EdDSA tokens for the active workspace (`GET /api/automations/token`) and publishes its keys (`/api/automations/jwks.json`); the fork checks them with no network call. Members and invites stay in VirtuosoBuild | Clerk for all of VirtuosoBuild (compared 2026-12-18 and turned down on cost and lock-in) |

### 27.2 Plan limits

New `PlanLimits` fields in `packages/billing/src/plans.ts`:

| Field | Free | Starter | Pro | Business | Agency |
|---|---|---|---|---|---|
| `automationActiveFlows` | 2 | 10 | 50 | 200 | 500 |
| `automationRunsPerMonth` | 100 | 2,000 | 20,000 | 100,000 | 300,000 |
| `automationAgents` | 1 | 5 | 20 | 50 | 200 |
| `automationMinScheduleMinutes` | 60 | 15 | 5 | 1 | 1 |
| `automationRetentionDays` | 7 | 14 | 30 | 90 | 90 |
| `automationPieceTier` | `free` | `paid` | `paid` | `paid` | `paid` |

`ACTION_CREDITS` adds `automation.ai` (1), `agent.run.fast` (2), `agent.run.smart` (10). A run counts once, however many steps it has. Test runs do not count. At most 5 production runs at once per workspace.

### 27.3 Shared names (`@vb/shared`, `packages/shared/src/automations.ts`)

`AutomationEntitlements`, `AutomationEvent`, `TriggerSubscription`, `AgentRunRequest`, `AgentToolSpec`, `AgentOutputField`. Exact definitions are in Task 8 of the Phase 10 plan.

- `LimitCode` adds `'automation_flow_limit' | 'automation_run_limit' | 'automation_agent_limit' | 'automation_schedule_limit' | 'automation_piece_locked'`.
- `CreditAction` adds `'automation.ai' | 'agent.run.fast' | 'agent.run.smart'`.
- `JOBS` adds `automationDeliver: 'automation.deliver'`.

### 27.4 Data

VirtuosoBuild tables (`schema/automations.ts`): `automation_usage`, `automation_run_counts`, `automation_trigger_subscriptions`, `automation_deliveries`, `automation_agent_runs`. Flows, runs, connections, tables and agents live in the fork's own Postgres database.

### 27.5 Contracts between VirtuosoBuild and the fork

- The fork's browser code gets a token from `GET virtuosobuild.com/api/automations/token` (session cookie, CORS for the automations origin only). The fork checks it against the JWKS and provisions users and projects on first use. Claims: `sub`, `wid`, `wname`, `email`, `name`, `role` (`owner | editor`), `per`.
- The fork calls VirtuosoBuild's internal API (`/api/internal/automations/*`, bearer `VB_INTERNAL_TOKEN`) for entitlements, run counting, user and workspace names, email, social drafts, AI and agent runs, and trigger registration.
- VirtuosoBuild sends events to flows as signed webhooks (`X-VB-Timestamp`, `X-VB-Signature`, `X-Idempotency-Key`) through the job `automation.deliver`. A flow never receives events caused by its own writes (`causedByFlowId`).

### 27.6 Hosting and settings

Shared OVH server, Compose project `vb-automations` behind the server's Traefik (`deploy/ovh/` in the fork): app (1 CPU / 2 GB cap), two workers (1 CPU / 2 GB cap each, concurrency 2), Redis 1 GB, Postgres 16 with a daily `pg_dump` kept 7 days. `AP_NETWORK_MODE=STRICT`. Fork settings in every environment: `AP_EXECUTION_MODE=SANDBOX_CODE_ONLY`, `AP_TELEMETRY_ENABLED=false`, `AP_PIECES_SYNC_MODE=NONE`, `AP_CLOUD_AUTH_ENABLED=false`.

New VirtuosoBuild env vars: `AUTOMATIONS_JWT_PRIVATE_KEY`, `AUTOMATIONS_JWT_KID` (web), `VB_INTERNAL_TOKEN` (web, agent), `AUTOMATIONS_URL` (web).

### 27.7 Legal and brand

Keep the MIT notice "Copyright (c) 2020-2024 Activepieces Inc." in the fork and on an in-app licenses page. No Activepieces name or logo in anything a customer sees. Counsel reviews the final brand before launch.

### 27.8 Effect on other phases

- **Phase 0:** no change. Better Auth stays.
- **Phase 9:** no change. The fork reuses the `vb_ws` cookie, `resolveWorkspaceRole`, `listAccessibleWorkspaces` and `POST /api/workspaces/switch`. Agency members get the `editor` role in automations; designers get no access.
- **Phase 10 Task 4** adds the token, JWKS and workspace-list routes, CORS for the automations origin, and `next` links back to `AUTOMATIONS_URL` on the login page.

### 27.9 Later

An MCP server for outside agents, API keys, more pieces in the allowlist, code steps for paid plans, embedding the builder inside generated apps.
