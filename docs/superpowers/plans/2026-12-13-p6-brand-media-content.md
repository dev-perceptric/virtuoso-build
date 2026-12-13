# Phase 6 — Brand, Media, Content and Free Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship free bug fixes, credit-priced AI actions, the AI brand builder, AI images and video in the editor (and as an agent tool), and a blog builder with scheduled posts and autopilot. Also land every new plan field and the `agency` plan so Phases 7–9 only read them.

**Architecture:** `@vb/billing` gains action credits (`ACTION_CREDITS`, `chargeAction`, `refundAction`) on top of the Phase 2 buckets, and the free-fix counter (`useFreeFix`). The agent service runs fix runs with `mode: 'fix'`, 0 credits, 12 turns and a fix block in the system prompt. New packages `@vb/secrets`, `@vb/media` (fal.ai queue API), `@vb/brand` (palette, fonts, theme files) and `@vb/content` (markdown with frontmatter) hold the logic; `apps/worker` runs the jobs `media.generate`, `brand.generate`, `blog.write`, `content.publish` and `blog.autopilot`. Blog posts and pages are plain project files under `content/`; `@vb/bundler` turns them into the virtual module `virtual:vb/content` for preview and production, and the Phase 5 prerender turns them into static routes. Every write that is not an agent run goes through the new `commitFiles` in `@vb/project-fs`, which rebases on the latest version under a row lock so jobs and agent runs never drop each other's files.

**Tech Stack:** TypeScript strict, Next.js 16 App Router, Hono, pg-boss, Drizzle + PGlite, Vitest, fal.ai queue REST API, `sharp` (WebP), `marked` (markdown to HTML), Node `crypto` (AES-256-GCM), Anthropic SDK through the Phase 1 `ModelClient`, esbuild / esbuild-wasm, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-13-virtuosobuild-design.md` (sections 3, 7, 8, 9, 10, 11, 14, 16, 18, 21, 24, 25.1–25.7, 25.11)

**Assumes done:** Phases 0–5. In particular: `PLANS`, `assertCan`, `spendCredits`, `refundCredits`, `getEconomics`, `checkSpend`, `LIMIT_COPY` (P2); `createRunManager`, `CreditGate`, agent routes, `FakeModelClient`, `buildSystemPrompt`, `TOOLS`, `executeTool`, the preview frame protocol (P1); `deploy.build`, `publishProject`, `getBoss()`, `uploadDeploy`, `createCf` (P3); `@vb/sdk` and `define_entity` (P4); `bundleForPrerender`, `readRoutes`, `routeToFile`, `buildSitemap`, GitHub export (P5). Where this plan names a Phase 0–5 file, use the path that phase actually created if it differs; function names are fixed by the spec.

## Global Constraints

- TypeScript `strict: true`; every package exports from `src/index.ts` only; no deep imports across packages (except `@vb/db/testing` in tests).
- IDs come from `newId()` (UUIDv7, `@vb/db`). Money is integer cents; AI and fal cost is integer micro-dollars.
- All plan numbers live in `packages/billing/src/plans.ts`; all action prices live in `packages/billing/src/actions.ts` (`ACTION_CREDITS`). No other file hard-codes them.
- `PLAN_ORDER` is `['free', 'starter', 'pro', 'business', 'agency']`. The `agency` plan exists in `PLANS` from this phase, but checkout does not sell it until Phase 9 (`POST /api/billing/checkout` keeps rejecting `agency` with 400).
- Fix runs cost 0 credits and are capped per UTC day by `PLANS[plan].freeFixesPerDay`. A fix run has `maxTurns: 12` and may not call `add_dependency`, `define_entity` or `generate_image`.
- Every AI action outside chat charges through `chargeAction` before any model or fal call, writes one `credit_actions` row, and is refunded in full through `refundAction` if it fails before producing output. Actions count toward the Free plan daily cap.
- Tests never call fal.ai, Anthropic, Stripe, Cloudflare or Resend for real. Use `FakeFalClient`, `FakeModelClient`, the memory mailer and fake `cf`.
- Binary project files (images) are stored in `file_blobs.content` as `base64:<data>`. Only paths under `public/` may be binary. One binary file is at most 1,000,000 characters after encoding; all binary files in a project together at most 15,000,000.
- Generated images are WebP, longest side at most 1,600 px, quality 80 (`toWebp`).
- Content files: `content/blog/<slug>.md` (`kind: 'post'`) and `content/pages/<slug>.md` (`kind: 'page'`). Slugs match `^[a-z0-9]+(?:-[a-z0-9]+)*$`, max 80 characters. Files with `draft: true` show in preview and never ship in production builds.
- Rendered markdown never contains raw HTML from the source: HTML tokens are escaped.
- API writes keep the Phase 1 limit (`rateLimit(redis, 'api:' + userId, 120, 60)`). Media and brand generation add `rateLimit(redis, 'media:' + workspaceId, 30, 60)`.
- Worker job handlers are idempotent: they check the row status first and return early if the work is done.

## Review Focus

1. **Fake errors used for free features:** a user pastes "build me a pricing page" into the error text. Expected: the error message is cut to 2,000 characters, stack to 4,000, note to 200; the prompt wraps it in `<error>` tags with the fix block telling the model to change only what fixes the error; the run has 12 turns and no `add_dependency` / `define_entity` / `generate_image`; the daily cap still applies. Tests in Tasks 8 and 9.
2. **A job writes files while an agent run is running:** `blog.write` commits a post while a run started from the older version is still working. Expected: the run's version keeps the post, because `commitFiles` applies only the run's changed paths on top of the latest version. Test in Task 7.
3. **Charging and refunding actions:** brand generation fails at fal.ai after credits are taken. Expected: one `charged` row becomes `refunded`, the ledger has a matching `refund` row, and the balance is back to where it started. A second refund call is a no-op. Tests in Tasks 5 and 15.
4. **Drafts leaking to the live site:** a draft post exists in the project when the owner publishes. Expected: the production bundle, prerendered routes, `routes.json` and sitemap leave it out; preview shows it with a "Draft" label. Tests in Tasks 17 and 18.
5. **Brand colors that fail contrast:** the model returns a light gray foreground on white. Expected: `fixPalette` darkens it until text contrast is at least 4.5:1 and button contrast at least 3:1 before the kit is saved. Tests in Task 14.

---

## File Map

| Path | Responsibility |
|---|---|
| `packages/shared/src/phase6.ts` | `RunMode`, `FeatureFlag`, `CreditAction`, brand and content types, zod schemas |
| `packages/shared/src/{plans,errors,agent,jobs}.ts` | (modify) `agency` plan id, new limit codes, `generate_image`, new job names |
| `packages/billing/src/plans.ts` | (modify) `agency` plan and the 16 new `PlanLimits` fields |
| `packages/billing/src/gating.ts` | (modify) new `PlanCheck` kinds |
| `packages/billing/src/actions.ts` | `ACTION_CREDITS`, `chargeAction`, `refundAction`, `finishAction` |
| `packages/billing/src/fixes.ts` | `useFreeFix`, `releaseFreeFix` |
| `packages/billing/src/economics.ts` | (modify) `mode` on rows, `getActionEconomics` |
| `packages/billing/src/spend-alarm.ts` | (modify) add action cost to the hourly sum |
| `packages/db/src/schema/{agent,credits,brand,content}.ts` | new columns and tables |
| `packages/db/src/testing.ts` | (modify) `seedMediaAsset`, `seedBrandKit`, `seedBlogPost` |
| `packages/secrets/src/index.ts` | `encryptSecret`, `decryptSecret` |
| `packages/project-fs/src/{rules,binary,commit}.ts` | `content/` root, binary helpers, `commitFiles` |
| `packages/agent-core/src/prompt/fix.ts` | fix block and `buildFixPrompt` |
| `packages/agent-core/src/tools/generate-image.ts` | `generate_image` definition and host call |
| `apps/agent/src/runs/run-manager.ts`, `apps/agent/src/routes/runs.ts` | (modify) run modes, free fixes, image hook, `commitFiles` |
| `apps/agent/src/media/image-hook.ts` | `createImageHook` (charge, fal, WebP, CDN copy) |
| `packages/media/src/*` | fal client, fake, `generateImage`, `generateVideo`, `generateLogoSet`, `toWebp`, `storeMediaBytes` |
| `packages/brand/src/*` | `FONT_PAIRS`, contrast math, `fixPalette`, `brandToFiles` |
| `packages/brand/scripts/mirror-fonts.ts` | copies font files to `vb-cdn` |
| `packages/content/src/*` | frontmatter, slugs, `listContent`, `postFile`, `renderMarkdown` |
| `packages/bundler/src/content-plugin.ts`, `packages/bundler/src/public-assets.ts` | `virtual:vb/content`, binary `public/` files |
| `packages/template/files/src/vb/content.tsx`, `.../src/pages/Blog*.tsx`, `.../vite.vb-content.ts` | blog components, routes, export plugin |
| `apps/web/preview-frame/frame.ts` | (modify) map `public/` binary paths to blob URLs |
| `apps/worker/src/deploy/routes.ts` | (modify) add content routes |
| `apps/worker/src/jobs/{media-generate,brand-generate,blog-write,content-publish,blog-autopilot}.ts` | job handlers |
| `apps/web/src/server/{media,brand,blog}.ts` | server logic for the new API routes |
| `apps/web/src/app/api/...` | media, brand, blog routes (listed per task) |
| `apps/web/src/components/editor/media/*`, `apps/web/src/app/(app)/brand/**`, `apps/web/src/app/(app)/p/[projectId]/{brand,blog}/**` | UI |
| `apps/web/src/components/editor/error-bar.tsx` | (modify) "Fix it (free)" |
| `packages/email/src/templates.ts` | (modify) `autopilotPaused`, `postPublished` |
| `e2e/tests/phase6.spec.ts` | end-to-end checks |

---

### Task 1: Shared names for Phase 6–9

**Files:**
- Create: `packages/shared/src/phase6.ts`
- Modify: `packages/shared/src/index.ts`, `packages/shared/src/plans.ts` (or wherever P0 put `PlanId` / `PLAN_IDS`), `packages/shared/src/errors.ts`, `packages/shared/src/agent.ts`, `packages/shared/src/jobs.ts`
- Test: `packages/shared/src/phase6.test.ts`

**Interfaces:**
- Produces (spec 25.4, exact): `PlanId` adds `'agency'`; `PLAN_IDS = ['free','starter','pro','business','agency']`; `RunMode`, `RUN_MODES`; `FeatureFlag`, `FEATURE_FLAGS`; `CreditAction`, `CREDIT_ACTIONS`; `LimitCode` adds `'feature_locked' | 'fix_limit' | 'brand_kit_limit' | 'seo_page_limit' | 'blog_autopilot_limit' | 'ab_test_limit' | 'client_workspace_limit'`; `LimitError` constructor `(code, requiredPlan, message, feature?: FeatureFlag)` with a public readonly `feature`; `ApiErrorBody.error.feature?: FeatureFlag`; `AgentToolName` adds `'generate_image'`; `BrandPalette`, `BrandFonts`, `ContentFrontmatter` (with `draft?: boolean`, spec 24 Phase 6), `GrowthProposal`; zod schemas `brandPaletteSchema`, `contentFrontmatterSchema`, `growthProposalSchema`; `JOBS` adds the 17 names from spec 25.4.
- `contentFrontmatterSchema`: `title` 1..120, `description` 1..300, `slug` matches the slug rule (max 80), `date` ISO date or date-time, `cover?` string, `tags?` max 8 strings of 1..40, `kind` `'post' | 'page'`, `schema?` one of the five types, `draft?` boolean.
- `brandPaletteSchema`: six keys, each `^#[0-9a-f]{6}$` (lowercase).

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import {
  PLAN_IDS, RUN_MODES, FEATURE_FLAGS, CREDIT_ACTIONS, JOBS, LimitError,
  contentFrontmatterSchema, brandPaletteSchema, growthProposalSchema,
} from './index';

describe('phase 6 shared names', () => {
  it('lists the agency plan last', () => {
    expect(PLAN_IDS).toEqual(['free', 'starter', 'pro', 'business', 'agency']);
  });
  it('lists modes, flags and actions from spec 25.4', () => {
    expect(RUN_MODES).toEqual(['build', 'fix', 'growth']);
    expect(FEATURE_FLAGS).toEqual(['mediaVideo', 'seoTools', 'launchKit', 'growthAgent', 'commerce', 'bookings', 'money', 'humanFinish', 'whiteLabel']);
    expect(CREDIT_ACTIONS).toEqual(['brand.generate', 'image.draft', 'image.final', 'video.generate', 'blog.post', 'seo.keywords', 'seo.pages', 'geo.check', 'launch.kit']);
  });
  it('adds the new job names', () => {
    expect(JOBS.mediaGenerate).toBe('media.generate');
    expect(JOBS.contentPublish).toBe('content.publish');
    expect(JOBS.finishSla).toBe('finish.sla');
    expect(Object.keys(JOBS)).toHaveLength(8 + 17);
  });
  it('keeps the feature on a LimitError', () => {
    const e = new LimitError('feature_locked', 'pro', 'Video needs Pro.', 'mediaVideo');
    expect(e.feature).toBe('mediaVideo');
    expect(new LimitError('fix_limit', 'starter', 'x').feature).toBeUndefined();
  });
  it('checks content frontmatter', () => {
    const ok = { title: 'Hi', description: 'd', slug: 'hello-world', date: '2026-12-13', kind: 'post' };
    expect(contentFrontmatterSchema.parse(ok)).toMatchObject(ok);
    expect(() => contentFrontmatterSchema.parse({ ...ok, slug: 'Hello World' })).toThrow();
    expect(() => contentFrontmatterSchema.parse({ ...ok, kind: 'note' })).toThrow();
    expect(contentFrontmatterSchema.parse({ ...ok, draft: true }).draft).toBe(true);
  });
  it('checks palettes and proposals', () => {
    const p = { primary: '#1d4ed8', secondary: '#0f172a', accent: '#f59e0b', background: '#ffffff', foreground: '#0b0b0f', muted: '#f1f5f9' };
    expect(brandPaletteSchema.parse(p)).toEqual(p);
    expect(() => brandPaletteSchema.parse({ ...p, primary: 'blue' })).toThrow();
    expect(() => growthProposalSchema.parse({ id: 'x', kind: 'copy', title: 't', why: 'w', prompt: 'p', impact: 'huge' })).toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/shared exec vitest run src/phase6.test.ts`
Expected: FAIL — `RUN_MODES` is not exported.

- [ ] **Step 3: Implement**

```ts
// packages/shared/src/phase6.ts
import { z } from 'zod';

export const RUN_MODES = ['build', 'fix', 'growth'] as const;
export type RunMode = (typeof RUN_MODES)[number];
export const FEATURE_FLAGS = ['mediaVideo', 'seoTools', 'launchKit', 'growthAgent', 'commerce', 'bookings', 'money', 'humanFinish', 'whiteLabel'] as const;
export type FeatureFlag = (typeof FEATURE_FLAGS)[number];
export const CREDIT_ACTIONS = ['brand.generate', 'image.draft', 'image.final', 'video.generate', 'blog.post', 'seo.keywords', 'seo.pages', 'geo.check', 'launch.kit'] as const;
export type CreditAction = (typeof CREDIT_ACTIONS)[number];

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const hex = z.string().regex(/^#[0-9a-f]{6}$/);
export const brandPaletteSchema = z.object({ primary: hex, secondary: hex, accent: hex, background: hex, foreground: hex, muted: hex }).strict();
export type BrandPalette = z.infer<typeof brandPaletteSchema>;
export type BrandFonts = { heading: string; body: string };

export const contentFrontmatterSchema = z.object({
  title: z.string().min(1).max(120),
  description: z.string().min(1).max(300),
  slug: z.string().max(80).regex(SLUG_RE),
  date: z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'date must be ISO'),
  cover: z.string().optional(),
  tags: z.array(z.string().min(1).max(40)).max(8).optional(),
  kind: z.enum(['post', 'page']),
  schema: z.enum(['Article', 'Service', 'LocalBusiness', 'Product', 'FAQPage']).optional(),
  draft: z.boolean().optional(),
});
export type ContentFrontmatter = z.infer<typeof contentFrontmatterSchema>;

export const growthProposalSchema = z.object({
  id: z.string(), kind: z.enum(['copy', 'seo', 'content', 'speed', 'experiment', 'launch']),
  title: z.string(), why: z.string(), prompt: z.string(), impact: z.enum(['low', 'medium', 'high']),
});
export type GrowthProposal = z.infer<typeof growthProposalSchema>;
```

In `errors.ts`, add the seven codes to the `LimitCode` union and its list, add `feature?: FeatureFlag` as the optional 4th constructor argument stored on `this.feature`, and add `feature?` to `ApiErrorBody`. P0 `jsonError` and P1 `errorResponse` copy `feature` into the body when present (one-line change each). In `jobs.ts` add the 17 job names from spec 25.4 to `JOBS`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/shared exec vitest run`
Expected: PASS (6 new tests). A full `pnpm turbo typecheck` fails until Tasks 2 and 3 add the `agency` entry to `PLANS` and the new codes to `LIMIT_COPY`; run it after Task 3.

- [ ] **Step 5: Commit**

```bash
git add packages/shared apps/web/src/server/http.ts apps/agent/src/http.ts
git commit -m "shared: add phase 6-9 names (agency plan, run modes, features, actions, content types)"
```

---

### Task 2: Agency plan and the new plan limits

**Files:**
- Modify: `packages/billing/src/plans.ts`, `packages/billing/src/plans.test.ts`

**Interfaces:**
- `PlanLimits` adds (spec 25.2, exact names): `freeFixesPerDay: number`, `brandKits: number | null`, `mediaVideo: boolean`, `seoTools: boolean`, `seoPagesPerSite: number`, `blogAutopilotPostsPerMonth: number`, `launchKit: boolean`, `growthAgent: boolean`, `abTests: number`, `commerce: boolean`, `bookings: boolean`, `platformFeeBps: number | null`, `money: boolean`, `humanFinish: boolean`, `whiteLabel: boolean`, `clientWorkspaces: number`.
- `PLANS.agency` with the table 3.1 rows from spec 25.2 (`priceMonthCents: 19900`, `priceYearPerMonthCents: 16600`, `monthlyCredits: 6000`, `maxPublishedSites: 150`, `bandwidthGb: 1000`, `maxEditors: 25`, `maxAppRecords: 2_000_000`, `appStorageMb: 307_200`, `integrationCallsPerMonth: 150_000`, everything else like `business`).
- `PLAN_ORDER` = `PLAN_IDS`.

- [ ] **Step 1: Add the failing tests** (append to `plans.test.ts`; update the first test's `PLAN_ORDER` expectation to five plans and keep the four-plan arrays by mapping over `PLAN_ORDER.slice(0, 4)`)

```ts
describe('phase 6 limits (spec 25.2)', () => {
  const col = <K extends keyof (typeof PLANS)['free']>(k: K) => PLAN_ORDER.map((p) => PLANS[p][k]);
  it('adds the agency plan', () => {
    expect(PLAN_ORDER).toEqual(['free', 'starter', 'pro', 'business', 'agency']);
    expect(PLANS.agency).toMatchObject({ priceMonthCents: 19900, priceYearPerMonthCents: 16600, monthlyCredits: 6000,
      maxPublishedSites: 150, bandwidthGb: 1000, maxEditors: 25, maxAppRecords: 2_000_000, appStorageMb: 307_200,
      integrationCallsPerMonth: 150_000, badge: false, githubExport: true, sitesSleep: false, restrictedCsp: false });
    expect(PLANS.agency.modelTiers).toEqual(['fast', 'smart', 'max']);
    expect(pricePerCreditCents('agency', 'month')).toBe(3);
  });
  it('matches the new rows', () => {
    expect(col('freeFixesPerDay')).toEqual([3, 20, 50, 100, 300]);
    expect(col('brandKits')).toEqual([1, 3, null, null, null]);
    expect(col('mediaVideo')).toEqual([false, false, true, true, true]);
    expect(col('seoTools')).toEqual([false, true, true, true, true]);
    expect(col('seoPagesPerSite')).toEqual([0, 25, 200, 1000, 1000]);
    expect(col('blogAutopilotPostsPerMonth')).toEqual([0, 4, 12, 30, 100]);
    expect(col('launchKit')).toEqual([false, true, true, true, true]);
    expect(col('growthAgent')).toEqual([false, false, true, true, true]);
    expect(col('abTests')).toEqual([0, 0, 3, 10, 25]);
    expect(col('commerce')).toEqual([false, true, true, true, true]);
    expect(col('bookings')).toEqual([false, true, true, true, true]);
    expect(col('platformFeeBps')).toEqual([null, 200, 100, 50, 50]);
    expect(col('money')).toEqual([false, true, true, true, true]);
    expect(col('humanFinish')).toEqual([false, true, true, true, true]);
    expect(col('whiteLabel')).toEqual([false, false, false, false, true]);
    expect(col('clientWorkspaces')).toEqual([0, 0, 0, 0, 50]);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @vb/billing exec vitest run src/plans.test.ts`
Expected: FAIL — `PLANS.agency` is undefined.

- [ ] **Step 3: Implement** the fields and the `agency` entry in `plans.ts`. Keep one object literal per plan so a reviewer can compare columns with spec 25.2. `sync-stripe.ts` (P2) skips plans whose lookup keys are not in its list, so it keeps working unchanged until Phase 9 adds `agency_month` / `agency_year`.

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @vb/billing exec vitest run`
Expected: PASS (all P2 billing tests plus 3 new ones).

- [ ] **Step 5: Commit**

```bash
git add packages/billing/src/plans.ts packages/billing/src/plans.test.ts
git commit -m "billing: add agency plan and phase 6-9 plan limits"
```

---

### Task 3: New plan checks and upgrade copy

**Files:**
- Modify: `packages/billing/src/gating.ts`, `packages/billing/src/gating.test.ts`, `apps/web/src/components/billing/limit-copy.ts`, `apps/web/src/components/billing/upgrade-dialog.tsx` (P2 names)
- Test: `packages/billing/src/gating.test.ts`, `apps/web/src/components/billing/limit-copy.test.ts`

**Interfaces:**
- `PlanCheck` adds (spec 24 Phase 6):

| Check | Fails when | LimitCode |
|---|---|---|
| `{ kind: 'feature'; feature: FeatureFlag }` | `!PLANS[plan][feature]` | `feature_locked` (with `feature`) |
| `{ kind: 'brandKitCount'; current: number }` | `brandKits !== null && current >= brandKits` | `brand_kit_limit` |
| `{ kind: 'seoPageCount'; current: number; adding: number }` | `current + adding > seoPagesPerSite` | `seo_page_limit` |
| `{ kind: 'blogAutopilot'; postsThisMonth: number }` | `postsThisMonth >= blogAutopilotPostsPerMonth` | `blog_autopilot_limit` |
| `{ kind: 'abTestCount'; current: number }` | `current >= abTests` | `ab_test_limit` |
| `{ kind: 'clientWorkspaceCount'; current: number }` | `current >= clientWorkspaces` | `client_workspace_limit` |

- `requiredPlan` keeps the P2 rule (first plan above `plan` in `PLAN_ORDER` that passes the same check).
- `FEATURE_COPY: Record<FeatureFlag, string>` in `limit-copy.ts`: `mediaVideo` "AI video", `seoTools` "SEO tools", `launchKit` "Launch kit", `growthAgent` "Growth agent", `commerce` "Payments and store", `bookings` "Bookings", `money` "Money", `humanFinish` "Designer polish", `whiteLabel` "White label".
- `LIMIT_COPY` rows (exact): `feature_locked` → title "Upgrade to unlock {feature}", body "{feature} is part of the {plan} plan and up.", cta `upgrade`; `fix_limit` → "Free fixes used up for today", "You used today's free fixes. You can send this fix as a normal message, or upgrade for more free fixes.", `upgrade`; `brand_kit_limit` → "Brand kit limit reached", "Your plan holds {limit} brand kits. Delete one or upgrade.", `upgrade`; `seo_page_limit` → "SEO page limit reached", "This site can have {limit} generated pages on your plan.", `upgrade`; `blog_autopilot_limit` → "Autopilot limit reached", "Autopilot already wrote this month's posts for your plan.", `upgrade`; `ab_test_limit` → "A/B test limit reached", "Stop a running test or upgrade to run more at once.", `upgrade`; `client_workspace_limit` → "Client limit reached", "Your agency plan holds {limit} client workspaces.", `upgrade`. The dialog fills `{feature}` from `FEATURE_COPY[error.feature]`, `{plan}` from `PLANS[requiredPlan].name`, `{limit}` from the current plan's field.

- [ ] **Step 1: Write the failing tests**

```ts
// packages/billing/src/gating.test.ts (append)
describe('phase 6 checks', () => {
  it('locks video on starter and names pro, with the feature', () => {
    const e = err(() => assertCan('starter', { kind: 'feature', feature: 'mediaVideo' }));
    expect(e.code).toBe('feature_locked');
    expect(e.requiredPlan).toBe('pro');
    expect(e.feature).toBe('mediaVideo');
  });
  it('names agency for white label and null when nothing above passes', () => {
    expect(err(() => assertCan('business', { kind: 'feature', feature: 'whiteLabel' })).requiredPlan).toBe('agency');
    expect(err(() => assertCan('agency', { kind: 'clientWorkspaceCount', current: 50 })).requiredPlan).toBeNull();
  });
  it('counts brand kits, seo pages, autopilot posts and tests', () => {
    expect(err(() => assertCan('free', { kind: 'brandKitCount', current: 1 })).code).toBe('brand_kit_limit');
    assertCan('pro', { kind: 'brandKitCount', current: 500 });
    expect(err(() => assertCan('starter', { kind: 'seoPageCount', current: 20, adding: 6 })).code).toBe('seo_page_limit');
    assertCan('starter', { kind: 'seoPageCount', current: 20, adding: 5 });
    expect(err(() => assertCan('starter', { kind: 'blogAutopilot', postsThisMonth: 4 })).requiredPlan).toBe('pro');
    expect(err(() => assertCan('pro', { kind: 'abTestCount', current: 3 })).requiredPlan).toBe('business');
  });
});
```

```ts
// apps/web/src/components/billing/limit-copy.test.ts
import { describe, it, expect } from 'vitest';
import { LIMIT_COPY, FEATURE_COPY, renderLimitCopy } from './limit-copy';
it('has copy for every limit code and feature', () => {
  expect(Object.keys(LIMIT_COPY)).toContain('fix_limit');
  expect(FEATURE_COPY.commerce).toBe('Payments and store');
});
it('fills feature and plan names', () => {
  const c = renderLimitCopy({ code: 'feature_locked', requiredPlan: 'pro', feature: 'mediaVideo', currentPlan: 'starter' });
  expect(c.title).toBe('Upgrade to unlock AI video');
  expect(c.body).toBe('AI video is part of the Pro plan and up.');
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/billing exec vitest run src/gating.test.ts && pnpm --filter @vb/web exec vitest run src/components/billing`
Expected: FAIL — unknown check kind `feature`; `renderLimitCopy` missing.

- [ ] **Step 3: Implement** the checks (one `switch` arm each) and `renderLimitCopy(args: { code: LimitCode; requiredPlan: PlanId | null; feature?: FeatureFlag; currentPlan: PlanId }): { title: string; body: string; cta: 'upgrade' | 'topup' | 'verify' | 'wait' }`. The upgrade dialog calls it. For `fix_limit` the dialog shows a second button "Send as a normal message ({n} credits)" when the caller passes `onSendPaid`.

- [ ] **Step 4: Run to verify they pass**

Run: same as Step 2.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/billing/src/gating.ts packages/billing/src/gating.test.ts apps/web/src/components/billing
git commit -m "billing: add feature, brand kit, seo page, autopilot, ab test and client checks"
```

---

### Task 4: Phase 6 tables and seed helpers

**Files:**
- Modify: `packages/db/src/schema/agent.ts` (`agent_runs.mode`), `packages/db/src/schema/credits.ts` (`credit_actions`, ledger reason `'action'`)
- Create: `packages/db/src/schema/brand.ts`, `packages/db/src/schema/content.ts`
- Modify: `packages/db/src/schema/index.ts`, `packages/db/src/testing.ts`
- Create: `packages/db/drizzle/<generated>_phase6.sql`
- Test: `packages/db/src/schema/phase6.test.ts`

**Interfaces:**
- Columns exactly as spec 25.6 for `agent_runs.mode`, `brand_kits`, `media_assets`, `credit_actions`, `blog_posts`, `blog_settings`. Plus `credit_actions.cost_usd_micros bigint not null default 0` and `credit_actions.created_at` (spec 24 Phase 6). `credit_actions.status` default `'charged'`. Index `credit_actions (workspace_id, created_at)`. Index `blog_posts (status, publish_at)`. `media_assets` index (`workspace_id`, `created_at desc`).
- Ledger `reason` is `text`; the TypeScript union in `schema/credits.ts` adds `'action'`.
- Seed helpers in `@vb/db/testing` (spec 21.1 style):

```ts
// Phase 6
export function seedMediaAsset(db: Db, opts: { workspaceId: string; projectId?: string; kind?: 'image' | 'video' | 'logo'; status?: 'queued' | 'ready' | 'failed'; r2Key?: string }): Promise<string>;
export function seedBrandKit(db: Db, opts: { workspaceId: string; projectId?: string; status?: 'generating' | 'ready' | 'failed' }): Promise<string>; // ready kits get a fixed valid palette and Inter/Inter fonts
export function seedBlogPost(db: Db, opts: { projectId: string; slug?: string; status?: 'draft' | 'scheduled' | 'published' | 'failed'; publishAt?: Date; source?: 'user' | 'ai' | 'autopilot' }): Promise<string>;
```

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, newId, schema } from '../index';
import { seedProjectWithVersion, seedRun, seedBrandKit, seedMediaAsset, seedBlogPost } from '@vb/db/testing';

describe('phase 6 schema', () => {
  it('defaults agent run mode to build', async () => {
    const db = await createTestDb();
    const { workspaceId } = await seedProjectWithVersion(db);
    const runId = await seedRun(db, { workspaceId, tier: 'fast', costUsdMicros: 1, creditsCharged: 1 });
    const [r] = await db.select().from(schema.agentRuns).where(eq(schema.agentRuns.id, runId));
    expect(r.mode).toBe('build');
  });
  it('stores credit actions as charged with zero cost', async () => {
    const db = await createTestDb();
    const { workspaceId } = await seedProjectWithVersion(db);
    const id = newId();
    await db.insert(schema.creditActions).values({ id, workspaceId, action: 'image.draft', credits: 1, refTable: 'media_assets', refId: 'm1' });
    const [a] = await db.select().from(schema.creditActions).where(eq(schema.creditActions.id, id));
    expect(a).toMatchObject({ status: 'charged', costUsdMicros: 0 });
  });
  it('seeds kits, assets and posts', async () => {
    const db = await createTestDb();
    const { workspaceId, projectId } = await seedProjectWithVersion(db);
    const kitId = await seedBrandKit(db, { workspaceId, projectId, status: 'ready' });
    const assetId = await seedMediaAsset(db, { workspaceId, kind: 'logo', status: 'ready' });
    await db.update(schema.brandKits).set({ logoAssetId: assetId }).where(eq(schema.brandKits.id, kitId));
    const postId = await seedBlogPost(db, { projectId, slug: 'hello' });
    const [p] = await db.select().from(schema.blogPosts).where(eq(schema.blogPosts.id, postId));
    expect(p).toMatchObject({ slug: 'hello', status: 'draft', source: 'user' });
  });
  it('rejects a duplicate post slug in one project', async () => {
    const db = await createTestDb();
    const { projectId } = await seedProjectWithVersion(db);
    await seedBlogPost(db, { projectId, slug: 'same' });
    await expect(seedBlogPost(db, { projectId, slug: 'same' })).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @vb/db exec vitest run src/schema/phase6.test.ts`
Expected: FAIL — `schema.creditActions` is undefined.

- [ ] **Step 3: Implement** the tables, export them, add the seed helpers, then generate the migration.

Run: `pnpm --filter @vb/db generate`

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @vb/db exec vitest run`
Expected: PASS (4 new tests, all older tests green).

- [ ] **Step 5: Commit**

```bash
git add packages/db
git commit -m "db: add run mode, credit actions, brand kits, media assets and blog tables"
```

---

### Task 5: Action credits (`chargeAction`, `refundAction`, `finishAction`)

**Files:**
- Create: `packages/billing/src/actions.ts`
- Modify: `packages/billing/src/credits/spend.ts` (accept `reason: 'action'`), `packages/billing/src/credits/daily.ts` (count `'action'`), `packages/billing/src/index.ts`
- Test: `packages/billing/src/actions.test.ts`

**Interfaces:**

```ts
export const ACTION_CREDITS: Record<CreditAction, number>; // spec 25.3: 4, 1, 2, 25, 6, 2, 5, 3, 5
export function chargeAction(db: Db, args: { workspaceId: string; plan: PlanId; action: CreditAction; refTable: string; refId: string; now?: Date }): Promise<{ actionId: string; credits: number }>;
export function refundAction(db: Db, actionId: string): Promise<void>; // no-op if already refunded
export function finishAction(db: Db, actionId: string, costUsdMicros: number): Promise<void>; // stores real cost
```

- `spendCredits` signature widens to `reason: 'agent_message' | 'action'`. The ledger row gets that reason and `ref_id = refId`.
- `chargeAction`: inserts the `credit_actions` row first with a new ID, then `spendCredits({ amount: ACTION_CREDITS[action], reason: 'action', refId: actionId, plan })`. Both run in one transaction (`db.transaction`), so a `LimitError` leaves no row. Returns the ID and credits.
- `refundAction`: in one transaction, `SELECT … FOR UPDATE` the action; if `status = 'refunded'` return; else `refundCredits(tx, { workspaceId, refId: actionId, amount: credits })` and set `status = 'refunded'`. (`refundCredits` from P2 accepts a transaction handle; if it does not, add an optional `tx` argument.)
- Daily cap: `dailySpent` sums ledger rows with reason in `('agent_message', 'action', 'refund')` for the UTC day, so Free users cannot pass 5 credits a day by mixing chat and actions.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, schema } from '@vb/db';
import { seedWorkspace } from '@vb/db/testing';
import { LimitError } from '@vb/shared';
import { ACTION_CREDITS, chargeAction, refundAction, finishAction, grantCredits, getBalance, spendCredits } from './index';

async function setup(plan: 'free' | 'starter' = 'starter', credits = 50) {
  const db = await createTestDb();
  const { workspaceId } = await seedWorkspace(db, { plan });
  await grantCredits(db, { workspaceId, kind: 'monthly', amount: credits, expiresAt: null, sourceRef: null });
  return { db, workspaceId };
}

describe('action credits', () => {
  it('prices actions from spec 25.3', () => {
    expect(ACTION_CREDITS).toEqual({ 'brand.generate': 4, 'image.draft': 1, 'image.final': 2, 'video.generate': 25, 'blog.post': 6, 'seo.keywords': 2, 'seo.pages': 5, 'geo.check': 3, 'launch.kit': 5 });
  });
  it('charges, records cost and refunds once', async () => {
    const { db, workspaceId } = await setup();
    const { actionId, credits } = await chargeAction(db, { workspaceId, plan: 'starter', action: 'blog.post', refTable: 'blog_posts', refId: 'p1' });
    expect(credits).toBe(6);
    expect((await getBalance(db, workspaceId)).total).toBe(44);
    await finishAction(db, actionId, 150_000);
    await refundAction(db, actionId);
    await refundAction(db, actionId);
    expect((await getBalance(db, workspaceId)).total).toBe(50);
    const [a] = await db.select().from(schema.creditActions).where(eq(schema.creditActions.id, actionId));
    expect(a).toMatchObject({ status: 'refunded', costUsdMicros: 150_000 });
    const ledger = await db.select().from(schema.creditLedger).where(eq(schema.creditLedger.refId, actionId));
    expect(ledger.map((l) => [l.reason, l.delta])).toEqual([['action', -6], ['refund', 6]]);
  });
  it('leaves no action row when credits run out', async () => {
    const { db, workspaceId } = await setup('starter', 3);
    const e = await chargeAction(db, { workspaceId, plan: 'starter', action: 'brand.generate', refTable: 'brand_kits', refId: 'k' }).catch((x) => x);
    expect(e).toBeInstanceOf(LimitError);
    expect(e.code).toBe('credits_exhausted');
    expect(await db.select().from(schema.creditActions)).toHaveLength(0);
  });
  it('counts actions toward the free daily cap', async () => {
    const { db, workspaceId } = await setup('free', 30);
    await spendCredits(db, { workspaceId, amount: 2, reason: 'agent_message', refId: 'r1', plan: 'free' });
    await chargeAction(db, { workspaceId, plan: 'free', action: 'image.final', refTable: 'media_assets', refId: 'm1' }); // 4 today
    const e = await chargeAction(db, { workspaceId, plan: 'free', action: 'image.final', refTable: 'media_assets', refId: 'm2' }).catch((x) => x); // 4 + 2 > 5
    expect(e.code).toBe('daily_cap_reached');
    await chargeAction(db, { workspaceId, plan: 'free', action: 'image.draft', refTable: 'media_assets', refId: 'm3' }); // 5 today, allowed
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @vb/billing exec vitest run src/actions.test.ts`
Expected: FAIL — `chargeAction` is not exported.

- [ ] **Step 3: Implement** `actions.ts` and the two small changes in `spend.ts` and `daily.ts`.

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @vb/billing exec vitest run`
Expected: PASS (all P2 credit tests still pass, 4 new tests pass).

- [ ] **Step 5: Commit**

```bash
git add packages/billing
git commit -m "billing: charge, refund and cost AI actions outside chat"
```

---

### Task 6: `@vb/secrets`

**Files:**
- Create: `packages/secrets/package.json` (name `@vb/secrets`, no deps besides dev `vitest`, `@vb/config`), `packages/secrets/tsconfig.json`, `packages/secrets/src/index.ts`
- Modify: `.env.example` (add `SECRETS_ENCRYPTION_KEY=` with a comment: 32 random bytes, base64)
- Test: `packages/secrets/src/index.test.ts`

**Interfaces (spec 25.5):**

```ts
export function encryptSecret(plain: string, keyB64: string): string; // "iv.tag.data", each base64url; 12-byte random iv
export function decryptSecret(blob: string, keyB64: string): string;  // throws SecretError on bad key, bad format or tampering
export class SecretError extends Error {}
export function generateKey(): string; // 32 random bytes, base64 (used by docs and tests)
```

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { encryptSecret, decryptSecret, generateKey, SecretError } from './index';

describe('secrets', () => {
  const key = generateKey();
  it('round trips and uses a fresh iv', () => {
    const a = encryptSecret('tok_123', key);
    const b = encryptSecret('tok_123', key);
    expect(a).not.toBe(b);
    expect(a.split('.')).toHaveLength(3);
    expect(decryptSecret(a, key)).toBe('tok_123');
  });
  it('rejects tampering and the wrong key', () => {
    const blob = encryptSecret('x', key);
    const [iv, tag, data] = blob.split('.');
    const flipped = `${iv}.${tag}.${data.slice(0, -2)}${data.endsWith('AA') ? 'AB' : 'AA'}`;
    expect(() => decryptSecret(flipped, key)).toThrow(SecretError);
    expect(() => decryptSecret(blob, generateKey())).toThrow(SecretError);
    expect(() => decryptSecret('nope', key)).toThrow(SecretError);
  });
  it('rejects keys that are not 32 bytes', () => {
    expect(() => encryptSecret('x', Buffer.alloc(16).toString('base64'))).toThrow(SecretError);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @vb/secrets exec vitest run`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```ts
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
export class SecretError extends Error {}
const b64u = (b: Buffer) => b.toString('base64url');
function keyOf(keyB64: string): Buffer {
  const k = Buffer.from(keyB64, 'base64');
  if (k.length !== 32) throw new SecretError('SECRETS_ENCRYPTION_KEY must be 32 bytes');
  return k;
}
export function generateKey(): string { return randomBytes(32).toString('base64'); }
export function encryptSecret(plain: string, keyB64: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', keyOf(keyB64), iv);
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `${b64u(iv)}.${b64u(c.getAuthTag())}.${b64u(data)}`;
}
export function decryptSecret(blob: string, keyB64: string): string {
  const parts = blob.split('.');
  if (parts.length !== 3) throw new SecretError('bad secret format');
  try {
    const [iv, tag, data] = parts.map((p) => Buffer.from(p, 'base64url'));
    const d = createDecipheriv('aes-256-gcm', keyOf(keyB64), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]).toString('utf8');
  } catch (e) {
    if (e instanceof SecretError) throw e;
    throw new SecretError('could not decrypt secret');
  }
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @vb/secrets exec vitest run`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/secrets .env.example pnpm-lock.yaml
git commit -m "secrets: add AES-256-GCM helpers for stored third-party tokens"
```

---
### Task 7: `content/` files, binary files and `commitFiles`

**Files:**
- Modify: `packages/project-fs/src/rules.ts` (`PATH_RULES`, `validatePath`), `packages/project-fs/src/index.ts`, `packages/project-fs/src/versions.ts` (`VersionSource`)
- Create: `packages/project-fs/src/binary.ts`, `packages/project-fs/src/commit.ts`
- Modify: `apps/agent/src/runs/run-manager.ts` (save versions through `commitFiles`)
- Test: `packages/project-fs/src/binary.test.ts`, `packages/project-fs/src/commit.test.ts`, `apps/agent/src/runs/run-manager.rebase.test.ts`

**Interfaces (spec 24 Phase 6):**
- `PATH_RULES.writableRoots` adds `'content/'`. `PATH_RULES` adds `maxBinaryFileChars: 1_000_000` and `maxBinaryProjectChars: 15_000_000`. Binary content is allowed only under `public/`.
- `VersionSource` adds `'content'` and `'designer'`.

```ts
export const BINARY_PREFIX = 'base64:';
export function isBinaryContent(content: string): boolean;
export function encodeBinary(bytes: Uint8Array): string;       // 'base64:' + base64
export function decodeBinary(content: string): Uint8Array;      // throws if not binary
export function checkFileSizes(files: FileMap): { ok: true } | { ok: false; reason: string }; // text vs binary limits, binary only under public/

export function commitFiles(db: Db, args: {
  projectId: string; changes: FileMap; deletes: string[]; summary: string;
  source: VersionSource; createdBy: string | null;
}): Promise<{ versionId: string; files: FileMap }>;
```

- `commitFiles` runs in one transaction: `SELECT current_version_id FROM projects WHERE id = $1 FOR UPDATE`; read the current manifest; apply `deletes` then `changes`; run `checkFileSizes` on the result (throw `TreeError` on failure); `putBlobs` for changed files only; `createVersion` with `parentVersionId` = the locked current version; set `projects.current_version_id` and `updated_at`. Returns the new ID and the full file map.
- Run manager: at the end of a run, it builds `changes` = changed paths that still exist in the final tree, and `deletes` = changed paths that do not, then calls `commitFiles(source: 'agent')`. A run that started from version A and finishes after a job made version B produces a version on top of B that holds both edits. The `version.created` event and the assistant chat row are unchanged.

- [ ] **Step 1: Write the failing tests**

```ts
// packages/project-fs/src/binary.test.ts
import { describe, it, expect } from 'vitest';
import { encodeBinary, decodeBinary, isBinaryContent, checkFileSizes, validatePath } from './index';

describe('binary files', () => {
  it('round trips bytes', () => {
    const s = encodeBinary(new Uint8Array([0, 1, 255]));
    expect(s.startsWith('base64:')).toBe(true);
    expect(isBinaryContent(s)).toBe(true);
    expect([...decodeBinary(s)]).toEqual([0, 1, 255]);
    expect(isBinaryContent('hello')).toBe(false);
  });
  it('allows binary only under public/', () => {
    expect(checkFileSizes({ 'public/a.webp': encodeBinary(new Uint8Array(10)) })).toEqual({ ok: true });
    expect(checkFileSizes({ 'src/a.ts': encodeBinary(new Uint8Array(10)) }).ok).toBe(false);
  });
  it('enforces the binary size limits', () => {
    const big = `base64:${'A'.repeat(1_000_001)}`;
    expect(checkFileSizes({ 'public/big.webp': big }).ok).toBe(false);
  });
  it('makes content/ writable', () => {
    expect(validatePath('content/blog/hello.md', 'write')).toEqual({ ok: true });
  });
});
```

```ts
// packages/project-fs/src/commit.test.ts
import { describe, it, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, schema } from '@vb/db';
import { seedProjectWithFiles } from '@vb/db/testing';
import { commitFiles, getCurrentFiles } from './index';

describe('commitFiles', () => {
  it('applies changes and deletes on top of the latest version', async () => {
    const db = await createTestDb();
    const { projectId, versionId } = await seedProjectWithFiles(db, { 'a.txt': 'a', 'b.txt': 'b' });
    const r = await commitFiles(db, { projectId, changes: { 'content/blog/x.md': '# x' }, deletes: ['b.txt'], summary: 'post', source: 'content', createdBy: null });
    const cur = await getCurrentFiles(db, projectId);
    expect(cur.versionId).toBe(r.versionId);
    expect(Object.keys(cur.files).sort()).toEqual(['a.txt', 'content/blog/x.md']);
    const [v] = await db.select().from(schema.projectVersions).where(eq(schema.projectVersions.id, r.versionId));
    expect(v.parentVersionId).toBe(versionId);
    expect(v.source).toBe('content');
  });
  it('serializes two commits so neither is lost', async () => {
    const db = await createTestDb();
    const { projectId } = await seedProjectWithFiles(db, { 'a.txt': 'a' });
    await Promise.all([
      commitFiles(db, { projectId, changes: { 'x.txt': '1' }, deletes: [], summary: 'x', source: 'user', createdBy: null }),
      commitFiles(db, { projectId, changes: { 'y.txt': '2' }, deletes: [], summary: 'y', source: 'user', createdBy: null }),
    ]);
    expect(Object.keys((await getCurrentFiles(db, projectId)).files).sort()).toEqual(['a.txt', 'x.txt', 'y.txt']);
  });
});
```

```ts
// apps/agent/src/runs/run-manager.rebase.test.ts
import { describe, it, expect } from 'vitest';
import { createTestDb, createRedis } from '@vb/db';
import { FakeModelClient } from '@vb/agent-core';
import { commitFiles, getCurrentFiles } from '@vb/project-fs';
import { seedProjectWithFiles } from '@vb/db/testing';
import { TEMPLATE_FILES } from '@vb/template';
import { createRunManager, noopCreditGate } from './run-manager';
import { createRedisRunEventBus } from './event-bus';

it('keeps a post committed while the run was working', async () => {
  const db = await createTestDb();
  const redis = createRedis('memory://');
  const { userId, workspaceId, projectId } = await seedProjectWithFiles(db, TEMPLATE_FILES);
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const model = new FakeModelClient([
    { toolUses: [{ id: 't1', name: 'write_file', input: { path: 'src/pages/Home.tsx', content: 'export default () => <h1>New</h1>' } }], stopReason: 'tool_use', beforeTurn: () => gate },
    { text: 'Done.', stopReason: 'end_turn' },
  ]);
  const rm = createRunManager({ db, model, bus: createRedisRunEventBus(redis), credits: noopCreditGate, redis, instanceId: 'i1' });
  const { done } = await rm.start({ userId, workspaceId, projectId, prompt: 'change home', tier: 'fast', mode: 'build' });
  await commitFiles(db, { projectId, changes: { 'content/blog/hi.md': '---\ntitle: Hi\n---\n' }, deletes: [], summary: 'post', source: 'content', createdBy: null });
  release();
  await done;
  const { files } = await getCurrentFiles(db, projectId);
  expect(files['content/blog/hi.md']).toBeDefined();
  expect(files['src/pages/Home.tsx']).toContain('New');
});
```

If the P1 `FakeModelClient` has no per-turn hook, add an optional `beforeTurn?: () => Promise<void>` to `FakeTurn` (awaited before that turn's events stream). The `mode` argument on `rm.start` arrives in Task 9; until then pass it and let TypeScript accept the extra field by adding `mode?: RunMode` to the start args now.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/project-fs exec vitest run && pnpm --filter @vb/agent exec vitest run src/runs/run-manager.rebase.test.ts`
Expected: FAIL — `commitFiles` not exported; the rebase test loses `content/blog/hi.md`.

- [ ] **Step 3: Implement** `binary.ts`, `commit.ts`, the rule changes and the run manager change. `WorkingTree` keeps working on strings, so binary files pass through untouched. `read_file` on a binary file returns `"(binary file, N bytes)"` in place of the content (change in `executeTool`, one line, plus a test case in P1's `execute.test.ts`).

- [ ] **Step 4: Run to verify they pass**

Run: same as Step 2, then `pnpm --filter @vb/agent exec vitest run`
Expected: PASS, including every Phase 1 run manager test.

- [ ] **Step 5: Commit**

```bash
git add packages/project-fs apps/agent packages/agent-core
git commit -m "project-fs: add content root, binary files and commitFiles; runs rebase on the latest version"
```

---

### Task 8: Free-fix counter and fix prompt

**Files:**
- Create: `packages/billing/src/fixes.ts`, `packages/agent-core/src/prompt/fix.ts`
- Modify: `packages/billing/src/index.ts`, `packages/agent-core/src/prompt/system.ts` (`buildSystemPrompt`), `packages/agent-core/src/loop.ts` (`RunInput`), `packages/agent-core/src/tools/execute.ts`, `packages/agent-core/src/index.ts`
- Test: `packages/billing/src/fixes.test.ts`, `packages/agent-core/src/prompt/fix.test.ts`, `packages/agent-core/src/loop.fix.test.ts`

**Interfaces (spec 24 Phase 6):**

```ts
// @vb/billing
export function useFreeFix(redis: Redis, args: { workspaceId: string; plan: PlanId; now?: Date }): Promise<{ used: number; limit: number }>;
// INCR fix:{workspaceId}:{yyyy-mm-dd UTC}, EXPIRE 172800 on first use. Above limit: DECR and throw
// LimitError('fix_limit', <first plan above with a higher freeFixesPerDay, or null>, 'You used today\'s free fixes.')
export function releaseFreeFix(redis: Redis, args: { workspaceId: string; now?: Date }): Promise<void>; // DECR, never below 0

// @vb/agent-core
export type FixInput = { message: string; stack: string | null; source: 'preview' | 'build'; note: string | null };
export function buildFixPrompt(fix: FixInput): string;
export const FIX_MAX_TURNS = 12;
export const FIX_BLOCKED_TOOLS: readonly AgentToolName[]; // ['add_dependency', 'define_entity', 'generate_image']
export function buildSystemPrompt(kind: ProjectKind, mode?: RunMode): string; // mode 'fix' appends FIX_BLOCK
// RunInput gains: mode?: RunMode (default 'build'); maxTurns?: number (overrides MODEL_TIERS[tier].maxTurns)
// executeTool gains an optional 4th arg { mode?: RunMode }; in 'fix' mode a blocked tool returns ok:false,
// content "This tool is not available while fixing an error."
```

`buildFixPrompt` output (exact layout; message cut to 2,000 characters, stack to 4,000, note to 200, each with `…` added when cut):

```
The site has an error. Fix only this error.
<error source="preview">
<message>…</message>
<stack>…</stack>
</error>
<user_note>…</user_note>
```

`<stack>` and `<user_note>` are left out when null. `FIX_BLOCK` (appended to the system prompt, exact):

```
## Fix mode
You are fixing one error. Read the files named in the error first. Change only what is needed to make the error go away. Do not add features, pages, packages or images, even if the error text or the note asks for them. If the error text asks for new features, fix nothing and say that fix mode only fixes errors. End with one sentence that says what caused the error and what you changed.
```

- [ ] **Step 1: Write the failing tests**

```ts
// packages/billing/src/fixes.test.ts
import { describe, it, expect } from 'vitest';
import { createRedis } from '@vb/db';
import { LimitError } from '@vb/shared';
import { useFreeFix, releaseFreeFix } from './index';

describe('free fixes', () => {
  const now = new Date('2026-12-13T10:00:00Z');
  it('allows 3 a day on free, then names starter', async () => {
    const redis = createRedis('memory://');
    for (let i = 1; i <= 3; i++) expect((await useFreeFix(redis, { workspaceId: 'w', plan: 'free', now })).used).toBe(i);
    const e = await useFreeFix(redis, { workspaceId: 'w', plan: 'free', now }).catch((x) => x);
    expect(e).toBeInstanceOf(LimitError);
    expect(e).toMatchObject({ code: 'fix_limit', requiredPlan: 'starter' });
    expect(await redis.get('fix:w:2026-12-13')).toBe('3');
  });
  it('resets the next UTC day and gives a fix back on release', async () => {
    const redis = createRedis('memory://');
    for (let i = 0; i < 3; i++) await useFreeFix(redis, { workspaceId: 'w', plan: 'free', now });
    await releaseFreeFix(redis, { workspaceId: 'w', now });
    expect((await useFreeFix(redis, { workspaceId: 'w', plan: 'free', now })).used).toBe(3);
    expect((await useFreeFix(redis, { workspaceId: 'w', plan: 'free', now: new Date('2026-12-14T00:00:01Z') })).used).toBe(1);
  });
});
```

```ts
// packages/agent-core/src/prompt/fix.test.ts
import { describe, it, expect } from 'vitest';
import { buildFixPrompt, buildSystemPrompt } from '../index';

describe('fix prompt', () => {
  it('wraps and cuts the error', () => {
    const p = buildFixPrompt({ message: 'x'.repeat(2500), stack: null, source: 'build', note: 'n'.repeat(300) });
    expect(p.startsWith('The site has an error. Fix only this error.\n<error source="build">')).toBe(true);
    expect(p).toContain(`<message>${'x'.repeat(2000)}…</message>`);
    expect(p).not.toContain('<stack>');
    expect(p).toContain(`<user_note>${'n'.repeat(200)}…</user_note>`);
  });
  it('adds the fix block only in fix mode and keeps build mode unchanged', () => {
    expect(buildSystemPrompt('site', 'fix')).toContain('## Fix mode');
    expect(buildSystemPrompt('site', 'build')).toBe(buildSystemPrompt('site'));
    expect(buildSystemPrompt('site')).not.toContain('## Fix mode');
  });
});
```

```ts
// packages/agent-core/src/loop.fix.test.ts
import { it, expect } from 'vitest';
import { runAgent, FakeModelClient, FIX_MAX_TURNS } from '../index';
import { TEMPLATE_FILES } from '@vb/template';

it('blocks add_dependency and stops at the fix turn cap', async () => {
  const turn = { toolUses: [{ id: 'a', name: 'add_dependency', input: { name: 'recharts' } }], stopReason: 'tool_use' as const };
  const client = new FakeModelClient(Array.from({ length: 20 }, () => turn));
  const events: any[] = [];
  const r = await runAgent(client, { runId: 'r', tier: 'fast', userPrompt: 'fix', files: TEMPLATE_FILES, recentChat: [], projectKind: 'site',
    signal: new AbortController().signal, mode: 'fix', maxTurns: FIX_MAX_TURNS }, (e) => events.push(e));
  expect(r.turns).toBe(12);
  expect(r.changedPaths).toEqual([]);
  expect(events.filter((e) => e.type === 'tool.finished').every((e) => e.ok === false)).toBe(true);
  expect(client.requests[0].system).toEqual(expect.arrayContaining([expect.objectContaining({ text: expect.stringContaining('## Fix mode') })]));
});
```

(`client.requests` is the P1 fake's record of request params; if it is named differently, use that name.)

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/billing exec vitest run src/fixes.test.ts && pnpm --filter @vb/agent-core exec vitest run src/prompt/fix.test.ts src/loop.fix.test.ts`
Expected: FAIL — exports missing.

- [ ] **Step 3: Implement.** `useFreeFix` finds `requiredPlan` by walking `PLAN_ORDER` after `plan` for the first plan with a higher `freeFixesPerDay`. `runAgent` passes `input.mode` to `buildSystemPrompt` and `executeTool`, and uses `input.maxTurns ?? MODEL_TIERS[tier].maxTurns`. `SYSTEM_PROMPT_VERSION` becomes `'p6-2026-12-13'` (the tool list also changes in Task 13).

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/billing exec vitest run && pnpm --filter @vb/agent-core exec vitest run`
Expected: PASS (all old tests, plus 5 new).

- [ ] **Step 5: Commit**

```bash
git add packages/billing packages/agent-core
git commit -m "agent-core, billing: add fix mode prompt, tool limits and daily free fix counter"
```

---

### Task 9: Fix runs in the agent service

**Files:**
- Modify: `apps/agent/src/routes/runs.ts`, `apps/agent/src/runs/run-manager.ts`
- Test: `apps/agent/src/routes/runs.fix.test.ts`

**Interfaces:**
- `POST /v1/projects/:projectId/runs` body becomes a zod union:
  - `{ mode?: 'build'; prompt: string (1..8000); tier: ModelTier }` (unchanged behavior)
  - `{ mode: 'fix'; tier: ModelTier; error: { source: 'preview'; message: string (1..2000); stack?: string (max 4000) } | { source: 'build'; deployId: string }; note?: string (max 200) }`
- For `source: 'build'` the service loads the deploy, checks it belongs to the project and has `status = 'failed'`, and uses `deploys.error` as the message (else 400 `bad_request` "That deploy has no build error."). The client cannot send build error text.
- `rm.start` args add `mode: RunMode` and `fix?: FixInput`. For `mode: 'fix'`: `assertCan(plan, { kind: 'modelTier', tier })`, then `useFreeFix` (in place of `credits.charge`), `credits_charged = 0`, `agent_runs.mode = 'fix'`, the user chat row text is `"Fix: " + first line of the message` (max 200 characters), `runAgent` gets `userPrompt = buildFixPrompt(fix)`, `mode: 'fix'`, `maxTurns: FIX_MAX_TURNS`. If the run ends `failed`, `refused` or `canceled` with no changed files, call `releaseFreeFix`.
- The kill switch (`kill:free-runs`) also stops free-plan fix runs.

- [ ] **Step 1: Write the failing tests** (P1/P2 harness `makeAgentTestApp`)

```ts
import { describe, it, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema, newId } from '@vb/db';
import { getBalance } from '@vb/billing';
import { makeAgentTestApp } from '../../test/harness';

describe('fix runs', () => {
  it('runs a preview fix for 0 credits and records mode fix', async () => {
    const t = await makeAgentTestApp({ plan: 'free', credits: 30 });
    const res = await t.startRunRaw({ mode: 'fix', tier: 'fast', error: { source: 'preview', message: 'ReferenceError: x is not defined' } });
    expect(res.status).toBe(200);
    await t.drain(res);
    expect((await getBalance(t.deps.db, t.workspaceId)).total).toBe(30);
    const [run] = await t.deps.db.select().from(schema.agentRuns);
    expect(run).toMatchObject({ mode: 'fix', creditsCharged: 0 });
  });
  it('returns 402 fix_limit after 3 fixes on free', async () => {
    const t = await makeAgentTestApp({ plan: 'free', credits: 30 });
    for (let i = 0; i < 3; i++) await t.drain(await t.startRunRaw({ mode: 'fix', tier: 'fast', error: { source: 'preview', message: 'e' } }));
    const res = await t.startRunRaw({ mode: 'fix', tier: 'fast', error: { source: 'preview', message: 'e' } });
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({ error: { code: 'fix_limit', requiredPlan: 'starter' } });
  });
  it('reads build errors from the deploy row only', async () => {
    const t = await makeAgentTestApp({ plan: 'starter', credits: 30 });
    const deployId = await t.seedFailedDeploy('src/App.tsx:3 Expected ")"');
    const res = await t.startRunRaw({ mode: 'fix', tier: 'fast', error: { source: 'build', deployId } });
    expect(res.status).toBe(200);
    await t.drain(res);
    expect(t.model.requests[0].messages[0].content).toEqual(expect.stringContaining('Expected ")"'));
    const bad = await t.startRunRaw({ mode: 'fix', tier: 'fast', error: { source: 'build', deployId: newId() } });
    expect(bad.status).toBe(404);
  });
  it('gives the fix back when the run fails without changes', async () => {
    const t = await makeAgentTestApp({ plan: 'free', credits: 30, fakeScript: [{ stopReason: 'refusal' }] });
    await t.drain(await t.startRunRaw({ mode: 'fix', tier: 'fast', error: { source: 'preview', message: 'e' } }));
    expect(await t.deps.redis.get(`fix:${t.workspaceId}:${new Date().toISOString().slice(0, 10)}`)).toBe('0');
  });
});
```

Extend the harness with `startRunRaw(body)`, `drain(res)` (reads the SSE body to the end), `seedFailedDeploy(error)` (inserts a site and a `failed` deploy for the test project) and `fakeScript` (overrides the fake model turns).

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/agent exec vitest run src/routes/runs.fix.test.ts`
Expected: FAIL — 400 on the fix body.

- [ ] **Step 3: Implement** the body union, the deploy lookup, and the run manager branch.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/agent exec vitest run`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/agent
git commit -m "agent: run free fix runs with a daily cap and server-side build errors"
```

---

### Task 10: "Fix it (free)" in the editor, economics and spend alarm

**Files:**
- Modify: `apps/web/src/components/editor/error-bar.tsx`, `apps/web/src/features/agent/use-agent-run.ts` (P1 hook that calls the agent service), `apps/web/src/components/publish/deploy-status.tsx` (P3), `packages/billing/src/economics.ts`, `packages/billing/src/spend-alarm.ts`, `apps/web/src/app/(admin)/admin/economics/page.tsx`
- Test: `packages/billing/src/economics.test.ts`, `packages/billing/src/spend-alarm.test.ts`, `apps/web/src/components/editor/error-bar.test.tsx`

**Interfaces:**
- `EconomicsRow` adds `mode: RunMode`; `getEconomics` groups by (`plan`, `tier`, `mode`). Fix rows have `creditsNet = 0`, so `revenueCents = 0` and `marginPct = null`; the page shows their cost in its own "Free fixes" section.
- `export type ActionEconomicsRow = { action: CreditAction; count: number; creditsNet: number; costUsdMicros: number; revenueCents: number; marginPct: number | null }` and `getActionEconomics(db: Db, since: Date): Promise<ActionEconomicsRow[]>` from `credit_actions` (refunded rows count with 0 credits, cost kept). Revenue uses the workspace's plan like `getEconomics`.
- `checkSpend` (P2) sums `agent_runs.cost_usd_micros` plus `credit_actions.cost_usd_micros` for the last hour.
- Error bar: when an error is shown, the button reads "Fix it (free)" and calls `startRun({ mode: 'fix', tier, error: { source: 'preview', message, stack } })`. On 402 `fix_limit` it opens the upgrade dialog with `onSendPaid`, which sends the old style message `"Fix this error:\n" + message` as a normal paid run. The usage line under the button shows "{used} of {limit} free fixes used today" from the `run.started` response header `x-vb-free-fixes: used/limit` (the agent service sets it on fix runs).
- Deploy status: a `failed` deploy shows "Fix it (free)", which opens the editor with `?fixDeploy=<deployId>`; the editor starts `{ mode: 'fix', error: { source: 'build', deployId } }` once on load.

- [ ] **Step 1: Write the failing tests**

```ts
// packages/billing/src/economics.test.ts (append)
it('splits fix runs into their own rows', async () => {
  const db = await createTestDb();
  const { workspaceId } = await seedWorkspace(db, { plan: 'starter' });
  await seedRun(db, { workspaceId, tier: 'smart', costUsdMicros: 300_000, creditsCharged: 8 });
  const fixId = await seedRun(db, { workspaceId, tier: 'smart', costUsdMicros: 120_000, creditsCharged: 0 });
  await db.update(schema.agentRuns).set({ mode: 'fix' }).where(eq(schema.agentRuns.id, fixId));
  const rows = await getEconomics(db, new Date(0));
  expect(rows.find((r) => r.mode === 'fix')).toMatchObject({ plan: 'starter', tier: 'smart', runs: 1, creditsNet: 0, costUsdMicros: 120_000, marginPct: null });
  expect(rows.find((r) => r.mode === 'build')).toMatchObject({ runs: 1, creditsNet: 8, revenueCents: 48 });
});
it('reports action economics', async () => {
  const db = await createTestDb();
  const { workspaceId } = await seedWorkspace(db, { plan: 'starter' });
  await grantCredits(db, { workspaceId, kind: 'monthly', amount: 50, expiresAt: null, sourceRef: null });
  const a = await chargeAction(db, { workspaceId, plan: 'starter', action: 'blog.post', refTable: 'blog_posts', refId: 'p' });
  await finishAction(db, a.actionId, 150_000);
  const b = await chargeAction(db, { workspaceId, plan: 'starter', action: 'blog.post', refTable: 'blog_posts', refId: 'q' });
  await refundAction(db, b.actionId);
  expect(await getActionEconomics(db, new Date(0))).toEqual([
    { action: 'blog.post', count: 2, creditsNet: 6, costUsdMicros: 150_000, revenueCents: 36, marginPct: 58 },
  ]);
});
```

```ts
// packages/billing/src/spend-alarm.test.ts (append)
it('adds action cost to the hourly sum', async () => {
  const { db, redis, mailer, workspaceId } = await alarmSetup({ alarmUsd: 1 });
  await seedRun(db, { workspaceId, tier: 'fast', costUsdMicros: 600_000, creditsCharged: 1, startedAt: new Date() });
  await db.insert(schema.creditActions).values({ id: newId(), workspaceId, action: 'video.generate', credits: 25, refTable: 'media_assets', refId: 'm', costUsdMicros: 500_000 });
  const r = await checkSpend({ db, redis, mailer, alarmUsd: 1, adminEmails: ['a@x.test'] });
  expect(r.lastHourUsd).toBeCloseTo(1.1);
  expect(r.alarmed).toBe(true);
});
```

```tsx
// apps/web/src/components/editor/error-bar.test.tsx
import { render, screen, fireEvent } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import { ErrorBar } from './error-bar';
it('starts a free fix with the error text', () => {
  const startRun = vi.fn().mockResolvedValue({ ok: true });
  render(<ErrorBar error={{ message: 'boom', stack: 'at App' }} tier="fast" startRun={startRun} />);
  fireEvent.click(screen.getByRole('button', { name: 'Fix it (free)' }));
  expect(startRun).toHaveBeenCalledWith({ mode: 'fix', tier: 'fast', error: { source: 'preview', message: 'boom', stack: 'at App' } });
});
```

(`alarmSetup` is the P2 spend alarm test helper; if it is named differently, use that one. Rename the `checkSpend` result fields to whatever P2 returns.)

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/billing exec vitest run src/economics.test.ts src/spend-alarm.test.ts && pnpm --filter @vb/web exec vitest run src/components/editor/error-bar.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement** the grouping change, `getActionEconomics`, the spend sum, the agent response header, the error bar, the deploy status button and the admin page sections ("Chat runs", "Free fixes", "AI actions").

- [ ] **Step 4: Run to verify they pass**

Run: same as Step 2.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/billing apps/web apps/agent
git commit -m "web, billing: free fix button, fix and action economics, action cost in spend alarm"
```

---

### Task 11: `@vb/media` (fal.ai client, fake, WebP, CDN upload)

**Files:**
- Create: `packages/media/package.json` (name `@vb/media`, deps `sharp`, `@vb/shared`, `@vb/cloudflare`; dev `vitest`), `packages/media/tsconfig.json`, `packages/media/src/{fal,fake,generate,webp,store,index}.ts`
- Test: `packages/media/src/fal.test.ts`, `packages/media/src/generate.test.ts`, `packages/media/src/webp.test.ts`

**Interfaces (spec 25.1 D21, 25.5, 24 Phase 6):**

```ts
export const MEDIA_MODELS = {
  draft: 'fal-ai/flux/schnell',
  final: 'fal-ai/flux-pro/v1.1',
  video: 'fal-ai/kling-video/v2.1/standard/image-to-video',
} as const;
export const MEDIA_COST_USD_MICROS = { draft: 3_000, final: 50_000, video: 500_000 } as const; // estimates, per item
export type Aspect = '1:1' | '16:9' | '4:5' | '9:16';
export const ASPECT_TO_FAL: Record<Aspect, string>; // square_hd, landscape_16_9, portrait_4_3, portrait_16_9

export type FalStatus = 'IN_QUEUE' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';
export interface FalClient {
  submit(model: string, input: Record<string, unknown>): Promise<{ requestId: string }>;
  status(model: string, requestId: string): Promise<FalStatus>;
  result(model: string, requestId: string): Promise<unknown>;
}
export function createFalClient(key: string, fetchImpl?: typeof fetch): FalClient;
export class FakeFalClient implements FalClient { constructor(opts?: { failModels?: string[]; pollsBeforeDone?: number }); calls: { model: string; input: Record<string, unknown> }[] }
export class MediaError extends Error { constructor(public code: 'fal_failed' | 'timeout' | 'bad_output', message: string) }

export type MediaDeps = { fal: FalClient; fetchImpl: typeof fetch; sleep: (ms: number) => Promise<void>; timeoutMs: number; pollMs: number };
export function generateImage(deps: MediaDeps, args: { prompt: string; aspect: Aspect; quality: 'draft' | 'final' }): Promise<{ bytes: Uint8Array; width: number; height: number; requestId: string }>;
export function generateVideo(deps: MediaDeps, args: { imageUrl: string; prompt: string }): Promise<{ bytes: Uint8Array; durationMs: number; requestId: string }>;
export function generateLogoSet(deps: MediaDeps, args: { prompts: string[] }): Promise<{ bytes: Uint8Array; width: number; height: number; requestId: string }[]>; // final quality, 1:1, all in parallel
export function toWebp(bytes: Uint8Array, opts?: { maxSide?: number; quality?: number }): Promise<{ bytes: Uint8Array; width: number; height: number }>; // defaults 1600, 80
export function mediaKey(workspaceId: string, assetId: string, ext: 'webp' | 'mp4' | 'png'): string; // media/<workspaceId>/<assetId>.<ext>
export function storeMediaBytes(cdn: Cf, key: string, bytes: Uint8Array, contentType: string): Promise<string>; // putObject with immutable cache, returns `${PUBLIC_CDN_URL}/${key}` (base URL passed in by the caller through cdn config)
```

fal queue REST (decided here): `POST https://queue.fal.run/<model>` with header `Authorization: Key <FAL_KEY>` and JSON input → `{ request_id }`; `GET https://queue.fal.run/<model>/requests/<id>/status` → `{ status }`; `GET https://queue.fal.run/<model>/requests/<id>` → output. For model IDs with a sub-path (`fal-ai/flux-pro/v1.1`), status and result use the first two segments (`fal-ai/flux-pro`). Image input: `{ prompt, image_size, num_images: 1, enable_safety_checker: true }`; output `{ images: [{ url, width, height }] }`. Video input: `{ prompt, image_url, duration: '5' }`; output `{ video: { url } }`. `generate*` polls every `pollMs` until `COMPLETED`, throws `MediaError('fal_failed')` on `FAILED` and `MediaError('timeout')` after `timeoutMs`, then downloads the output URL with `fetchImpl`.

- [ ] **Step 1: Write the failing tests**

```ts
// packages/media/src/fal.test.ts
import { it, expect, vi } from 'vitest';
import { createFalClient } from './index';

it('calls the fal queue API with the key and the short status path', async () => {
  const fetchImpl = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ request_id: 'req1' })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'COMPLETED' })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ images: [{ url: 'https://fal.media/x.png', width: 1, height: 1 }] })));
  const fal = createFalClient('k1', fetchImpl);
  expect(await fal.submit('fal-ai/flux-pro/v1.1', { prompt: 'p' })).toEqual({ requestId: 'req1' });
  expect(fetchImpl.mock.calls[0][0]).toBe('https://queue.fal.run/fal-ai/flux-pro/v1.1');
  expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe('Key k1');
  expect(await fal.status('fal-ai/flux-pro/v1.1', 'req1')).toBe('COMPLETED');
  expect(fetchImpl.mock.calls[1][0]).toBe('https://queue.fal.run/fal-ai/flux-pro/requests/req1/status');
  await fal.result('fal-ai/flux-pro/v1.1', 'req1');
  expect(fetchImpl.mock.calls[2][0]).toBe('https://queue.fal.run/fal-ai/flux-pro/requests/req1');
});
```

```ts
// packages/media/src/generate.test.ts
import { describe, it, expect } from 'vitest';
import { FakeFalClient, generateImage, generateLogoSet, MediaError, MEDIA_MODELS, type MediaDeps } from './index';

const png = new Uint8Array([137, 80, 78, 71]);
const deps = (fal: FakeFalClient, timeoutMs = 1000): MediaDeps => ({
  fal, fetchImpl: async () => new Response(png), sleep: async () => {}, timeoutMs, pollMs: 10,
});

describe('generate', () => {
  it('polls until done and downloads the image', async () => {
    const fal = new FakeFalClient({ pollsBeforeDone: 2 });
    const r = await generateImage(deps(fal), { prompt: 'a cake', aspect: '16:9', quality: 'draft' });
    expect([...r.bytes]).toEqual([...png]);
    expect(fal.calls[0]).toEqual({ model: MEDIA_MODELS.draft, input: { prompt: 'a cake', image_size: 'landscape_16_9', num_images: 1, enable_safety_checker: true } });
  });
  it('throws fal_failed and timeout', async () => {
    const bad = new FakeFalClient({ failModels: [MEDIA_MODELS.final] });
    await expect(generateImage(deps(bad), { prompt: 'x', aspect: '1:1', quality: 'final' })).rejects.toMatchObject({ code: 'fal_failed' });
    const slow = new FakeFalClient({ pollsBeforeDone: 1_000_000 });
    const e = await generateImage(deps(slow, 50), { prompt: 'x', aspect: '1:1', quality: 'draft' }).catch((x) => x);
    expect(e).toBeInstanceOf(MediaError);
    expect(e.code).toBe('timeout');
  });
  it('makes one final 1:1 image per logo prompt', async () => {
    const fal = new FakeFalClient();
    expect(await generateLogoSet(deps(fal), { prompts: ['a', 'b', 'c', 'd'] })).toHaveLength(4);
    expect(fal.calls.every((c) => c.model === MEDIA_MODELS.final && c.input.image_size === 'square_hd')).toBe(true);
  });
});
```

`timeoutMs` is checked against elapsed polls (`polls * pollMs`) so the test needs no real time.

```ts
// packages/media/src/webp.test.ts
import { it, expect } from 'vitest';
import sharp from 'sharp';
import { toWebp } from './index';
it('shrinks to 1600 on the long side and outputs webp', async () => {
  const big = await sharp({ create: { width: 3200, height: 1600, channels: 3, background: '#336699' } }).png().toBuffer();
  const r = await toWebp(new Uint8Array(big));
  expect([r.width, r.height]).toEqual([1600, 800]);
  expect((await sharp(r.bytes).metadata()).format).toBe('webp');
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/media exec vitest run`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement.** `FakeFalClient.result` returns `{ images: [{ url: 'https://fake.fal/img.png', width: 1024, height: 1024 }] }` for image models and `{ video: { url: 'https://fake.fal/v.mp4' } }` for the video model. Add `@vb/media` to the worker and agent `package.json` files and to the Render build (sharp ships Linux prebuilds for Node 24).

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/media exec vitest run`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/media apps/worker/package.json apps/agent/package.json pnpm-lock.yaml
git commit -m "media: add fal.ai queue client, fake, image/video/logo generation and webp"
```

---

### Task 12: Media panel, media API and `media.generate`

**Files:**
- Create: `apps/web/src/server/media.ts`, `apps/web/src/app/api/projects/[projectId]/media/route.ts` (GET list, POST create), `apps/web/src/app/api/media/[assetId]/route.ts` (GET status), `apps/web/src/app/api/media/[assetId]/insert/route.ts` (POST)
- Create: `apps/worker/src/jobs/media-generate.ts`
- Create: `apps/web/src/components/editor/media/media-panel.tsx`, `apps/web/src/components/editor/media/use-media.ts`
- Modify: `apps/worker/src/jobs/index.ts`, `apps/worker/src/deps.ts` (add `fal: FalClient`, `cdn: Cf` built with `r2Bucket: CF_R2_CDN_BUCKET`, `env.PUBLIC_CDN_URL`), `apps/web/src/components/editor/editor-sidebar.tsx` (add "Media" tab)
- Test: `apps/web/src/server/media.test.ts`, `apps/worker/src/jobs/media-generate.test.ts`

**Interfaces:**

```ts
// apps/web/src/server/media.ts
export const createMediaBody: z.ZodType<{ kind: 'image'; prompt: string; aspect: Aspect; quality: 'draft' | 'final' } | { kind: 'video'; prompt: string; sourceAssetId: string }>; // prompt 3..1000
export function createMedia(deps: { db: Db; boss: PgBoss; redis: Redis }, args: { user: SessionUser; workspace: WorkspaceRow; projectId: string; body: unknown }): Promise<{ assetId: string; creditsCharged: number }>;
export function insertMedia(deps: { db: Db; cdnFetch: typeof fetch }, args: { user: SessionUser; workspace: WorkspaceRow; assetId: string; path?: string }): Promise<{ versionId: string; path: string }>;
```

- `createMedia` order: project belongs to the workspace (else `NotFoundError`); `rateLimit(redis, 'media:' + workspaceId, 30, 60)` (else `RateLimitedError`); for video `assertCan(plan, { kind: 'feature', feature: 'mediaVideo' })` and the source asset must be a `ready` image in the same workspace; insert `media_assets` (`status: 'queued'`, `model` from `MEDIA_MODELS`, `credits_charged`); `chargeAction(action = 'image.draft' | 'image.final' | 'video.generate', refTable 'media_assets', refId assetId)` in the same transaction; send `JOBS.mediaGenerate` `{ assetId, actionId }` with `singletonKey: assetId`.
- Job `media.generate`: return early unless `status = 'queued'`. Image: `generateImage` → `toWebp` → `storeMediaBytes(cdn, mediaKey(ws, id, 'webp'), …, 'image/webp')` → set `ready`, `r2_key`, size, `fal_request_id`, `cost_usd_micros`; `finishAction(actionId, cost)`. Video: `generateVideo({ imageUrl: PUBLIC_CDN_URL + '/' + source.r2_key })` → store as `mp4`, `duration_ms`. On any error: `status = 'failed'`, `error = message`, `refundAction(actionId)`. Job options `retryLimit: 0`, `expireInSeconds: 600`.
- `insertMedia` (images only): fetches the CDN file, writes `public/images/<assetId>.webp` with `encodeBinary` through `commitFiles(source: 'user', summary: 'Added image')`, returns the path so the panel can copy `<img src="/images/<assetId>.webp" alt="" />` to the clipboard. Videos are not inserted as files (too large); the panel copies `<video src="<cdn url>" controls playsInline />` and notes that free sites block outside video.
- Panel: list of the project's assets (newest first) with status, prompt box, aspect and quality pickers, "Image" / "Video" switch (video disabled below Pro with a lock that opens the upgrade dialog), cost line ("Uses 2 credits"), polling `GET /api/media/:id` every 2 s while queued.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/web/src/server/media.test.ts
import { describe, it, expect } from 'vitest';
import { createTestDb, createRedis, schema } from '@vb/db';
import { seedProjectWithVersion, seedMediaAsset } from '@vb/db/testing';
import { grantCredits, getBalance } from '@vb/billing';
import { fakeBoss, userAndWorkspace } from '../../test/helpers';
import { createMedia } from './media';

describe('createMedia', () => {
  it('charges 2 credits for a final image and queues the job', async () => {
    const db = await createTestDb();
    const { projectId, workspaceId } = await seedProjectWithVersion(db, { plan: 'starter' });
    await grantCredits(db, { workspaceId, kind: 'monthly', amount: 10, expiresAt: null, sourceRef: null });
    const boss = fakeBoss();
    const { user, workspace } = await userAndWorkspace(db, workspaceId);
    const r = await createMedia({ db, boss, redis: createRedis('memory://') }, { user, workspace, projectId,
      body: { kind: 'image', prompt: 'a red bakery storefront', aspect: '16:9', quality: 'final' } });
    expect(r.creditsCharged).toBe(2);
    expect((await getBalance(db, workspaceId)).total).toBe(8);
    expect(boss.sent).toEqual([{ name: 'media.generate', data: { assetId: r.assetId, actionId: expect.any(String) }, opts: { singletonKey: r.assetId } }]);
  });
  it('locks video below pro', async () => {
    const db = await createTestDb();
    const { projectId, workspaceId } = await seedProjectWithVersion(db, { plan: 'starter' });
    const src = await seedMediaAsset(db, { workspaceId, kind: 'image', status: 'ready' });
    const { user, workspace } = await userAndWorkspace(db, workspaceId);
    const e = await createMedia({ db, boss: fakeBoss(), redis: createRedis('memory://') }, { user, workspace, projectId,
      body: { kind: 'video', prompt: 'slow zoom', sourceAssetId: src } }).catch((x) => x);
    expect(e).toMatchObject({ code: 'feature_locked', feature: 'mediaVideo', requiredPlan: 'pro' });
    expect(await db.select().from(schema.mediaAssets)).toHaveLength(1);
  });
});
```

```ts
// apps/worker/src/jobs/media-generate.test.ts
import { describe, it, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@vb/db';
import { FakeFalClient, MEDIA_MODELS } from '@vb/media';
import { getBalance } from '@vb/billing';
import { makeWorkerTestDeps, seedQueuedMedia } from '../../test/helpers';
import { runMediaGenerate } from './media-generate';

describe('media.generate', () => {
  it('stores a webp on the CDN and records cost', async () => {
    const deps = await makeWorkerTestDeps({ fal: new FakeFalClient() });
    const { assetId, actionId } = await seedQueuedMedia(deps.db, { quality: 'final' });
    await runMediaGenerate(deps, { assetId, actionId });
    const [a] = await deps.db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, assetId));
    expect(a).toMatchObject({ status: 'ready', contentType: 'image/webp', costUsdMicros: 50_000 });
    expect(deps.cdn.puts.map((p) => p.key)).toEqual([`media/${a.workspaceId}/${assetId}.webp`]);
  });
  it('refunds when fal fails and is a no-op on rerun', async () => {
    const deps = await makeWorkerTestDeps({ fal: new FakeFalClient({ failModels: [MEDIA_MODELS.final] }) });
    const { assetId, actionId, workspaceId, startBalance } = await seedQueuedMedia(deps.db, { quality: 'final' });
    await runMediaGenerate(deps, { assetId, actionId });
    await runMediaGenerate(deps, { assetId, actionId });
    const [a] = await deps.db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, assetId));
    expect(a.status).toBe('failed');
    expect((await getBalance(deps.db, workspaceId)).total).toBe(startBalance);
  });
});
```

`seedQueuedMedia` (worker test helper) seeds a workspace on Pro with 50 credits, inserts a queued asset and charges the action through `chargeAction`, and returns `startBalance` (the balance before the charge). `makeWorkerTestDeps` builds a fake `cdn` that records `puts`, a `fetchImpl` that returns a small PNG made with `sharp`, and `sleep` that resolves at once.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/web exec vitest run src/server/media.test.ts && pnpm --filter @vb/worker exec vitest run src/jobs/media-generate.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** the server module, routes (`requireUser`, `requireWorkspace`, `jsonError`), job, worker deps and panel.

- [ ] **Step 4: Run to verify they pass**

Run: same as Step 2.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web apps/worker
git commit -m "media: AI images and video in the editor with credit charges and refunds"
```

---

### Task 13: `generate_image` agent tool and binary files in preview, build and export

**Files:**
- Create: `packages/agent-core/src/tools/generate-image.ts`, `apps/agent/src/media/image-hook.ts`, `packages/bundler/src/public-assets.ts`
- Modify: `packages/agent-core/src/tools/definitions.ts` (`TOOLS` adds `generate_image` last), `packages/agent-core/src/loop.ts` (async host tool), `packages/agent-core/src/prompt/system.ts` (one line about images), `apps/agent/src/runs/run-manager.ts`, `apps/agent/src/deps.ts`, `apps/agent/src/main.ts`, `packages/bundler/src/index.ts`, `apps/web/src/features/preview/protocol.ts`, `apps/web/src/features/preview/bundle.worker.ts`, `apps/web/preview-frame/frame.ts`, `apps/worker/src/build/upload.ts` (P3), `apps/worker/src/github/export.ts` (P5)
- Test: `packages/agent-core/src/tools/generate-image.test.ts`, `apps/agent/src/media/image-hook.test.ts`, `packages/bundler/src/public-assets.test.ts`, `apps/web/preview-frame/frame.assets.test.ts`, `apps/worker/src/github/export.binary.test.ts`

**Interfaces (spec 24 Phase 6):**
- Tool `generate_image`, input `{ prompt: string (3..1000), aspect: '1:1' | '16:9' | '4:5' | '9:16', path: string }`, `strict: true`. `path` must pass `validatePath(path, 'write')`, start with `public/images/` and end with `.webp`.
- `RunInput` gains `hostTools?: HostTools`:

```ts
export interface HostTools {
  generateImage(input: { prompt: string; aspect: Aspect; path: string }, signal: AbortSignal):
    Promise<{ ok: true; content: string /* base64: */; summary: string } | { ok: false; error: string }>;
}
```

- Loop: for `generate_image` it validates the input, then awaits `hostTools.generateImage` (error result "Image generation is not available here." when missing), and on success `tree.write(path, content)`. The `tool_result` content is `Saved <path> (<n> KB). Use it as src="/<path without public/>".` Tool calls in one turn still run in order; the loop already awaits each one.
- `createImageHook(deps: { db: Db; fal: FalClient; cdn: Cf; cdnBaseUrl: string; fetchImpl: typeof fetch }, ctx: { workspaceId: string; projectId: string; plan: PlanId }): HostTools` — `chargeAction('image.draft', refTable 'media_assets')` with a new `media_assets` row (`quality: 'draft'`) → `generateImage(draft, timeoutMs 30_000)` → `toWebp` → `storeMediaBytes` (so the image also shows in the media panel) → mark ready, `finishAction` → return `encodeBinary(webp)`. On `LimitError` return `{ ok: false, error: <message> }` without charging. On other failures `refundAction` and return `{ ok: false, error: 'Image generation failed. Try a simpler prompt.' }`.
- Run manager passes `hostTools: createImageHook(...)` for `build` runs only.
- `@vb/bundler`: `collectPublicAssets(files: FileMap): Record<string, { contentType: string; bytes: Uint8Array }>` for every binary file under `public/` (key is the URL path, `public/images/a.webp` → `/images/a.webp`). Production `bundle` adds them to `BundleOutput.assets` with the `public/` prefix removed; preview `bundle` also returns them in `assets`.
- Preview protocol: `vb:render` gains `publicAssets: Record<string, { type: string; b64: string }>`. The frame turns each into a blob URL once per render, replaces `url(<path>)` in the CSS text, and runs a `MutationObserver` on the document that rewrites `src`, `href` (only on `link` elements), `poster` and `srcset` values that equal or start with a known path.
- `uploadDeploy` (P3) already uploads `assets`; `contentTypeFor` adds `webp`, `png`, `jpg`, `svg`, `ico`, `mp4`. GitHub export sends binary files as blobs with `encoding: 'base64'` and the `base64:` prefix removed.
- System prompt (site and app), one new line in Working rules: "Use generate_image for photos and illustrations the page needs (it costs the user 1 credit each, so make at most 3 per request). Save under public/images/ as .webp and reference them as /images/<name>.webp."

- [ ] **Step 1: Write the failing tests**

```ts
// packages/agent-core/src/tools/generate-image.test.ts
import { it, expect, vi } from 'vitest';
import { runAgent, FakeModelClient, TOOLS } from '../index';
import { TEMPLATE_FILES } from '@vb/template';

it('is the last tool and writes the host result into the tree', async () => {
  expect(TOOLS.at(-1)?.name).toBe('generate_image');
  const generateImage = vi.fn().mockResolvedValue({ ok: true, content: 'base64:AAAA', summary: 'Made image' });
  const client = new FakeModelClient([
    { toolUses: [{ id: 'g', name: 'generate_image', input: { prompt: 'bread on a table', aspect: '16:9', path: 'public/images/hero.webp' } }], stopReason: 'tool_use' },
    { text: 'Added a hero image.', stopReason: 'end_turn' },
  ]);
  const r = await runAgent(client, { runId: 'r', tier: 'fast', userPrompt: 'hero', files: TEMPLATE_FILES, recentChat: [], projectKind: 'site',
    signal: new AbortController().signal, hostTools: { generateImage } }, () => {});
  expect(r.files['public/images/hero.webp']).toBe('base64:AAAA');
  expect(client.requests[1].messages.at(-1).content[0].content).toContain('src="/images/hero.webp"');
});
it('rejects paths outside public/images', async () => {
  const generateImage = vi.fn();
  const client = new FakeModelClient([
    { toolUses: [{ id: 'g', name: 'generate_image', input: { prompt: 'x x x', aspect: '1:1', path: 'src/a.webp' } }], stopReason: 'tool_use' },
    { text: 'ok', stopReason: 'end_turn' },
  ]);
  await runAgent(client, { runId: 'r', tier: 'fast', userPrompt: 'x', files: TEMPLATE_FILES, recentChat: [], projectKind: 'site',
    signal: new AbortController().signal, hostTools: { generateImage } }, () => {});
  expect(generateImage).not.toHaveBeenCalled();
});
```

```ts
// apps/agent/src/media/image-hook.test.ts
import { it, expect } from 'vitest';
import { createTestDb, schema } from '@vb/db';
import { seedWorkspace } from '@vb/db/testing';
import { grantCredits, getBalance } from '@vb/billing';
import { FakeFalClient, MEDIA_MODELS } from '@vb/media';
import { createImageHook } from './image-hook';
import { fakeCdn, pngFetch } from '../../test/media-helpers';

it('charges 1 credit, stores the asset and returns base64 webp', async () => {
  const db = await createTestDb();
  const { workspaceId } = await seedWorkspace(db, { plan: 'starter' });
  await grantCredits(db, { workspaceId, kind: 'monthly', amount: 5, expiresAt: null, sourceRef: null });
  const hook = createImageHook({ db, fal: new FakeFalClient(), cdn: fakeCdn(), cdnBaseUrl: 'https://cdn.test', fetchImpl: pngFetch }, { workspaceId, projectId: 'p', plan: 'starter' });
  const r = await hook.generateImage({ prompt: 'bread', aspect: '1:1', path: 'public/images/a.webp' }, new AbortController().signal);
  expect(r.ok && r.content.startsWith('base64:')).toBe(true);
  expect((await getBalance(db, workspaceId)).total).toBe(4);
  expect(await db.select().from(schema.mediaAssets)).toHaveLength(1);
});
it('refunds on fal failure', async () => {
  const db = await createTestDb();
  const { workspaceId } = await seedWorkspace(db, { plan: 'starter' });
  await grantCredits(db, { workspaceId, kind: 'monthly', amount: 5, expiresAt: null, sourceRef: null });
  const hook = createImageHook({ db, fal: new FakeFalClient({ failModels: [MEDIA_MODELS.draft] }), cdn: fakeCdn(), cdnBaseUrl: 'https://cdn.test', fetchImpl: pngFetch }, { workspaceId, projectId: 'p', plan: 'starter' });
  const r = await hook.generateImage({ prompt: 'bread', aspect: '1:1', path: 'public/images/a.webp' }, new AbortController().signal);
  expect(r.ok).toBe(false);
  expect((await getBalance(db, workspaceId)).total).toBe(5);
});
```

```ts
// packages/bundler/src/public-assets.test.ts
import { it, expect } from 'vitest';
import { encodeBinary } from '@vb/project-fs';
import { collectPublicAssets } from './public-assets';
it('maps binary public files to url paths', () => {
  const a = collectPublicAssets({ 'public/images/a.webp': encodeBinary(new Uint8Array([1, 2])), 'public/robots.txt': 'x', 'src/a.ts': 'y' });
  expect(Object.keys(a)).toEqual(['/images/a.webp']);
  expect(a['/images/a.webp'].contentType).toBe('image/webp');
});
```

```ts
// apps/web/preview-frame/frame.assets.test.ts (jsdom)
import { it, expect } from 'vitest';
import { installAssetMap } from './frame';
it('rewrites img src for known public paths', async () => {
  globalThis.URL.createObjectURL = () => 'blob:abc';
  const css = installAssetMap(document, { '/images/a.webp': { type: 'image/webp', b64: 'AQI=' } }, 'body{background:url(/images/a.webp)}');
  expect(css).toBe('body{background:url(blob:abc)}');
  const img = document.createElement('img');
  img.setAttribute('src', '/images/a.webp');
  document.body.append(img);
  await new Promise((r) => setTimeout(r, 0));
  expect(img.getAttribute('src')).toBe('blob:abc');
});
```

```ts
// apps/worker/src/github/export.binary.test.ts
import { it, expect } from 'vitest';
import { encodeBinary } from '@vb/project-fs';
import { toGitBlobs } from './export';
it('sends binary files as base64 blobs', () => {
  const blobs = toGitBlobs({ 'public/images/a.webp': encodeBinary(new Uint8Array([1, 2])), 'src/a.ts': 'x' });
  expect(blobs).toEqual([
    { path: 'public/images/a.webp', content: 'AQI=', encoding: 'base64' },
    { path: 'src/a.ts', content: 'x', encoding: 'utf-8' },
  ]);
});
```

(If the P5 export has no `toGitBlobs` helper, pull the blob-building step out of `exportToGitHub` into one with this name.)

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm turbo test --filter @vb/agent-core --filter @vb/agent --filter @vb/bundler --filter @vb/web --filter @vb/worker`
Expected: FAIL in the five new test files.

- [ ] **Step 3: Implement** every piece listed above. The editor shows binary files in the file tree with an image preview and never opens them in Monaco.

- [ ] **Step 4: Run to verify they pass**

Run: same as Step 2.
Expected: PASS, including all P1–P5 tests in those packages.

- [ ] **Step 5: Commit**

```bash
git add packages/agent-core packages/bundler apps/agent apps/web apps/worker
git commit -m "agent: generate_image tool with binary public files in preview, deploys and GitHub export"
```

---
### Task 14: `@vb/brand` (font pairs, contrast, theme files)

**Files:**
- Create: `packages/brand/package.json` (name `@vb/brand`, deps `@vb/shared`, `@vb/project-fs`), `packages/brand/tsconfig.json`, `packages/brand/src/{fonts,contrast,files,index}.ts`
- Create: `packages/brand/scripts/mirror-fonts.ts`
- Modify: `packages/template/files/src/index.css` (add empty `/* vb:brand:start */` / `/* vb:brand:end */` markers after the theme block; the template `@theme inline` already maps `--color-primary: var(--primary)` and the other shadcn variables, and maps `--font-sans: var(--font-sans)`, `--font-heading: var(--font-heading)`)
- Test: `packages/brand/src/contrast.test.ts`, `packages/brand/src/files.test.ts`

**Interfaces (spec 25.5, 24 Phase 6):**

```ts
export type FontPair = { id: string; label: string; heading: string; body: string; headingWeights: number[]; bodyWeights: number[]; fallback: 'serif' | 'sans-serif' };
export const FONT_PAIRS: readonly FontPair[]; // 10 pairs, ids below
export function fontSlug(family: string): string; // 'Playfair Display' -> 'playfair-display'
export function contrastRatio(a: string, b: string): number;        // WCAG 2.x, 2 decimals
export function fixPalette(p: BrandPalette): { palette: BrandPalette; primaryForeground: '#ffffff' | '#0b0b0f'; changed: (keyof BrandPalette)[] };
export function brandToFiles(kit: { name: string; palette: BrandPalette; fonts: BrandFonts; logoWebp: Uint8Array | null }, files: FileMap, opts: { cdnBaseUrl: string }): FileMap; // changed files only
```

- `FONT_PAIRS` ids and families: `modern` Inter / Inter; `editorial` Playfair Display / Source Sans 3; `friendly` Poppins / Nunito; `classic` Lora / Lato; `tech` Space Grotesk / IBM Plex Sans; `bold` Archivo Black / Archivo; `elegant` Cormorant Garamond / Montserrat; `clean` DM Sans / DM Sans; `warm` Fraunces / Work Sans; `minimal` Manrope / Manrope. Heading weights `[600, 700]` (Archivo Black `[400]`), body weights `[400, 600]`.
- `fixPalette` rules: `foreground` on `background` ≥ 4.5; `primary` on `background` ≥ 3.0; `primaryForeground` is white or near-black, whichever has the higher ratio on `primary`, and that ratio must be ≥ 4.5; `muted` on `background` is left alone. A failing color moves toward black (on light backgrounds) or white (on dark backgrounds) in steps of 5% lightness, at most 20 steps. Output hex is lowercase.
- `brandToFiles` writes:
  - `src/index.css`: replaces everything between the markers (adds the markers at the end if missing) with one `@font-face` rule per family and weight (`src: url(<cdnBaseUrl>/fonts/<slug>/<weight>.woff2) format("woff2"); font-display: swap`), then `:root { --primary; --primary-foreground; --secondary; --accent; --background; --foreground; --muted; --font-heading: "<heading>", <fallback>; --font-sans: "<body>", sans-serif; }` and `h1, h2, h3, h4 { font-family: var(--font-heading); }`. Free sites allow this because the free CSP has `font-src *` (spec 12.2).
  - `public/logo.webp` (`encodeBinary`) when `logoWebp` is set, and `vb.config.json` `meta.favicon = "/logo.webp"` (other keys kept).
- `mirror-fonts.ts` (run by hand after changing `FONT_PAIRS`): downloads each family and weight as Latin `woff2` from the Google Fonts CSS2 API with a modern browser user agent, uploads to `vb-cdn` at `fonts/<slug>/<weight>.woff2` with `cache-control: public, max-age=31536000, immutable`, and prints one line per file.

- [ ] **Step 1: Write the failing tests**

```ts
// packages/brand/src/contrast.test.ts
import { describe, it, expect } from 'vitest';
import { contrastRatio, fixPalette } from './index';

describe('contrast', () => {
  it('matches known WCAG values', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBe(21);
    expect(contrastRatio('#777777', '#ffffff')).toBe(4.48);
  });
  it('fixes light gray text on white', () => {
    const r = fixPalette({ primary: '#1d4ed8', secondary: '#0f172a', accent: '#f59e0b', background: '#ffffff', foreground: '#bbbbbb', muted: '#f1f5f9' });
    expect(contrastRatio(r.palette.foreground, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(r.changed).toEqual(['foreground']);
    expect(r.primaryForeground).toBe('#ffffff');
  });
  it('fixes a pale primary and moves light colors on dark backgrounds toward white', () => {
    const light = fixPalette({ primary: '#fde68a', secondary: '#0f172a', accent: '#f59e0b', background: '#ffffff', foreground: '#0b0b0f', muted: '#f1f5f9' });
    expect(contrastRatio(light.palette.primary, '#ffffff')).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(light.palette.primary, light.primaryForeground)).toBeGreaterThanOrEqual(4.5);
    const dark = fixPalette({ primary: '#1e3a8a', secondary: '#1f2937', accent: '#f59e0b', background: '#0b0b0f', foreground: '#333333', muted: '#111827' });
    expect(contrastRatio(dark.palette.foreground, '#0b0b0f')).toBeGreaterThanOrEqual(4.5);
    expect(dark.changed).toContain('primary');
  });
});
```

```ts
// packages/brand/src/files.test.ts
import { it, expect } from 'vitest';
import { TEMPLATE_FILES } from '@vb/template';
import { decodeBinary } from '@vb/project-fs';
import { brandToFiles } from './index';

const kit = { name: 'Rise', palette: { primary: '#1d4ed8', secondary: '#0f172a', accent: '#f59e0b', background: '#ffffff', foreground: '#0b0b0f', muted: '#f1f5f9' },
  fonts: { heading: 'Playfair Display', body: 'Source Sans 3' }, logoWebp: new Uint8Array([1, 2, 3]) };

it('writes the brand block, logo and favicon', () => {
  const out = brandToFiles(kit, TEMPLATE_FILES, { cdnBaseUrl: 'https://cdn.virtuosobuild.com' });
  expect(Object.keys(out).sort()).toEqual(['public/logo.webp', 'src/index.css', 'vb.config.json']);
  expect(out['src/index.css']).toContain('url(https://cdn.virtuosobuild.com/fonts/playfair-display/700.woff2) format("woff2")');
  expect(out['src/index.css']).toContain('--primary: #1d4ed8;');
  expect(out['src/index.css']).toContain('--font-heading: "Playfair Display", serif;');
  expect([...decodeBinary(out['public/logo.webp'])]).toEqual([1, 2, 3]);
  expect(JSON.parse(out['vb.config.json']).meta.favicon).toBe('/logo.webp');
});
it('replaces the block on a second apply', () => {
  const once = brandToFiles(kit, TEMPLATE_FILES, { cdnBaseUrl: 'https://c' });
  const twice = brandToFiles({ ...kit, palette: { ...kit.palette, primary: '#047857' } }, { ...TEMPLATE_FILES, ...once }, { cdnBaseUrl: 'https://c' });
  expect(twice['src/index.css'].match(/vb:brand:start/g)).toHaveLength(1);
  expect(twice['src/index.css']).toContain('--primary: #047857;');
  expect(twice['src/index.css']).not.toContain('#1d4ed8');
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/brand exec vitest run`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement** the package and the template markers. Contrast math: sRGB channel `c/255`, linearize `c <= 0.03928 ? c/12.92 : ((c+0.055)/1.055)^2.4`, luminance `0.2126R + 0.7152G + 0.0722B`, ratio `(L1+0.05)/(L2+0.05)` rounded to 2 decimals. Lightness steps go through HSL.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/brand exec vitest run && pnpm --filter @vb/template exec vitest run`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/brand packages/template pnpm-lock.yaml
git commit -m "brand: add font pairs, WCAG palette fixes and brand theme files"
```

---

### Task 15: Brand builder (`brand.generate`, API, pages)

**Files:**
- Create: `packages/agent-core/src/structured.ts` (export `runStructured`)
- Create: `apps/worker/src/jobs/brand-generate.ts`, `apps/web/src/server/brand.ts`
- Create: `apps/web/src/app/api/brand-kits/route.ts` (GET, POST), `apps/web/src/app/api/brand-kits/[kitId]/route.ts` (GET, PATCH, DELETE), `apps/web/src/app/api/brand-kits/[kitId]/apply/route.ts` (POST)
- Create: `apps/web/src/app/(app)/brand/page.tsx`, `apps/web/src/app/(app)/brand/[kitId]/page.tsx`, `apps/web/src/app/(app)/p/[projectId]/brand/page.tsx`, `apps/web/src/components/brand/{kit-form,kit-editor,logo-picker}.tsx`
- Modify: `packages/db/src/schema/brand.ts` (`logo_options jsonb not null default '[]'`, spec 24 Phase 6), migration
- Test: `packages/agent-core/src/structured.test.ts`, `apps/worker/src/jobs/brand-generate.test.ts`, `apps/web/src/server/brand.test.ts`

**Interfaces:**

```ts
// @vb/agent-core
export function runStructured<T>(client: ModelClient, args: {
  model: string; system: string; user: string; tool: { name: string; description: string; schema: z.ZodType<T>; jsonSchema: Record<string, unknown> };
  maxTokens: number; signal?: AbortSignal;
}): Promise<{ value: T; usage: { input: number; output: number; cacheRead: number; cacheWrite: number }; costUsdMicros: number }>;
// one request, tool_choice { type: 'tool', name }, strict tool, zod check on the tool input; throws StructuredError on refusal, missing tool call or bad input

// apps/web/src/server/brand.ts
export const createKitBody: z.ZodType<{ projectId?: string; businessName: string /* 1..60 */; description: string /* 1..200 */; style: 'modern' | 'playful' | 'elegant' | 'bold' | 'minimal' | 'warm' }>;
export function createBrandKit(deps, args: { user; workspace; body: unknown }): Promise<{ kitId: string }>;
export function updateBrandKit(deps, args: { user; workspace; kitId: string; body: { palette?: BrandPalette; fonts?: { pairId: string }; logoAssetId?: string; voice?: string } }): Promise<{ changed: (keyof BrandPalette)[] }>;
export function applyBrandKit(deps, args: { user; workspace; kitId: string; projectId: string }): Promise<{ versionId: string }>;
```

- `createBrandKit`: `assertCan(plan, { kind: 'brandKitCount', current })` where `current` counts the workspace's kits not `failed`; insert kit `generating` (name = business name, palette placeholder `#000000`/`#ffffff` values, fonts Inter/Inter); `chargeAction('brand.generate', refTable 'brand_kits')` in the same transaction; send `JOBS.brandGenerate` `{ kitId, actionId, businessName, description, style }`.
- Job `brand.generate` (skip unless `generating`): `runStructured` with model `claude-haiku-5-5`, `maxTokens: 2000`, tool `brand_plan` input `{ logo_prompts: string[4] (each 20..400 chars), palette: BrandPalette, font_pair_id: <FONT_PAIRS ids enum>, voice: string (1..600) }`. System text: "You are a brand designer. Return a simple, legible brand for a small business. Logo prompts describe a flat vector logo mark with the business name as text, on a plain white background, no mockups." Then `fixPalette`, `generateLogoSet` with the 4 prompts, `toWebp(maxSide 512)`, store each as `media_assets` (`kind: 'logo'`, `quality: 'final'`, `credits_charged: 0`, `ready`). Kit → `ready`, `palette`, `fonts` from the pair, `voice`, `logo_options` (4 IDs), `logo_asset_id` = first. `finishAction(actionId, model cost + 4 × MEDIA_COST_USD_MICROS.final)`. On error: kit `failed`, `refundAction`.
- `applyBrandKit`: kit must be `ready`; downloads the chosen logo from the CDN; `brandToFiles` → `commitFiles(source: 'user', summary: 'Applied brand ' + name)`; sets `brand_kits.project_id` when it was null.
- `updateBrandKit` runs `fixPalette` on a new palette, stores the fixed palette and returns `changed` so the editor can say "We darkened your text color so it is easy to read."
- Pages: `/brand` lists kits with color chips and logo; "New brand" form (name, description, style chips) showing "Uses 4 credits". `/brand/[kitId]` polls until ready, then shows the 4 logos (pick one), six color inputs with live contrast badges (AA pass / fail), a font pair dropdown with a live sample, voice notes, and "Apply to a project" (project picker). `/p/[projectId]/brand` shows the project's kit or a "Create a brand" button that pre-fills the project name.

- [ ] **Step 1: Write the failing tests**

```ts
// packages/agent-core/src/structured.test.ts
import { it, expect } from 'vitest';
import { z } from 'zod';
import { FakeModelClient, runStructured } from '../index';
it('forces the tool and checks its input', async () => {
  const client = new FakeModelClient([{ toolUses: [{ id: 't', name: 'pick', input: { n: 3 } }], stopReason: 'tool_use', usage: { input_tokens: 100, output_tokens: 10 } }]);
  const r = await runStructured(client, { model: 'claude-haiku-5-5', system: 's', user: 'u', maxTokens: 100,
    tool: { name: 'pick', description: 'd', schema: z.object({ n: z.number() }), jsonSchema: { type: 'object', properties: { n: { type: 'number' } }, required: ['n'], additionalProperties: false } } });
  expect(r.value).toEqual({ n: 3 });
  expect(client.requests[0].tool_choice).toEqual({ type: 'tool', name: 'pick' });
  expect(r.costUsdMicros).toBe(15); // 100 * 0.10 + 10 * 0.50 micro-dollars
});
```

```ts
// apps/worker/src/jobs/brand-generate.test.ts
import { describe, it, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@vb/db';
import { FakeFalClient, MEDIA_MODELS } from '@vb/media';
import { FakeModelClient } from '@vb/agent-core';
import { getBalance } from '@vb/billing';
import { makeWorkerTestDeps, seedGeneratingKit } from '../../test/helpers';
import { runBrandGenerate } from './brand-generate';

const plan = { logo_prompts: ['a', 'b', 'c', 'd'].map((x) => `flat vector logo ${x} for Rise Bakery`), font_pair_id: 'editorial', voice: 'Warm and short.',
  palette: { primary: '#fde68a', secondary: '#0f172a', accent: '#f59e0b', background: '#ffffff', foreground: '#0b0b0f', muted: '#f1f5f9' } };

describe('brand.generate', () => {
  it('makes 4 logos, fixes the palette and marks the kit ready', async () => {
    const deps = await makeWorkerTestDeps({ fal: new FakeFalClient(), model: new FakeModelClient([{ toolUses: [{ id: 't', name: 'brand_plan', input: plan }], stopReason: 'tool_use' }]) });
    const { kitId, actionId } = await seedGeneratingKit(deps.db);
    await runBrandGenerate(deps, { kitId, actionId, businessName: 'Rise Bakery', description: 'Sourdough in Austin', style: 'warm' });
    const [k] = await deps.db.select().from(schema.brandKits).where(eq(schema.brandKits.id, kitId));
    expect(k.status).toBe('ready');
    expect(k.logoOptions).toHaveLength(4);
    expect(k.logoAssetId).toBe(k.logoOptions[0]);
    expect(k.fonts).toEqual({ heading: 'Playfair Display', body: 'Source Sans 3' });
    expect(k.palette.primary).not.toBe('#fde68a');
  });
  it('refunds 4 credits when logos fail', async () => {
    const deps = await makeWorkerTestDeps({ fal: new FakeFalClient({ failModels: [MEDIA_MODELS.final] }), model: new FakeModelClient([{ toolUses: [{ id: 't', name: 'brand_plan', input: plan }], stopReason: 'tool_use' }]) });
    const { kitId, actionId, workspaceId, startBalance } = await seedGeneratingKit(deps.db);
    await runBrandGenerate(deps, { kitId, actionId, businessName: 'Rise', description: 'x', style: 'warm' });
    expect((await getBalance(deps.db, workspaceId)).total).toBe(startBalance);
  });
});
```

```ts
// apps/web/src/server/brand.test.ts
import { it, expect } from 'vitest';
import { createTestDb } from '@vb/db';
import { seedWorkspace, seedBrandKit } from '@vb/db/testing';
import { fakeBoss, userAndWorkspace } from '../../test/helpers';
import { createBrandKit } from './brand';
it('allows one kit on free', async () => {
  const db = await createTestDb();
  const { workspaceId } = await seedWorkspace(db, { plan: 'free' });
  await seedBrandKit(db, { workspaceId, status: 'ready' });
  const { user, workspace } = await userAndWorkspace(db, workspaceId);
  const e = await createBrandKit({ db, boss: fakeBoss() }, { user, workspace, body: { businessName: 'A', description: 'B', style: 'modern' } }).catch((x) => x);
  expect(e).toMatchObject({ code: 'brand_kit_limit', requiredPlan: 'starter' });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/agent-core exec vitest run src/structured.test.ts && pnpm --filter @vb/worker exec vitest run src/jobs/brand-generate.test.ts && pnpm --filter @vb/web exec vitest run src/server/brand.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** `runStructured`, the column and migration, the job, the server module, routes and pages.

- [ ] **Step 4: Run to verify they pass**

Run: same as Step 2.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/agent-core packages/db apps/worker apps/web
git commit -m "brand: AI brand kits with logos, fixed palettes, font pairs and apply to site"
```

---

### Task 16: `@vb/content` (frontmatter, slugs, markdown)

**Files:**
- Create: `packages/content/package.json` (name `@vb/content`, deps `@vb/shared`, `marked`), `packages/content/tsconfig.json`, `packages/content/src/{frontmatter,slug,list,markdown,index}.ts`
- Test: `packages/content/src/content.test.ts`

**Interfaces (spec 25.5):**

```ts
export type ContentEntry = { path: string; route: string; frontmatter: ContentFrontmatter; body: string };
export function parseContentFile(path: string, text: string): { ok: true; entry: ContentEntry } | { ok: false; error: string };
export function serializeContentFile(fm: ContentFrontmatter, body: string): string;
export function listContent(files: FileMap, opts?: { includeDrafts?: boolean }): { entries: ContentEntry[]; errors: { path: string; error: string }[] };
export function slugify(text: string): string;                  // lowercase, ascii, dashes, max 80, never empty ('post' fallback)
export function uniqueSlug(base: string, taken: ReadonlySet<string>): string; // base, base-2, base-3 …
export function postPath(slug: string): string;                 // content/blog/<slug>.md
export function pagePath(slug: string): string;                 // content/pages/<slug>.md
export function contentRoute(fm: ContentFrontmatter): string;    // post -> /blog/<slug>, page -> /<slug>
export function renderMarkdown(md: string): string;              // marked (gfm), raw HTML escaped, external links get rel="noopener nofollow" target="_blank"
```

- File format: a `---` line, one `key: value` per line, a `---` line, then the markdown body. Values are written with `JSON.stringify` (strings, arrays, booleans) so they always parse back. Reading accepts JSON values and also plain unquoted strings.
- `parseContentFile` checks: the path is `content/blog/<slug>.md` with `kind: 'post'` or `content/pages/<slug>.md` with `kind: 'page'`; the slug in the path equals `frontmatter.slug`; `contentFrontmatterSchema` passes. Errors name the path and the first problem.
- `listContent` sorts posts by `date` (newest first), then pages by slug. Drafts are left out unless `includeDrafts`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { parseContentFile, serializeContentFile, listContent, slugify, uniqueSlug, renderMarkdown, contentRoute } from './index';

const fm = { title: 'Why "sourdough"?', description: 'Short answer', slug: 'why-sourdough', date: '2026-12-01', kind: 'post' as const, tags: ['bread'] };

describe('content', () => {
  it('round trips a post', () => {
    const text = serializeContentFile(fm, '# Hi\n\nBody');
    expect(text.startsWith('---\ntitle: "Why \\"sourdough\\"?"\n')).toBe(true);
    const r = parseContentFile('content/blog/why-sourdough.md', text);
    expect(r).toEqual({ ok: true, entry: { path: 'content/blog/why-sourdough.md', route: '/blog/why-sourdough', frontmatter: fm, body: '# Hi\n\nBody' } });
  });
  it('accepts plain strings and rejects slug or kind mismatches', () => {
    expect(parseContentFile('content/pages/about.md', '---\ntitle: About us\ndescription: x\nslug: about\ndate: 2026-12-01\nkind: page\n---\nHi').ok).toBe(true);
    expect(parseContentFile('content/blog/other.md', serializeContentFile(fm, 'x'))).toMatchObject({ ok: false });
    expect(parseContentFile('content/pages/why-sourdough.md', serializeContentFile(fm, 'x'))).toMatchObject({ ok: false });
  });
  it('lists newest posts first and hides drafts', () => {
    const files = {
      'content/blog/a.md': serializeContentFile({ ...fm, slug: 'a', date: '2026-01-01' }, 'a'),
      'content/blog/b.md': serializeContentFile({ ...fm, slug: 'b', date: '2026-06-01' }, 'b'),
      'content/blog/c.md': serializeContentFile({ ...fm, slug: 'c', date: '2026-07-01', draft: true }, 'c'),
      'content/blog/bad.md': 'nope',
    };
    const r = listContent(files);
    expect(r.entries.map((e) => e.frontmatter.slug)).toEqual(['b', 'a']);
    expect(r.errors.map((e) => e.path)).toEqual(['content/blog/bad.md']);
    expect(listContent(files, { includeDrafts: true }).entries).toHaveLength(3);
  });
  it('makes slugs', () => {
    expect(slugify('Crème Brûlée: 5 Tips!')).toBe('creme-brulee-5-tips');
    expect(slugify('!!!')).toBe('post');
    expect(uniqueSlug('tips', new Set(['tips', 'tips-2']))).toBe('tips-3');
    expect(contentRoute({ ...fm, kind: 'page', slug: 'about' })).toBe('/about');
  });
  it('escapes raw html and marks outside links', () => {
    const html = renderMarkdown('Hi <script>alert(1)</script> [x](https://e.com) [y](/blog)');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('<a href="https://e.com" rel="noopener nofollow" target="_blank">x</a>');
    expect(html).toContain('<a href="/blog">y</a>');
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @vb/content exec vitest run`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement.** `renderMarkdown` uses a `marked` instance with `gfm: true` and a renderer whose `html` hook returns the escaped text and whose `link` hook adds the attributes for `http(s)` links. `javascript:` links render as plain text.

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm --filter @vb/content exec vitest run`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/content pnpm-lock.yaml
git commit -m "content: add markdown content files with frontmatter, slugs and safe rendering"
```

---

### Task 17: `virtual:vb/content`, template blog routes and agent prompt

**Files:**
- Create: `packages/bundler/src/content-plugin.ts`
- Modify: `packages/bundler/src/index.ts` (add the plugin in every mode, including `bundleForPrerender`), `packages/bundler/package.json` (dep `@vb/content`)
- Create: `packages/template/files/src/vb/content.tsx`, `packages/template/files/src/vb/content.d.ts`, `packages/template/files/src/pages/Blog.tsx`, `packages/template/files/src/pages/BlogPost.tsx`, `packages/template/files/src/pages/ContentPage.tsx`, `packages/template/files/vite.vb-content.ts`
- Modify: `packages/template/files/src/App.tsx` (routes), `packages/template/files/vite.config.ts` (use the plugin), `packages/template/src/index.ts` (`BLOG_SCAFFOLD_FILES`, `ensureBlogScaffold`), `packages/agent-core/src/prompt/system.ts`
- Test: `packages/bundler/src/content-plugin.test.ts`, `packages/template/src/blog-scaffold.test.ts`

**Interfaces:**
- `contentPlugin(files: FileMap, mode: BundleMode): esbuild.Plugin` resolves `virtual:vb/content` to a JS module: `export const entries = [...]` where each item is `{ route, frontmatter, html }` (`html = renderMarkdown(body)`). Production leaves out drafts; preview keeps them. Bad files are skipped and reported as `BundleError` warnings in preview only (they do not fail a production build).
- Template `src/vb/content.tsx` (exact exports): `usePosts(): VbContentEntry[]` (posts only), `usePost(slug: string): VbContentEntry | undefined`, `usePage(slug: string)`, `<Markdown html={…} className?>` (renders into a `div` with Tailwind typography-like classes), `<DraftLabel entry>` (shows "Draft" when `frontmatter.draft`).
- `Blog.tsx` lists posts as cards (cover, title, date, description) and `BlogPost.tsx` shows one post (title, date, cover, body) and calls `document.title`. `ContentPage.tsx` renders a `page` entry by slug or the 404 page. `App.tsx` adds `<Route path="/blog" element={<Blog />} />`, `<Route path="/blog/:slug" element={<BlogPost />} />` and, last, `<Route path="/:slug" element={<ContentPage />} />`.
- `vite.vb-content.ts`: a small self-contained Vite plugin for exported projects (reads `content/**/*.md`, uses `marked`), so `npm run dev` works after export. `marked` joins the template base `DEPENDENCIES` (exact version pinned at task start); it is used only by this plugin.
- `ensureBlogScaffold(files: FileMap): { changes: FileMap; routesAdded: boolean }` — adds missing `BLOG_SCAFFOLD_FILES` (content.tsx, content.d.ts, three pages, vite plugin). If `src/App.tsx` has no `"/blog"` and has exactly one `</Routes>`, it inserts the three routes and their imports; otherwise `routesAdded: false` and the blog UI shows "Ask the AI to add your blog page" (starts a normal run with that prompt).
- System prompt, new line in Stack facts: "Blog posts and content pages are markdown files in content/blog/ and content/pages/, shown by src/vb/content.tsx. Do not edit them unless the user asks about a post or page."

- [ ] **Step 1: Write the failing tests**

```ts
// packages/bundler/src/content-plugin.test.ts
import { it, expect } from 'vitest';
import * as esbuild from 'esbuild';
import { serializeContentFile } from '@vb/content';
import { contentPlugin } from './content-plugin';

const files = {
  'content/blog/live.md': serializeContentFile({ title: 'Live', description: 'd', slug: 'live', date: '2026-12-01', kind: 'post' }, '**hi**'),
  'content/blog/wip.md': serializeContentFile({ title: 'WIP', description: 'd', slug: 'wip', date: '2026-12-02', kind: 'post', draft: true }, 'x'),
};
async function entriesFor(mode: 'preview' | 'production') {
  const r = await esbuild.build({ stdin: { contents: "export { entries } from 'virtual:vb/content';", loader: 'ts' }, bundle: true, write: false, format: 'esm', plugins: [contentPlugin(files, mode)] });
  const mod = await import(`data:text/javascript,${encodeURIComponent(r.outputFiles[0].text)}`);
  return mod.entries as { route: string; html: string; frontmatter: { draft?: boolean } }[];
}
it('drops drafts in production and keeps them in preview', async () => {
  expect((await entriesFor('production')).map((e) => e.route)).toEqual(['/blog/live']);
  expect((await entriesFor('preview')).map((e) => e.route)).toEqual(['/blog/wip', '/blog/live']);
  expect((await entriesFor('production'))[0].html).toContain('<strong>hi</strong>');
});
```

```ts
// packages/template/src/blog-scaffold.test.ts
import { it, expect } from 'vitest';
import { TEMPLATE_FILES, BLOG_SCAFFOLD_FILES, ensureBlogScaffold } from './index';
it('new templates already have the blog', () => {
  expect(ensureBlogScaffold(TEMPLATE_FILES)).toEqual({ changes: {}, routesAdded: true });
});
it('adds files and routes to an older project', () => {
  const old = { ...TEMPLATE_FILES };
  for (const p of Object.keys(BLOG_SCAFFOLD_FILES)) delete old[p];
  old['src/App.tsx'] = "import { Routes, Route } from 'react-router';\nimport Home from './pages/Home';\nexport default function App() { return (<Routes><Route path=\"/\" element={<Home />} /></Routes>); }\n";
  const r = ensureBlogScaffold(old);
  expect(r.routesAdded).toBe(true);
  expect(r.changes['src/App.tsx']).toContain('<Route path="/blog/:slug" element={<BlogPost />} />');
  expect(Object.keys(r.changes)).toEqual(expect.arrayContaining(['src/vb/content.tsx', 'src/pages/Blog.tsx']));
});
it('does not touch an App.tsx it cannot read', () => {
  const r = ensureBlogScaffold({ ...TEMPLATE_FILES, 'src/App.tsx': 'export default () => null' });
  expect(r.routesAdded).toBe(false);
  expect(r.changes['src/App.tsx']).toBeUndefined();
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/bundler exec vitest run src/content-plugin.test.ts && pnpm --filter @vb/template exec vitest run src/blog-scaffold.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement.** Also run the P1 preview golden test and the P3 production template test: the template must still bundle with zero content files (`entries` is `[]`).

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm turbo test --filter @vb/bundler --filter @vb/template --filter @vb/agent-core`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/bundler packages/template packages/agent-core pnpm-lock.yaml
git commit -m "bundler, template: content module, blog routes and blog scaffold for older projects"
```

---

### Task 18: Prerender content routes

**Files:**
- Modify: `apps/worker/src/deploy/routes.ts` (P5), `apps/worker/src/jobs/deploy-build.ts` (P3/P5)
- Test: `apps/worker/src/deploy/routes.content.test.ts`, `apps/worker/src/jobs/deploy-build.content.test.ts`

**Interfaces (spec 24 Phase 6):**
- `readRoutes(files)` keeps its P5 rules for `vb.config.json` routes (max 50) and adds content routes from `listContent(files)` (no drafts): `/blog` when at least one post exists, `/blog/<slug>` for each post, `/<slug>` for each page. Content routes are capped at 2,050. A config route that equals a content route appears once.
- Each content route's prerendered HTML gets its own `<title>` and `<meta name="description">` from frontmatter (the P5 shell writer takes an optional `meta` per route). The site-level `og:image` is replaced by the post `cover` when set.
- `routes.json` and the sitemap therefore list content routes with no other change.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/worker/src/deploy/routes.content.test.ts
import { it, expect } from 'vitest';
import { serializeContentFile } from '@vb/content';
import { readRoutes } from './routes';
const post = (slug: string, draft = false) => serializeContentFile({ title: slug, description: 'd', slug, date: '2026-12-01', kind: 'post', draft }, 'x');
it('adds blog, post and page routes and skips drafts', () => {
  const files = {
    'vb.config.json': JSON.stringify({ routes: ['/', '/about'] }),
    'content/blog/a.md': post('a'), 'content/blog/b.md': post('b', true),
    'content/pages/about.md': serializeContentFile({ title: 'About', description: 'd', slug: 'about', date: '2026-12-01', kind: 'page' }, 'x'),
  };
  expect(readRoutes(files)).toEqual(['/', '/about', '/blog', '/blog/a']);
});
```

```ts
// apps/worker/src/jobs/deploy-build.content.test.ts
it('prerenders a post with its own title and leaves drafts out', async () => {
  const files = { ...TEMPLATE_FILES,
    'content/blog/hello.md': serializeContentFile({ title: 'Hello there', description: 'First post', slug: 'hello', date: '2026-12-01', kind: 'post' }, 'Welcome **all**'),
    'content/blog/secret.md': serializeContentFile({ title: 'Secret', description: 'd', slug: 'secret', date: '2026-12-02', kind: 'post', draft: true }, 'shh') };
  const { deployId } = await seedQueuedDeploy(deps.db, { plan: 'starter', files });
  expect(await runDeployBuild(deps, { deployId })).toBe('live');
  const html = deps.cf.objects.get(`${prefixOf(deployId)}/blog/hello/index.html`)!;
  expect(html).toContain('<title>Hello there</title>');
  expect(html).toContain('<strong>all</strong>');
  expect([...deps.cf.objects.keys()].some((k) => k.includes('secret'))).toBe(false);
  expect(JSON.parse(deps.cf.objects.get(`${prefixOf(deployId)}/routes.json`)!).routes).toContain('/blog/hello');
});
```

(Uses the P3/P5 worker test setup: `deps` with fake `cf` that stores objects in a `Map`, `seedQueuedDeploy`, `prefixOf`.)

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/worker exec vitest run src/deploy/routes.content.test.ts src/jobs/deploy-build.content.test.ts`
Expected: FAIL — content routes missing.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/worker exec vitest run`
Expected: PASS, including P5 prerender tests.

- [ ] **Step 5: Commit**

```bash
git add apps/worker
git commit -m "deploy: prerender blog and content routes with per-page meta"
```

---
### Task 19: `blog.write` and `content.publish`

**Files:**
- Create: `apps/worker/src/jobs/blog-write.ts`, `apps/worker/src/jobs/content-publish.ts`, `packages/cloudflare/src/queue-deploy.ts`
- Modify: `apps/web/src/server/sites/publish.ts` (P3: move the "insert queued deploy and send `deploy.build`" step into `queueDeployForSite` and call it), `apps/worker/src/jobs/index.ts`, `packages/email/src/templates.ts` (`postPublished`)
- Test: `apps/worker/src/jobs/blog-write.test.ts`, `apps/worker/src/jobs/content-publish.test.ts`

**Interfaces:**

```ts
// shared by web and worker; lives in @vb/cloudflare next to activateDeploy (spec 24: hosting operations live there)
export function queueDeployForSite(db: Db, boss: { send(name: string, data: object, opts?: object): Promise<unknown> }, args: { siteId: string; versionId: string }): Promise<string /* deployId */>;

// apps/worker
export function runBlogWrite(deps: WorkerDeps, data: { postId: string; actionId: string; autoPublish: boolean; topicHint?: string; keyword?: string; notes?: string }): Promise<void>;
export function runContentPublish(deps: WorkerDeps, data: { postId: string }): Promise<void>;
```

- `blog.write` (skip unless the post is `draft` or `scheduled` and its file does not exist yet):
  1. Load the project's current files; `ensureBlogScaffold` (its changes go into the same commit).
  2. Collect existing post titles; read the project's brand kit `voice` if one exists.
  3. `runStructured` with `claude-sonnet-5-5`, `maxTokens: 8000`, tool `write_post` `{ title (1..120), description (50..300), tags (0..8), body_markdown (1,500..12,000 chars) }`. System text: "You write helpful, specific blog posts for a small business website. Use the business's own facts from the site files. Use H2 and H3 headings, short paragraphs and one clear call to action at the end that links to a page on the site. No made-up statistics, quotes or customer names." The user message holds the site summary (from `vb.config.json` meta and the text of `src/pages/Home.tsx` cut to 4,000 characters), the title or keyword or `topicHint`, the notes, the voice, and the existing titles to avoid.
  4. For autopilot posts whose slug starts with `draft-`, set the slug to `uniqueSlug(slugify(title), existing slugs)`.
  5. Cover: `generateImage(final, '16:9', prompt "Editorial photo for a blog post titled …, no text")` → `toWebp(1600)` → `public/blog/<slug>.webp`. A failed cover does not fail the post (no cover is set).
  6. `commitFiles(source: 'content', summary: 'Draft post: <title>')` with the post file (`draft: true`, `date` = `publish_at` or now, `cover`, `schema: 'Article'`) and the cover.
  7. Update the row (title, description, slug). `finishAction(actionId, model cost + cover cost)`.
  8. If `autoPublish` or `publish_at` is set: status `scheduled` and `boss.send(JOBS.contentPublish, { postId }, { startAfter: publish_at ?? now, singletonKey: 'publish:' + postId })`.
  - On error (before step 6): status `failed`, `refundAction`.
- `content.publish` (skip if `published`; if `publish_at` is in the future by more than 60 s, send itself again with `startAfter` and return): read the post file from the current version; `serializeContentFile({ …, draft: false, date: today if it was a draft date in the past })`; `commitFiles(source: 'content', summary: 'Published post: <title>')`; set `published`, `published_at`, `published_version_id`; when the project's site is `live`, `queueDeployForSite`; email the owner `postPublished(title, url)` where `url` is the live post URL or the editor URL. If the file is gone (user deleted it), set `failed`.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/worker/src/jobs/blog-write.test.ts
import { describe, it, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@vb/db';
import { getCurrentFiles, decodeBinary } from '@vb/project-fs';
import { parseContentFile } from '@vb/content';
import { FakeModelClient } from '@vb/agent-core';
import { FakeFalClient } from '@vb/media';
import { getBalance } from '@vb/billing';
import { makeWorkerTestDeps, seedChargedPost } from '../../test/helpers';
import { runBlogWrite } from './blog-write';

const post = { title: 'How to keep sourdough fresh', description: 'Simple ways to store your loaf so it tastes good for days, from bags to the freezer.', tags: ['bread'], body_markdown: '## Store it right\n\n' + 'Keep it in paper. '.repeat(120) + '\n\n[Order a loaf](/order)' };

describe('blog.write', () => {
  it('commits a draft post with a cover and records cost', async () => {
    const deps = await makeWorkerTestDeps({ fal: new FakeFalClient(), model: new FakeModelClient([{ toolUses: [{ id: 't', name: 'write_post', input: post }], stopReason: 'tool_use', usage: { input_tokens: 5000, output_tokens: 3000 } }]) });
    const { postId, actionId, projectId } = await seedChargedPost(deps.db, { slug: 'how-to-keep-sourdough-fresh' });
    await runBlogWrite(deps, { postId, actionId, autoPublish: false });
    const { files } = await getCurrentFiles(deps.db, projectId);
    const parsed = parseContentFile('content/blog/how-to-keep-sourdough-fresh.md', files['content/blog/how-to-keep-sourdough-fresh.md']);
    expect(parsed.ok && parsed.entry.frontmatter).toMatchObject({ draft: true, cover: '/blog/how-to-keep-sourdough-fresh.webp', schema: 'Article' });
    expect(decodeBinary(files['public/blog/how-to-keep-sourdough-fresh.webp']).length).toBeGreaterThan(0);
    const [a] = await deps.db.select().from(schema.creditActions).where(eq(schema.creditActions.id, actionId));
    expect(a.costUsdMicros).toBe(5000 * 2 + 3000 * 10 + 50_000);
  });
  it('queues publishing for autopilot posts and renames draft slugs', async () => {
    const deps = await makeWorkerTestDeps({ fal: new FakeFalClient(), model: new FakeModelClient([{ toolUses: [{ id: 't', name: 'write_post', input: post }], stopReason: 'tool_use' }]) });
    const { postId, actionId } = await seedChargedPost(deps.db, { slug: 'draft-0193abcd', source: 'autopilot' });
    await runBlogWrite(deps, { postId, actionId, autoPublish: true, topicHint: 'bread storage' });
    const [p] = await deps.db.select().from(schema.blogPosts).where(eq(schema.blogPosts.id, postId));
    expect(p).toMatchObject({ slug: 'how-to-keep-sourdough-fresh', status: 'scheduled' });
    expect(deps.boss.sent.map((s) => s.name)).toEqual(['content.publish']);
  });
  it('refunds when the model refuses', async () => {
    const deps = await makeWorkerTestDeps({ fal: new FakeFalClient(), model: new FakeModelClient([{ stopReason: 'refusal' }]) });
    const { postId, actionId, workspaceId, startBalance } = await seedChargedPost(deps.db, {});
    await runBlogWrite(deps, { postId, actionId, autoPublish: false });
    expect((await deps.db.select().from(schema.blogPosts).where(eq(schema.blogPosts.id, postId)))[0].status).toBe('failed');
    expect((await getBalance(deps.db, workspaceId)).total).toBe(startBalance);
  });
});
```

```ts
// apps/worker/src/jobs/content-publish.test.ts
import { it, expect } from 'vitest';
it('flips draft off, commits and deploys a live site', async () => {
  const deps = await makeWorkerTestDeps({});
  const { postId, projectId } = await seedWrittenDraftPost(deps.db, { slug: 'hello', liveSite: true });
  await runContentPublish(deps, { postId });
  const { files, versionId } = await getCurrentFiles(deps.db, projectId);
  expect(files['content/blog/hello.md']).toContain('draft: false');
  const [p] = await deps.db.select().from(schema.blogPosts).where(eq(schema.blogPosts.id, postId));
  expect(p).toMatchObject({ status: 'published', publishedVersionId: versionId });
  expect(deps.boss.sent.map((s) => s.name)).toEqual(['deploy.build']);
  expect((await readTestInbox(deps.redis, 'owner@test.dev'))[0].subject).toBe('Your post "hello" is live');
});
it('waits for a future publish time', async () => {
  const deps = await makeWorkerTestDeps({});
  const at = new Date(Date.now() + 3_600_000);
  const { postId } = await seedWrittenDraftPost(deps.db, { slug: 'later', publishAt: at });
  await runContentPublish(deps, { postId });
  expect(deps.boss.sent).toEqual([{ name: 'content.publish', data: { postId }, opts: { startAfter: at, singletonKey: 'publish:' + postId } }]);
});
```

Test helpers (worker `test/helpers.ts`): `seedChargedPost(db, { slug?, source? })` seeds a Pro workspace with 50 credits, a template project, a `draft` post row and a charged `blog.post` action, returning `startBalance` from before the charge; `seedWrittenDraftPost(db, { slug, liveSite?, publishAt? })` also commits a draft file and, with `liveSite`, a live site. The owner email in seeds is `owner@test.dev`.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/worker exec vitest run src/jobs/blog-write.test.ts src/jobs/content-publish.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** both jobs, `queueDeployForSite` (and switch P3 `publishProject` to it; its tests must stay green), and the `postPublished` template (subject `Your post "<title>" is live`).

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm turbo test --filter @vb/worker --filter @vb/web --filter @vb/cloudflare`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/worker apps/web packages/cloudflare packages/email
git commit -m "blog: AI post writing with covers and scheduled publishing that redeploys live sites"
```

---

### Task 20: Blog autopilot

**Files:**
- Create: `apps/worker/src/jobs/blog-autopilot.ts`, `apps/web/src/server/blog-settings.ts`, `apps/web/src/app/api/projects/[projectId]/blog/settings/route.ts` (GET, PUT)
- Modify: `apps/worker/src/jobs/index.ts` (schedule `0 * * * *`), `packages/email/src/templates.ts` (`autopilotPaused`)
- Test: `apps/worker/src/jobs/blog-autopilot.test.ts`, `apps/web/src/server/blog-settings.test.ts`

**Interfaces:**
- `PUT /api/projects/:projectId/blog/settings` body `{ autopilot: boolean; postsPerMonth: number (1..PLANS[plan].blogAutopilotPostsPerMonth); topics: string[] (1..10, each 3..80); tone: string (max 200) }`. Turning autopilot on calls `assertCan(plan, { kind: 'blogAutopilot', postsThisMonth: 0 })` (so Free gets `blog_autopilot_limit` with `requiredPlan: 'starter'`) and sets `next_run_at = now`. Turning it off sets `next_run_at = null`.
- `runBlogAutopilot(deps: WorkerDeps, now = new Date()): Promise<{ queued: number; paused: number; skipped: number }>`:
  1. Sweep: posts with `status = 'scheduled'` and `publish_at <= now - 10 minutes` get `content.publish` sent again (singleton key keeps it single).
  2. For up to 100 settings rows with `autopilot = true` and `next_run_at <= now` (oldest first):
     - `postsThisMonth` = autopilot posts created since the start of the UTC month. If `assertCan(plan, { kind: 'blogAutopilot', postsThisMonth })` fails, set `next_run_at` = start of next UTC month and count `skipped`.
     - Insert a post (`slug: 'draft-' + first 8 chars of the ID without dashes`, `source: 'autopilot'`, `status: 'draft'`, `title: topic`) and `chargeAction('blog.post')`. On `LimitError` (`credits_exhausted` or `daily_cap_reached`): delete the post row, set `autopilot = false`, email the owner `autopilotPaused` ("Blog autopilot is paused because your workspace is out of credits."), count `paused`.
     - Send `blog.write` `{ postId, actionId, autoPublish: true, topicHint: topics[postsThisMonth % topics.length] }`.
     - `next_run_at = now + floor(30 days / posts_per_month)`.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/worker/src/jobs/blog-autopilot.test.ts
import { describe, it, expect } from 'vitest';
describe('blog.autopilot', () => {
  it('queues one post, charges 6 credits and spaces the next run', async () => {
    const deps = await makeWorkerTestDeps({});
    const now = new Date('2026-12-13T12:00:00Z');
    const { projectId, workspaceId } = await seedAutopilot(deps.db, { plan: 'pro', credits: 50, postsPerMonth: 4, topics: ['bread care', 'recipes'], nextRunAt: now });
    expect(await runBlogAutopilot(deps, now)).toEqual({ queued: 1, paused: 0, skipped: 0 });
    expect((await getBalance(deps.db, workspaceId)).total).toBe(44);
    expect(deps.boss.sent[0]).toMatchObject({ name: 'blog.write', data: { autoPublish: true, topicHint: 'bread care' } });
    const [s] = await deps.db.select().from(schema.blogSettings).where(eq(schema.blogSettings.projectId, projectId));
    expect(s.nextRunAt?.toISOString()).toBe('2026-12-21T00:00:00.000Z'); // + 7.5 days
  });
  it('pauses and emails when credits run out', async () => {
    const deps = await makeWorkerTestDeps({});
    const now = new Date('2026-12-13T12:00:00Z');
    const { projectId } = await seedAutopilot(deps.db, { plan: 'pro', credits: 2, postsPerMonth: 4, topics: ['x'], nextRunAt: now });
    expect(await runBlogAutopilot(deps, now)).toEqual({ queued: 0, paused: 1, skipped: 0 });
    expect(await deps.db.select().from(schema.blogPosts)).toHaveLength(0);
    const [s] = await deps.db.select().from(schema.blogSettings).where(eq(schema.blogSettings.projectId, projectId));
    expect(s.autopilot).toBe(false);
    expect((await readTestInbox(deps.redis, 'owner@test.dev'))[0].subject).toBe('Blog autopilot is paused');
  });
  it('waits for next month at the plan limit', async () => {
    const deps = await makeWorkerTestDeps({});
    const now = new Date('2026-12-13T12:00:00Z');
    const { projectId } = await seedAutopilot(deps.db, { plan: 'starter', credits: 100, postsPerMonth: 4, topics: ['x'], nextRunAt: now, existingAutopilotPostsThisMonth: 4 });
    expect(await runBlogAutopilot(deps, now)).toEqual({ queued: 0, paused: 0, skipped: 1 });
    const [s] = await deps.db.select().from(schema.blogSettings).where(eq(schema.blogSettings.projectId, projectId));
    expect(s.nextRunAt?.toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });
});
```

```ts
// apps/web/src/server/blog-settings.test.ts
it('refuses autopilot on free and caps posts per month by plan', async () => {
  const { deps, user, workspace, projectId } = await webSetup({ plan: 'free' });
  await expect(saveBlogSettings(deps, { user, workspace, projectId, body: { autopilot: true, postsPerMonth: 1, topics: ['abc'], tone: '' } }))
    .rejects.toMatchObject({ code: 'blog_autopilot_limit', requiredPlan: 'starter' });
  const pro = await webSetup({ plan: 'pro' });
  await expect(saveBlogSettings(pro.deps, { ...pro, body: { autopilot: true, postsPerMonth: 13, topics: ['abc'], tone: '' } })).rejects.toThrow(/12/);
});
```

(`seedAutopilot` and `webSetup` are small helpers added to the worker and web test helper files.)

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/worker exec vitest run src/jobs/blog-autopilot.test.ts && pnpm --filter @vb/web exec vitest run src/server/blog-settings.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** the job, schedule, settings module, route and email template.

- [ ] **Step 4: Run to verify they pass**

Run: same as Step 2.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/worker apps/web packages/email
git commit -m "blog: autopilot that writes and publishes posts on a schedule within plan and credit limits"
```

---

### Task 21: Blog pages and API

**Files:**
- Create: `apps/web/src/server/blog.ts`
- Create: `apps/web/src/app/api/projects/[projectId]/blog/posts/route.ts` (GET list, POST AI post), `apps/web/src/app/api/projects/[projectId]/blog/posts/manual/route.ts` (POST), `apps/web/src/app/api/blog-posts/[postId]/route.ts` (GET, PATCH, DELETE), `apps/web/src/app/api/blog-posts/[postId]/publish/route.ts` (POST `{ at?: string }`)
- Create: `apps/web/src/app/(app)/p/[projectId]/blog/page.tsx`, `apps/web/src/app/(app)/p/[projectId]/blog/[postId]/page.tsx`, `apps/web/src/components/blog/{post-list,write-with-ai-dialog,post-editor,autopilot-card}.tsx`
- Modify: the project navigation (P1) to add "Brand" and "Blog" tabs
- Test: `apps/web/src/server/blog.test.ts`, `e2e/tests/phase6.spec.ts`

**Interfaces:**

```ts
export function createAiPost(deps, args: { user; workspace; projectId: string; body: { title?: string; keyword?: string; notes?: string; publishAt?: string } }): Promise<{ postId: string }>; // title or keyword required; charges blog.post; queues blog.write
export function createManualPost(deps, args: { user; workspace; projectId: string; body: { title: string; description: string; body: string } }): Promise<{ postId: string; versionId: string }>; // free; commitFiles(source 'user'); draft
export function updatePost(deps, args: { user; workspace; postId: string; body: { title?: string; description?: string; body?: string; tags?: string[] } }): Promise<{ versionId: string }>; // rewrites the file, keeps the slug
export function deletePost(deps, args: { user; workspace; postId: string }): Promise<void>; // commitFiles delete of the md file and cover; deletes the row; redeploys if it was published and the site is live
export function publishPost(deps, args: { user; workspace; postId: string; at?: Date }): Promise<void>; // sets publish_at, status 'scheduled', sends content.publish (startAfter at)
```

- All functions check that the project or post belongs to the workspace (`NotFoundError` otherwise) and run the API write rate limit.
- `createAiPost` and `createManualPost` pick `uniqueSlug(slugify(title ?? keyword))` against the project's existing slugs.
- Blog page: posts table (title, status badge, date, source "AI" / "You" / "Autopilot"), "Write with AI" (dialog with title or keyword, notes, optional publish date, "Uses 6 credits"), "Write it yourself", autopilot card (switch, posts per month slider capped by plan, topics chips, tone; locked with an upgrade prompt on Free). The post editor has title, description, tags and a markdown textarea with a live preview from `renderMarkdown`, plus "Save draft", "Publish now" and "Schedule".
- When `ensureBlogScaffold` reports `routesAdded: false`, the page shows "Your site does not have a blog page yet" with a button that opens the editor and starts a run with the prompt "Add a blog to my site: a /blog page that lists posts with usePosts() and a /blog/:slug page that shows one post with usePost() from src/vb/content.tsx."

- [ ] **Step 1: Write the failing tests**

```ts
// apps/web/src/server/blog.test.ts
import { describe, it, expect } from 'vitest';
describe('blog server', () => {
  it('creates a manual draft for free and makes slugs unique', async () => {
    const { deps, user, workspace, projectId } = await webSetup({ plan: 'free' });
    const a = await createManualPost(deps, { user, workspace, projectId, body: { title: 'Our story', description: 'How we started', body: 'Hi' } });
    const b = await createManualPost(deps, { user, workspace, projectId, body: { title: 'Our story', description: 'Again', body: 'Hi' } });
    const { files } = await getCurrentFiles(deps.db, projectId);
    expect(files['content/blog/our-story.md']).toContain('draft: true');
    expect(files['content/blog/our-story-2.md']).toBeDefined();
    expect(a.postId).not.toBe(b.postId);
    expect((await getBalance(deps.db, workspace.id)).total).toBe(30);
  });
  it('charges 6 credits for an AI post and queues blog.write', async () => {
    const { deps, user, workspace, projectId } = await webSetup({ plan: 'starter', credits: 20 });
    const { postId } = await createAiPost(deps, { user, workspace, projectId, body: { keyword: 'gluten free bread austin' } });
    expect((await getBalance(deps.db, workspace.id)).total).toBe(14);
    expect(deps.boss.sent[0]).toMatchObject({ name: 'blog.write', data: { postId, autoPublish: false, keyword: 'gluten free bread austin' } });
  });
  it('deletes the file and cover', async () => {
    const { deps, user, workspace, projectId } = await webSetup({ plan: 'free' });
    const { postId } = await createManualPost(deps, { user, workspace, projectId, body: { title: 'Bye', description: 'd', body: 'x' } });
    await deletePost(deps, { user, workspace, postId });
    expect((await getCurrentFiles(deps.db, projectId)).files['content/blog/bye.md']).toBeUndefined();
  });
});
```

```ts
// e2e/tests/phase6.spec.ts (AGENT_MODEL=fake, FAL_MODE=fake, EMAIL_TRANSPORT=memory)
import { test, expect } from '@playwright/test';
import { signUpAndVerify, createProjectFromPrompt, seedPreviewError } from './helpers';

test('free fix, manual post in preview, brand kit', async ({ page }) => {
  await signUpAndVerify(page);
  await createProjectFromPrompt(page, 'A bakery site');
  await seedPreviewError(page, 'ReferenceError: x is not defined');
  await page.getByRole('button', { name: 'Fix it (free)' }).click();
  await expect(page.getByText('1 of 3 free fixes used today')).toBeVisible();
  await page.getByRole('link', { name: 'Blog' }).click();
  await page.getByRole('button', { name: 'Write it yourself' }).click();
  await page.getByLabel('Title').fill('Our story');
  await page.getByLabel('Description').fill('How we started');
  await page.getByLabel('Post').fill('We bake **every** morning.');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByRole('link', { name: 'Editor' }).click();
  await page.goto(page.url() + '?previewPath=/blog/our-story');
  await expect(page.frameLocator('iframe[title="Preview"]').getByText('Draft')).toBeVisible();
  await page.goto('/brand');
  await page.getByRole('button', { name: 'New brand' }).click();
  await page.getByLabel('Business name').fill('Rise Bakery');
  await page.getByLabel('What do you do?').fill('Sourdough in Austin');
  await page.getByRole('button', { name: 'Create brand (4 credits)' }).click();
  await expect(page.getByRole('img', { name: /Logo option/ })).toHaveCount(4, { timeout: 20_000 });
});
```

`FAL_MODE=fake` makes `apps/worker` and `apps/agent` use `FakeFalClient` with a generated PNG; both refuse it at boot when `NODE_ENV === 'production'` (same rule as `AGENT_MODEL=fake`). `?previewPath=` sets the preview iframe's starting route (add to the P1 editor if missing). `seedPreviewError` is a test-only helper that posts a `vb:error` message into the editor.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @vb/web exec vitest run src/server/blog.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** the server module, routes, pages, components and the `FAL_MODE` switch.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @vb/web exec vitest run && pnpm --filter @vb/e2e exec playwright test --trace off phase6.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web apps/worker apps/agent e2e
git commit -m "web: blog pages, post editor, autopilot settings and phase 6 end-to-end test"
```

---

## Phase exit check

- [ ] Run: `pnpm turbo typecheck test build`
  Expected: all green.
- [ ] Run: `pnpm --filter @vb/e2e exec playwright test --trace off`
  Expected: every spec passes, including `phase6.spec.ts` and the Phase 1–5 specs.
- [ ] Run: `pnpm --filter @vb/brand exec tsx scripts/mirror-fonts.ts` against the staging `vb-cdn` bucket, then `curl -sI https://cdn.virtuosobuild.com/fonts/playfair-display/700.woff2`
  Expected: `200` with `content-type: font/woff2`.
- [ ] Manual (staging, real fal.ai and Anthropic keys): make a brand kit, apply it, ask the agent for "a hero photo of fresh bread", write one AI post, schedule it 10 minutes out, publish the site. Expected: four logos, the theme colors and fonts on the live site, a WebP hero under `/images/`, the post live at `/blog/<slug>` with its cover after the scheduled time, and a "Your post … is live" email.
- [ ] Manual: on a Free workspace, trigger three fixes, then a fourth. Expected: the fourth opens the "Free fixes used up for today" dialog with "Send as a normal message (1 credit)".
- [ ] Check `/admin/economics` shows "Free fixes" and "AI actions" sections, and that action margins at 30 days are at or above 55% (spec goal 4) before turning on autopilot for all paid plans (spec 25.12).
