# Phase 5 — Editor and Growth Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship click-to-edit visual editing, GitHub export, a public templates gallery with remix, prerendered SEO pages with sitemap/robots, and a per-site analytics panel.

**Architecture:** The preview bundler tags every host JSX element with `data-vb-loc`; an overlay in the preview frame reports clicks to the editor; `@vb/codemod` patches the exact JSX node with Babel + recast and saves a `visual` version with no credits. GitHub export, prerendering and template seeding run in `apps/worker` / scripts; the site router serves prerendered route files, builds sitemap/robots per host, and records a daily-rotating visitor hash that Analytics Engine SQL turns into views and unique visitors.

**Tech Stack:** TypeScript strict, `@babel/parser`, `recast`, `magic-string`, esbuild / esbuild-wasm, React 19 + React Router 7 (`StaticRouter`), `isolated-vm`, `@octokit/app` + `@octokit/rest`, Next.js 16 App Router, Cloudflare Workers (HTMLRewriter, R2, KV, Analytics Engine), Drizzle + PGlite, Vitest, `@cloudflare/vitest-pool-workers`.

**Spec:** `docs/superpowers/specs/2026-12-13-virtuosobuild-design.md` (sections 3.1, 7.8, 8.4, 8.6, 8.9, 8.10, 9.1, 11, 12, 16, 17, 21)

**Assumes done:** Phases 0–4. In particular: `@vb/bundler` preview + production modes (P1/P3), `frame.html` deployed to R2 key `_preview/frame.html` (P3), `deploy.build` job (P3), `@vb/cloudflare` with `analytics.visitsSince` (P3), `PLANS` / `assertCan({ kind: 'githubExport' })` (P2), the editor page at `/p/[projectId]` with a preview iframe and a Web Worker bundler (P1). Where this plan names a Phase 1–4 file, use the path that phase actually created if it differs; the function names are fixed by the spec.

## Global Constraints

- TypeScript `strict: true`; every package exports from `src/index.ts` only; no deep imports across packages.
- IDs come from `newId()` (UUIDv7, `@vb/db`).
- `data-vb-loc` value format is exactly `"<path>:<line>:<col>"` (1-based line, 0-based column as Babel reports it). Added only when `BundleInput.vbLoc === true` and `mode === 'preview'`. Production output never contains `data-vb-loc`.
- The preview frame accepts `postMessage` only from `PUBLIC_WEB_URL` (`https://virtuosobuild.com`); the editor accepts frame messages only from `PUBLIC_PREVIEW_URL` (`https://preview.vbsite.app`).
- Visual edits cost no credits on every plan. Each save creates a version with `source: 'visual'`.
- Code edit saves use `source: 'user'` (already shipped in P2); remix uses `source: 'remix'`.
- GitHub export is Pro and up: `assertCan(plan, { kind: 'githubExport' })` → `LimitError('github_export_locked', 'pro', …)`.
- GitHub App slug comes from `GITHUB_APP_SLUG` (`virtuosobuild`); credentials `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`.
- Job name `JOBS.githubExport = 'github.export'` (`apps/worker/src/jobs/names.ts`).
- Templates: 12 official templates at launch; slugs unique; status `'draft' | 'published'`.
- Prerender reads routes from `vb.config.json` `routes`; each route renders to `<route>/index.html` (`/` → `index.html`). Max 50 routes; a route must match `^\/[a-z0-9\-\/]*$` (no params, no `*`).
- Project file limits from `PATH_RULES`: `maxFileBytes: 200_000`, `maxProjectBytes: 5_000_000`.
- API writes are rate limited at 120 per user per minute (`rateLimit(redis, 'api:' + userId, 120, 60)`).
- Admin routes check `user.role === 'admin'` on the server.
- Tests never call GitHub, Cloudflare or Anthropic for real; use fakes.

## Review Focus

1. **Stale base version:** the user clicks an element, then an agent run finishes and changes the file before they save. Expected: save returns 409 `conflict`, the panel says "The page changed. Select the element again." and nothing is written. Test in Task 7.
2. **Repeated elements:** an element rendered inside `.map()` or a shared component appears many times with the same `data-vb-loc`. Expected: the panel shows "This changes all N copies" before save, and one source edit updates all of them. Test in Task 6 (overlay reports `count`) and Task 8 (panel shows the note).
3. **Dynamic markup:** `className={cn(...)}`, `{title}` text, or mixed children. Expected: the edit is refused with a clear reason (`dynamic_class`, `complex_children`, `dynamic_attr`) and the source is untouched. Tests in Task 3.
4. **Code that breaks on the server:** a page reads `window`, `localStorage` or `document` while rendering. Expected: that route falls back to the plain SPA `index.html`, the deploy still succeeds, and the deploy record lists the route under `prerender.failed`. Test in Task 14.
5. **Export to an empty or already-used repo:** a brand-new empty repo has no `main` ref; a repo with earlier commits keeps its history. Expected: empty repo gets an initial commit then the full tree; non-empty repo gets one new commit on top of `main` whose tree mirrors the project exactly. Tests in Task 10.

---

## File Map

| Path | Responsibility |
|---|---|
| `packages/db/src/schema/growth.ts` | `templates`, `github_links` tables |
| `packages/codemod/src/loc.ts` | parse `data-vb-loc`, find the JSX element at a loc |
| `packages/codemod/src/apply.ts` | `applyVisualEdit` (text, className, attr) |
| `packages/codemod/src/class-groups.ts` | Tailwind class group read/replace |
| `packages/codemod/src/index.ts` | public exports |
| `packages/bundler/src/vb-loc.ts` | `addVbLoc` transform + esbuild plugin |
| `packages/bundler/src/prerender-entry.ts` | `bundleForPrerender` |
| `apps/site-router/preview/overlay.js` | inspect overlay loaded by `frame.html` |
| `apps/web/preview-frame/frame.html` | (modify) load overlay, forward messages |
| `apps/web/src/components/editor/visual/use-preview-selection.ts` | editor-side message bridge |
| `apps/web/src/components/editor/visual/visual-panel.tsx` | side panel UI |
| `apps/web/src/server/visual-edit.ts` | `saveVisualEdit` |
| `apps/web/src/app/api/projects/[projectId]/visual-edit/route.ts` | POST route |
| `apps/web/src/server/github.ts` | install state, user verification, link + export enqueue |
| `apps/web/src/app/api/github/*` , `apps/web/src/app/api/projects/[projectId]/github/*` | GitHub routes |
| `apps/worker/src/github/client.ts` | GitHub App + installation clients |
| `apps/worker/src/github/export.ts` | `exportToGitHub` |
| `apps/worker/src/jobs/github-export.ts` | job handler |
| `apps/web/src/server/templates.ts` | `publishTemplate`, `remixTemplate`, `listTemplates`, `getTemplate` |
| `apps/web/src/app/templates/**`, `apps/web/src/app/admin/templates/**` | gallery + admin pages |
| `packages/template/official/<slug>/**`, `packages/template/official/index.json` | 12 official template projects |
| `apps/web/scripts/seed-templates.ts` | seeds official templates |
| `apps/worker/src/deploy/prerender.ts` | `prerenderRoutes` in `isolated-vm` |
| `apps/worker/src/deploy/routes.ts` | `readRoutes` from `vb.config.json` |
| `apps/site-router/src/seo.ts` | `buildSitemap`, `buildRobots` |
| `apps/site-router/src/visitor.ts` | `visitorHash` |
| `packages/cloudflare/src/analytics.ts` | (modify) add `siteStats` |
| `apps/web/src/app/api/sites/[siteId]/stats/route.ts`, `apps/web/src/components/project/site-stats.tsx` | stats API + panel |

---

### Task 1: Growth schema (`templates`, `github_links`)

**Files:**
- Create: `packages/db/src/schema/growth.ts`
- Modify: `packages/db/src/schema/index.ts` (export the new tables)
- Create: `packages/db/drizzle/<generated>_growth.sql` (via drizzle-kit)
- Test: `packages/db/src/schema/growth.test.ts`

**Interfaces:**
- Consumes: `createTestDb()`, `newId()`, `schema.projects`, `schema.projectVersions`, `schema.workspaces` (P0/P1).
- Produces: `schema.templates`, `schema.githubLinks` with columns exactly as spec 7.8:
  - `templates`: `id text pk`, `versionId text not null → project_versions.id`, `name text not null`, `slug text not null unique`, `description text not null`, `category text not null`, `coverR2Key text not null`, `authorWorkspaceId text not null → workspaces.id`, `status text not null default 'draft'`, `featured boolean not null default false`, `remixCount integer not null default 0`, `createdAt timestamptz not null default now()`. Index on (`status`, `featured`, `remixCount`).
  - `githubLinks`: `projectId text pk → projects.id`, `installationId bigint not null` (mode `number`), `repoFullName text not null`, `lastExportSha text null`, `lastExportAt timestamptz null`, `createdAt`.
  - `export type TemplateStatus = 'draft' | 'published'` and `TEMPLATE_CATEGORIES = ['landing', 'portfolio', 'business', 'blog', 'event', 'store', 'app'] as const`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, newId, schema } from '../index';
import { seedProjectWithVersion } from '@vb/db/testing'; // spec 21.1; creates user, workspace, project, version

describe('growth schema', () => {
  it('stores a template with defaults', async () => {
    const db = await createTestDb();
    const { workspaceId, versionId } = await seedProjectWithVersion(db);
    const id = newId();
    await db.insert(schema.templates).values({ id, versionId, name: 'SaaS Landing', slug: 'saas-landing',
      description: 'd', category: 'landing', coverR2Key: 'templates/x.webp', authorWorkspaceId: workspaceId });
    const [row] = await db.select().from(schema.templates).where(eq(schema.templates.id, id));
    expect(row.status).toBe('draft');
    expect(row.featured).toBe(false);
    expect(row.remixCount).toBe(0);
  });

  it('rejects duplicate template slugs', async () => {
    const db = await createTestDb();
    const { workspaceId, versionId } = await seedProjectWithVersion(db);
    const base = { versionId, name: 'A', slug: 'dup', description: 'd', category: 'landing', coverR2Key: 'k', authorWorkspaceId: workspaceId };
    await db.insert(schema.templates).values({ id: newId(), ...base });
    await expect(db.insert(schema.templates).values({ id: newId(), ...base })).rejects.toThrow();
  });

  it('stores one github link per project', async () => {
    const db = await createTestDb();
    const { projectId } = await seedProjectWithVersion(db);
    await db.insert(schema.githubLinks).values({ projectId, installationId: 123456789012, repoFullName: 'me/site' });
    await expect(db.insert(schema.githubLinks).values({ projectId, installationId: 1, repoFullName: 'me/other' })).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/db exec vitest run src/schema/growth.test.ts`
Expected: FAIL — `schema.templates` is undefined.

- [ ] **Step 3: Implement `packages/db/src/schema/growth.ts`, export from `schema/index.ts`, generate migration**

Run: `pnpm --filter @vb/db generate` (drizzle-kit writes the SQL file; commit it unchanged).

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/db exec vitest run src/schema/growth.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/db/src/schema/growth.ts packages/db/src/schema/index.ts packages/db/src/schema/growth.test.ts packages/db/drizzle
git commit -m "db: add templates and github_links tables"
```

---

### Task 2: `@vb/codemod` — loc parsing and JSX element lookup

**Files:**
- Create: `packages/codemod/package.json` (name `@vb/codemod`, deps `@babel/parser`, `recast`, `@babel/types`), `packages/codemod/tsconfig.json` (extends `@vb/config`), `packages/codemod/src/loc.ts`, `packages/codemod/src/index.ts`
- Test: `packages/codemod/src/loc.test.ts`

**Interfaces:**
- Produces:
  - `export type VbLoc = { path: string; line: number; col: number }`
  - `export function parseLoc(value: string): VbLoc | null` — splits on the **last two** `:` (paths never contain `:` per `validatePath`, but split from the right anyway); `null` if line/col are not non-negative integers or path fails `validatePath(path, 'write')`.
  - `export function formatLoc(loc: VbLoc): string`
  - `export function parseTsx(source: string): recast.types.ASTNode` — `recast.parse(source, { parser: { parse: (s) => babelParse(s, { sourceType: 'module', plugins: ['jsx', 'typescript'], tokens: true }) } })`.
  - `export function findJsxElementAt(ast, line: number, col: number): NodePath<JSXElement> | null`

**Lookup algorithm (decided here):** walk the AST with `recast.visit`; for each `JSXOpeningElement` whose `name.loc.start` equals (`line`, `col`) **or** whose own `loc.start` equals (`line`, `col`), return the parent `JSXElement` path. The bundler (Task 5) records the opening element's `loc.start` (the `<` character), so the first match is the normal case; the second covers older bundles. If nothing matches exactly, return `null` — never guess the nearest node.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { parseLoc, formatLoc, parseTsx, findJsxElementAt } from './index';

const SRC = `export function Hero() {
  return (
    <section className="py-24">
      <h1 className="text-4xl font-bold">Hello</h1>
    </section>
  );
}
`;

describe('parseLoc', () => {
  it('parses path:line:col', () => {
    expect(parseLoc('src/pages/Home.tsx:4:6')).toEqual({ path: 'src/pages/Home.tsx', line: 4, col: 6 });
  });
  it('rejects bad values', () => {
    expect(parseLoc('src/a.tsx:x:1')).toBeNull();
    expect(parseLoc('../etc/passwd:1:1')).toBeNull();
    expect(parseLoc('src/a.tsx:1')).toBeNull();
  });
  it('round-trips', () => {
    expect(formatLoc({ path: 'src/App.tsx', line: 10, col: 4 })).toBe('src/App.tsx:10:4');
  });
});

describe('findJsxElementAt', () => {
  it('finds the h1 by its opening "<" position', () => {
    const el = findJsxElementAt(parseTsx(SRC), 4, 6);
    expect(el?.node.openingElement.name).toMatchObject({ type: 'JSXIdentifier', name: 'h1' });
  });
  it('returns null when nothing starts there', () => {
    expect(findJsxElementAt(parseTsx(SRC), 4, 7)).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/codemod exec vitest run src/loc.test.ts`
Expected: FAIL — cannot resolve `./index`.

- [ ] **Step 3: Implement `loc.ts` and export from `index.ts`**

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/codemod exec vitest run src/loc.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/codemod pnpm-lock.yaml
git commit -m "codemod: parse vb locs and find JSX elements"
```

---

### Task 3: `applyVisualEdit` (text, className, attr)

**Files:**
- Create: `packages/codemod/src/apply.ts`
- Modify: `packages/codemod/src/index.ts`
- Test: `packages/codemod/src/apply.test.ts`

**Interfaces:**
- Consumes: `parseTsx`, `findJsxElementAt` (Task 2).
- Produces:
  - `export type VisualEdit = { kind: 'text'; value: string } | { kind: 'className'; value: string } | { kind: 'attr'; name: 'href' | 'src' | 'alt'; value: string }`
  - `export type VisualEditFailure = 'not_found' | 'complex_children' | 'dynamic_class' | 'dynamic_attr' | 'parse_error' | 'too_large'`
  - `export function applyVisualEdit(source: string, loc: { line: number; col: number }, edit: VisualEdit): { ok: true; source: string } | { ok: false; reason: VisualEditFailure }`
  - `export function readElementState(source: string, loc: { line: number; col: number }): { ok: true; text: string | null; className: string | null; attrs: Partial<Record<'href' | 'src' | 'alt', string>> } | { ok: false; reason: VisualEditFailure }` — what the panel shows; `null` text/className means "not editable" (dynamic).

Rules:
- `text`: allowed only when the element's children are exactly one `JSXText` (whitespace-only siblings ignored) or no children. Replace the text, keeping its leading/trailing whitespace. Escape `{`, `}`, `<`, `>` as `{'{'}` style JSX expressions — simpler rule: if the value contains any of `{}<>`, wrap the whole value as a string-literal expression container `{"..."}`. Otherwise → `complex_children`.
- `className`: the attribute must be absent or a plain `StringLiteral` (or `JSXExpressionContainer` holding a `StringLiteral` / no-expression `TemplateLiteral`). Otherwise → `dynamic_class`. Absent → add `className="…"`.
- `attr`: same literal rule → `dynamic_attr`; absent → add.
- Output via `recast.print` so untouched code keeps its exact formatting.
- Result longer than `PATH_RULES.maxFileBytes` → `too_large`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { applyVisualEdit, readElementState } from './index';

const SRC = `import { cn } from '@/lib/utils';
export function Hero({ title }: { title: string }) {
  return (
    <section className="py-24">
      <h1 className="text-4xl font-bold">Hello   world</h1>
      <p className={cn('text-lg', 'mt-2')}>{title}</p>
      <a href="/start">Start</a>
      <img src={'/hero.png'} />
    </section>
  );
}
`;
// opening "<" positions: section 4:4, h1 5:6, p 6:6, a 7:6, img 8:6

describe('applyVisualEdit', () => {
  it('replaces plain text and leaves the rest of the file byte-identical', () => {
    const r = applyVisualEdit(SRC, { line: 5, col: 6 }, { kind: 'text', value: 'Build faster' });
    expect(r).toEqual({ ok: true, source: SRC.replace('Hello   world', 'Build faster') });
  });
  it('wraps text with braces as a string expression', () => {
    const r = applyVisualEdit(SRC, { line: 5, col: 6 }, { kind: 'text', value: 'a {b}' });
    expect(r.ok && r.source).toContain('<h1 className="text-4xl font-bold">{"a {b}"}</h1>');
  });
  it('refuses text edits on expression children', () => {
    expect(applyVisualEdit(SRC, { line: 6, col: 6 }, { kind: 'text', value: 'x' })).toEqual({ ok: false, reason: 'complex_children' });
  });
  it('replaces a literal className', () => {
    const r = applyVisualEdit(SRC, { line: 5, col: 6 }, { kind: 'className', value: 'text-5xl font-bold' });
    expect(r.ok && r.source).toContain('<h1 className="text-5xl font-bold">');
  });
  it('refuses dynamic className', () => {
    expect(applyVisualEdit(SRC, { line: 6, col: 6 }, { kind: 'className', value: 'x' })).toEqual({ ok: false, reason: 'dynamic_class' });
  });
  it('sets href and src (string-literal expression counts as literal)', () => {
    const a = applyVisualEdit(SRC, { line: 7, col: 6 }, { kind: 'attr', name: 'href', value: '/pricing' });
    expect(a.ok && a.source).toContain('<a href="/pricing">Start</a>');
    const img = applyVisualEdit(SRC, { line: 8, col: 6 }, { kind: 'attr', name: 'alt', value: 'Hero' });
    expect(img.ok && img.source).toMatch(/<img src=\{'\/hero.png'\} alt="Hero" \/>/);
  });
  it('returns not_found for a wrong loc', () => {
    expect(applyVisualEdit(SRC, { line: 99, col: 0 }, { kind: 'text', value: 'x' })).toEqual({ ok: false, reason: 'not_found' });
  });
  it('returns parse_error for broken source', () => {
    expect(applyVisualEdit('export const x = <div', { line: 1, col: 17 }, { kind: 'text', value: 'x' })).toEqual({ ok: false, reason: 'parse_error' });
  });
});

describe('readElementState', () => {
  it('reports editable and non-editable fields', () => {
    expect(readElementState(SRC, { line: 6, col: 6 })).toEqual({ ok: true, text: null, className: null, attrs: {} });
    expect(readElementState(SRC, { line: 7, col: 6 })).toEqual({ ok: true, text: 'Start', className: '', attrs: { href: '/start' } });
  });
});
```

`readElementState` rule: absent `className` → `''` (editable), dynamic `className` → `null` (not editable). Same for `text`: no children → `''`, expression children → `null`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/codemod exec vitest run src/apply.test.ts`
Expected: FAIL — `applyVisualEdit` is not exported.

- [ ] **Step 3: Implement `applyVisualEdit` and `readElementState` in `apply.ts`**

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/codemod exec vitest run src/apply.test.ts`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/codemod/src
git commit -m "codemod: apply visual text, class and attribute edits"
```

---

### Task 4: Tailwind class groups

**Files:**
- Create: `packages/codemod/src/class-groups.ts`
- Modify: `packages/codemod/src/index.ts`
- Test: `packages/codemod/src/class-groups.test.ts`

**Interfaces:**
- Produces:
  - `export type ClassGroup = 'padding' | 'paddingX' | 'paddingY' | 'margin' | 'marginX' | 'marginY' | 'gap' | 'textColor' | 'bgColor' | 'fontSize' | 'fontWeight' | 'textAlign' | 'width' | 'maxWidth' | 'height' | 'rounded'`
  - `export const CLASS_GROUP_OPTIONS: Record<ClassGroup, string[]>` — the values the panel offers (e.g. `fontSize: ['text-xs','text-sm','text-base','text-lg','text-xl','text-2xl',…,'text-9xl']`, `textAlign: ['text-left','text-center','text-right','text-justify']`, `fontWeight: ['font-light','font-normal','font-medium','font-semibold','font-bold','font-extrabold']`, spacing groups use the scale `0,0.5,1,1.5,2,2.5,3,4,5,6,8,10,12,16,20,24,32`, colors use the Tailwind palette names × shades `50…950` plus `white`, `black`, `transparent`, and theme tokens `primary`, `secondary`, `muted`, `accent`, `background`, `foreground` from `src/index.css`).
  - `export function readClassGroup(className: string, group: ClassGroup): string | null`
  - `export function replaceClassGroup(className: string, group: ClassGroup, value: string | null): string`

**Algorithm (decided here):**
1. Split `className` on whitespace; keep order.
2. A token is a *base token* if it has no variant prefix (no `:` outside `[...]`). Only base tokens are read or replaced; `md:p-4`, `hover:bg-x` are kept untouched.
3. Each group has a matcher on the base token (after stripping a leading `!` and `-`):
   - `padding` `/^p-/`, `paddingX` `/^px-/`, `paddingY` `/^py-/`, `margin` `/^m-/`, `marginX` `/^mx-/`, `marginY` `/^my-/`, `gap` `/^gap-(?!x-|y-)/`, `width` `/^w-/`, `maxWidth` `/^max-w-/`, `height` `/^h-/`, `rounded` `/^rounded(-|$)/` (only `rounded`, `rounded-<size>`, not `rounded-t-…`: `/^rounded(-(none|sm|md|lg|xl|2xl|3xl|full))?$/`).
   - `fontSize` `/^text-(xs|sm|base|lg|xl|[2-9]xl)(\/.+)?$/`; `textAlign` `/^text-(left|center|right|justify|start|end)$/`; `textColor` = `/^text-/` and not fontSize and not textAlign and not `text-(wrap|nowrap|balance|pretty|ellipsis|clip)$`.
   - `bgColor` = `/^bg-/` and not `bg-(cover|contain|center|top|bottom|left|right|fixed|local|scroll|repeat|no-repeat|clip-.*|origin-.*|gradient-.*|none)$`.
   - `fontWeight` `/^font-(thin|extralight|light|normal|medium|semibold|bold|extrabold|black)$/`.
4. `replaceClassGroup`: remove every base token that matches the group; if `value` is non-null, insert it at the index of the first removed token (or append if none). Collapse whitespace to single spaces. Setting `padding` does not touch `px-`/`py-` (and vice versa) — the panel shows them as separate controls.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { readClassGroup, replaceClassGroup } from './index';

describe('class groups', () => {
  const c = 'text-4xl font-bold text-gray-900 md:text-6xl text-center px-4 py-2 bg-white bg-cover';
  it('reads groups from base tokens only', () => {
    expect(readClassGroup(c, 'fontSize')).toBe('text-4xl');
    expect(readClassGroup(c, 'textColor')).toBe('text-gray-900');
    expect(readClassGroup(c, 'textAlign')).toBe('text-center');
    expect(readClassGroup(c, 'bgColor')).toBe('bg-white');
    expect(readClassGroup(c, 'padding')).toBeNull();
  });
  it('replaces in place and keeps variants', () => {
    expect(replaceClassGroup(c, 'fontSize', 'text-5xl'))
      .toBe('text-5xl font-bold text-gray-900 md:text-6xl text-center px-4 py-2 bg-white bg-cover');
  });
  it('does not confuse text color with size or align', () => {
    expect(replaceClassGroup(c, 'textColor', 'text-primary'))
      .toBe('text-4xl font-bold text-primary md:text-6xl text-center px-4 py-2 bg-white bg-cover');
  });
  it('removes a group with null and appends when missing', () => {
    expect(replaceClassGroup('px-4 py-2', 'paddingX', null)).toBe('py-2');
    expect(replaceClassGroup('px-4', 'rounded', 'rounded-xl')).toBe('px-4 rounded-xl');
  });
  it('keeps bg-cover when changing bg color', () => {
    expect(replaceClassGroup('bg-white bg-cover', 'bgColor', 'bg-black')).toBe('bg-black bg-cover');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/codemod exec vitest run src/class-groups.test.ts`
Expected: FAIL — `readClassGroup` not exported.

- [ ] **Step 3: Implement `class-groups.ts` per the algorithm above**

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/codemod exec vitest run src/class-groups.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/codemod/src
git commit -m "codemod: tailwind class group read and replace"
```

---

### Task 5: Bundler `vbLoc` transform

**Files:**
- Create: `packages/bundler/src/vb-loc.ts`
- Modify: `packages/bundler/src/create-bundler.ts` (the P1 file that builds esbuild options; register the plugin when `input.vbLoc && input.mode === 'preview'`)
- Modify: `packages/bundler/package.json` (add `@babel/parser`, `magic-string`)
- Test: `packages/bundler/src/vb-loc.test.ts`

**Interfaces:**
- Consumes: `BundleInput.vbLoc` (spec 8.6), `formatLoc` is **not** imported (bundler must not depend on codemod); format the string inline as `${path}:${line}:${col}`.
- Produces:
  - `export function addVbLoc(source: string, path: string): string` — parse with `@babel/parser` (`jsx`, `typescript`); for every `JSXOpeningElement` whose name is a `JSXIdentifier` starting with a lowercase letter (host element) and that has no existing `data-vb-loc` attribute, insert ` data-vb-loc="<path>:<line>:<col>"` right after the element name using `magic-string` (`line`/`col` = the opening element's `loc.start`). Fragments, components (`Button`, `motion.div`) and member expressions are skipped. Parse errors → return `source` unchanged (esbuild will report the real error).
  - `export function vbLocPlugin(): import('esbuild').Plugin` — `onLoad` filter `/\.(tsx|jsx)$/` in the virtual namespace used by the P1 file-map plugin; applies `addVbLoc` before returning contents.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import * as esbuild from 'esbuild';
import { addVbLoc } from './vb-loc';
import { createBundler } from './index';
import { TEMPLATE_FILES } from '@vb/template';

describe('addVbLoc', () => {
  it('tags host elements only', () => {
    const src = `export const A = () => (\n  <div className="x">\n    <Button>Go</Button>\n    <motion.div />\n    <>\n      <span>hi</span>\n    </>\n  </div>\n);\n`;
    const out = addVbLoc(src, 'src/A.tsx');
    expect(out).toContain('<div data-vb-loc="src/A.tsx:2:2" className="x">');
    expect(out).toContain('<span data-vb-loc="src/A.tsx:6:6">hi</span>');
    expect(out).toContain('<Button>Go</Button>');
    expect(out).toContain('<motion.div />');
  });
  it('leaves broken source unchanged', () => {
    expect(addVbLoc('const x = <div', 'src/B.tsx')).toBe('const x = <div');
  });
});

describe('bundler vbLoc option', () => {
  const bundler = createBundler(esbuild, { compileCss: async (f) => f['src/index.css'] ?? '' });
  const defines = { __VB_APP_ID__: '"p1"', __VB_DATA_URL__: '"https://data.virtuosobuild.com"' };
  it('adds data-vb-loc in preview when asked', async () => {
    const out = await bundler.bundle({ files: TEMPLATE_FILES, mode: 'preview', defines, vbLoc: true });
    expect(out.ok).toBe(true);
    expect(out.js).toContain('data-vb-loc');
  });
  it('never adds data-vb-loc in production', async () => {
    const out = await bundler.bundle({ files: TEMPLATE_FILES, mode: 'production', defines, vbLoc: true });
    expect(out.js).not.toContain('data-vb-loc');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/bundler exec vitest run src/vb-loc.test.ts`
Expected: FAIL — cannot find `./vb-loc`.

- [ ] **Step 3: Implement `addVbLoc`, `vbLocPlugin`, and register it in the bundler for preview only**

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/bundler exec vitest run src/vb-loc.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/bundler pnpm-lock.yaml
git commit -m "bundler: tag host JSX elements with data-vb-loc in preview"
```

---

### Task 6: Preview overlay and editor bridge

**Files:**
- Create: `apps/site-router/preview/overlay.js` (plain ES module, no build step)
- Modify: `apps/web/preview-frame/frame.html` (load `overlay.js` after the bundle; forward parent messages of type `vb:inspect` and `vb:flash` to it)
- Modify: the P3 script that uploads `_preview/frame.html` to R2 so it also uploads `_preview/overlay.js`
- Create: `apps/web/src/components/editor/visual/use-preview-selection.ts`
- Modify: the P1 editor worker call so preview bundles pass `vbLoc: true`
- Test: `apps/site-router/preview/overlay.test.ts` (Vitest + `happy-dom` environment), `apps/web/src/components/editor/visual/use-preview-selection.test.ts`

**Interfaces:**
- Messages, parent → frame (frame checks `event.origin === PARENT_ORIGIN`, which `frame.html` reads from its `data-parent-origin` attribute set at upload time from `PUBLIC_WEB_URL`):
  - `{ type: 'vb:inspect'; enabled: boolean }`
  - `{ type: 'vb:flash'; loc: string }` (outline all matching elements for 800 ms after a save)
- Frame → parent (`window.parent.postMessage(msg, PARENT_ORIGIN)`):
  - `{ type: 'vb:select'; loc: string; tag: string; text: string; className: string; count: number; rect: { x: number; y: number; width: number; height: number } }` — exact spec fields plus `count` (number of elements with the same `data-vb-loc`) and `rect`.
  - `{ type: 'vb:hover'; loc: string | null }`
- `overlay.js` exports (for tests) `installOverlay(win: Window, parentOrigin: string): () => void`.
  - When enabled: `mouseover` draws a 2px outline box (absolutely positioned div `#vb-overlay-box`, `pointer-events: none`) around the nearest ancestor with `data-vb-loc`; `click` in capture phase calls `preventDefault()` + `stopPropagation()` (so links and buttons do not fire) and posts `vb:select`. `Escape` posts `{ type: 'vb:inspect-exit' }`. When disabled, all listeners are removed.
- `usePreviewSelection(iframeRef: RefObject<HTMLIFrameElement>, previewOrigin: string): { inspecting: boolean; setInspecting(v: boolean): void; selection: SelectMsg | null; clear(): void; flash(loc: string): void }` — ignores messages whose `origin !== previewOrigin` or whose `source !== iframeRef.current?.contentWindow`.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/site-router/preview/overlay.test.ts
// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
import { installOverlay } from './overlay.js';

describe('overlay', () => {
  it('selects the nearest tagged element and blocks the click', () => {
    document.body.innerHTML = `<ul><li data-vb-loc="src/A.tsx:3:4" class="p-2"><a href="/x"><b>One</b></a></li><li data-vb-loc="src/A.tsx:3:4" class="p-2">Two</li></ul>`;
    const post = vi.spyOn(window.parent, 'postMessage');
    installOverlay(window, 'https://virtuosobuild.com');
    window.dispatchEvent(new MessageEvent('message', { origin: 'https://virtuosobuild.com', data: { type: 'vb:inspect', enabled: true } }));
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    document.querySelector('b')!.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ type: 'vb:select', loc: 'src/A.tsx:3:4', tag: 'li', count: 2, className: 'p-2' }), 'https://virtuosobuild.com');
  });
  it('ignores messages from other origins', () => {
    document.body.innerHTML = `<p data-vb-loc="src/A.tsx:1:0">x</p>`;
    const post = vi.spyOn(window.parent, 'postMessage');
    installOverlay(window, 'https://virtuosobuild.com');
    window.dispatchEvent(new MessageEvent('message', { origin: 'https://evil.example', data: { type: 'vb:inspect', enabled: true } }));
    document.querySelector('p')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(post).not.toHaveBeenCalled();
  });
});
```

```ts
// apps/web/src/components/editor/visual/use-preview-selection.test.ts
// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePreviewSelection } from './use-preview-selection';

describe('usePreviewSelection', () => {
  it('accepts vb:select only from the preview origin and iframe window', () => {
    const iframe = document.createElement('iframe'); document.body.appendChild(iframe);
    const ref = { current: iframe };
    const { result } = renderHook(() => usePreviewSelection(ref, 'https://preview.vbsite.app'));
    const data = { type: 'vb:select', loc: 'src/A.tsx:1:0', tag: 'p', text: 'x', className: '', count: 1, rect: { x: 0, y: 0, width: 1, height: 1 } };
    act(() => { window.dispatchEvent(new MessageEvent('message', { origin: 'https://evil.example', source: iframe.contentWindow, data })); });
    expect(result.current.selection).toBeNull();
    act(() => { window.dispatchEvent(new MessageEvent('message', { origin: 'https://preview.vbsite.app', source: iframe.contentWindow, data })); });
    expect(result.current.selection?.loc).toBe('src/A.tsx:1:0');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/site-router exec vitest run preview/overlay.test.ts && pnpm --filter @vb/web exec vitest run src/components/editor/visual/use-preview-selection.test.ts`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement `overlay.js`, wire it into `frame.html`, implement `usePreviewSelection`, pass `vbLoc: true` from the editor worker**

- [ ] **Step 4: Run tests to verify they pass**

Run: same commands as Step 2.
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/site-router/preview apps/web/src/components/editor/visual
git commit -m "preview: inspect overlay and editor selection bridge"
```

---

### Task 7: Save a visual edit (server)

**Files:**
- Create: `apps/web/src/server/visual-edit.ts`
- Create: `apps/web/src/app/api/projects/[projectId]/visual-edit/route.ts`
- Test: `apps/web/src/server/visual-edit.test.ts`

**Interfaces:**
- Consumes: `parseLoc`, `applyVisualEdit` (`@vb/codemod`); `getCurrentFiles`, `putBlobs`, `createVersion`, `validatePath` (`@vb/project-fs`); `requireUser`, `requireWorkspace`, `jsonError`, `NotFoundError`, `ForbiddenError`, `getDeps` (P0); `rateLimit` (`@vb/db`).
- Produces:
  - `export const visualEditBody = z.object({ baseVersionId: z.string(), loc: z.string(), edit: z.discriminatedUnion('kind', [...]) })`
  - `export class ConflictError extends Error {}` — `jsonError` maps it to 409 `conflict` (add the mapping to `apps/web/src/server/http.ts`).
  - `export class VisualEditRejected extends Error { constructor(public reason: VisualEditFailure) }` — mapped to 400 `bad_request` with the reason in `message`.
  - `export function saveVisualEdit(db: Db, args: { projectId: string; userId: string; baseVersionId: string; loc: string; edit: VisualEdit }): Promise<{ versionId: string }>` — loads current files; throws `ConflictError` if `baseVersionId !== currentVersionId`; `parseLoc` null → `VisualEditRejected('not_found')`; applies the edit to `files[loc.path]`; writes a new version with `source: 'visual'`, `summary: 'Visual edit: <kind> on <tag?>'` (use `Visual edit in <path>`), `parentVersionId` = base; updates `projects.current_version_id` and `updated_at` in the same transaction; creates **no** `credit_ledger` row and **no** `agent_runs` row.
  - Route `POST /api/projects/:projectId/visual-edit`: `requireUser` → membership check (project's `workspace_id` must be the user's workspace; else 404) → `rateLimit(redis, 'api:' + user.id, 120, 60)` → `saveVisualEdit` → `{ versionId }`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, schema } from '@vb/db';
import { seedProjectWithFiles } from '@vb/db/testing'; // spec 21.1: seeds project with given files, returns { projectId, userId, workspaceId, versionId }
import { saveVisualEdit, ConflictError, VisualEditRejected } from './visual-edit';

const HOME = `export default function Home() {\n  return <h1 className="text-4xl">Hello</h1>;\n}\n`;

describe('saveVisualEdit', () => {
  it('creates a visual version and charges nothing', async () => {
    const db = await createTestDb();
    const s = await seedProjectWithFiles(db, { 'src/pages/Home.tsx': HOME });
    const { versionId } = await saveVisualEdit(db, { projectId: s.projectId, userId: s.userId, baseVersionId: s.versionId,
      loc: 'src/pages/Home.tsx:2:9', edit: { kind: 'text', value: 'Hi there' } });
    const [v] = await db.select().from(schema.projectVersions).where(eq(schema.projectVersions.id, versionId));
    expect(v.source).toBe('visual');
    expect(v.parentVersionId).toBe(s.versionId);
    const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, s.projectId));
    expect(p.currentVersionId).toBe(versionId);
    expect(await db.select().from(schema.creditLedger)).toHaveLength(0);
  });

  it('rejects a stale base version with ConflictError', async () => {
    const db = await createTestDb();
    const s = await seedProjectWithFiles(db, { 'src/pages/Home.tsx': HOME });
    await saveVisualEdit(db, { projectId: s.projectId, userId: s.userId, baseVersionId: s.versionId, loc: 'src/pages/Home.tsx:2:9', edit: { kind: 'text', value: 'A' } });
    await expect(saveVisualEdit(db, { projectId: s.projectId, userId: s.userId, baseVersionId: s.versionId, loc: 'src/pages/Home.tsx:2:9', edit: { kind: 'text', value: 'B' } }))
      .rejects.toBeInstanceOf(ConflictError);
  });

  it('rejects dynamic class edits without writing a version', async () => {
    const db = await createTestDb();
    const s = await seedProjectWithFiles(db, { 'src/A.tsx': `export const A = () => <p className={x}>a</p>;\n` });
    await expect(saveVisualEdit(db, { projectId: s.projectId, userId: s.userId, baseVersionId: s.versionId, loc: 'src/A.tsx:1:23', edit: { kind: 'className', value: 'p-2' } }))
      .rejects.toMatchObject({ reason: 'dynamic_class' });
    expect(await db.select().from(schema.projectVersions)).toHaveLength(1);
  });

  it('rejects locs pointing at read-only or missing files', async () => {
    const db = await createTestDb();
    const s = await seedProjectWithFiles(db, { 'src/A.tsx': 'export const A = () => <p>a</p>;\n' });
    await expect(saveVisualEdit(db, { projectId: s.projectId, userId: s.userId, baseVersionId: s.versionId, loc: 'vite.config.ts:1:0', edit: { kind: 'text', value: 'x' } }))
      .rejects.toBeInstanceOf(VisualEditRejected);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/web exec vitest run src/server/visual-edit.test.ts`
Expected: FAIL — cannot find `./visual-edit`.

- [ ] **Step 3: Implement `saveVisualEdit`, the error mappings in `http.ts`, and the route**

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/web exec vitest run src/server/visual-edit.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/server/visual-edit.ts apps/web/src/server/visual-edit.test.ts apps/web/src/server/http.ts apps/web/src/app/api/projects/[projectId]/visual-edit
git commit -m "web: save visual edits as free visual versions"
```

---

### Task 8: Visual edit side panel

**Files:**
- Create: `apps/web/src/components/editor/visual/visual-panel.tsx`
- Create: `apps/web/src/app/api/projects/[projectId]/element-state/route.ts` (GET `?loc=` → `readElementState` on the current version's file; returns `{ versionId, state }`)
- Modify: the P1 editor layout (`apps/web/src/app/p/[projectId]/editor-shell.tsx` or its P1 equivalent) to add an "Edit" toggle next to the preview that calls `setInspecting`, and to render `<VisualPanel>` when `selection` is set
- Test: `apps/web/src/components/editor/visual/visual-panel.test.tsx`

**Interfaces:**
- Consumes: `usePreviewSelection` (Task 6), `CLASS_GROUP_OPTIONS`, `readClassGroup`, `replaceClassGroup` (Task 4), the two routes (Task 7 and this task).
- Produces: `export function VisualPanel(props: { projectId: string; selection: SelectMsg; onSaved(versionId: string): void; onClose(): void }): JSX.Element`
  - Loads `GET /api/projects/:projectId/element-state?loc=` on open; stores the returned `versionId` as `baseVersionId`.
  - Sections: **Text** (textarea; disabled with "This text comes from code" when `state.text === null`), **Style** (selects for `fontSize`, `fontWeight`, `textAlign`, `textColor`, `bgColor`, `padding`, `paddingX`, `paddingY`, `margin`, `gap`, `rounded`, `width`, `maxWidth`; disabled with "Styles come from code" when `state.className === null`), **Link/Image** (`href` for `a`, `src` + `alt` for `img`).
  - Shows "This changes all N copies" when `selection.count > 1`.
  - Save sends one request per changed field kind in this order: `text`, `className`, `attr` — each using the `versionId` returned by the previous save as the next `baseVersionId`. On 409, shows "The page changed. Select the element again." and closes. Shows no credit cost anywhere.
  - After save calls `onSaved(versionId)` (editor reloads files and rebuilds preview) and `flash(loc)`.

- [ ] **Step 1: Write the failing test**

```tsx
// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { VisualPanel } from './visual-panel';

const sel = { type: 'vb:select', loc: 'src/A.tsx:2:9', tag: 'h1', text: 'Hello', className: 'text-4xl', count: 3, rect: { x: 0, y: 0, width: 1, height: 1 } } as const;

function mockFetch(responses: Record<string, () => Response>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const key = `${init?.method ?? 'GET'} ${String(url).split('?')[0]}`;
    return responses[key]();
  });
}

describe('VisualPanel', () => {
  it('warns about repeated copies and saves text then class with chained base versions', async () => {
    const calls: unknown[] = [];
    let n = 0;
    mockFetch({
      'GET /api/projects/p1/element-state': () => Response.json({ versionId: 'v1', state: { ok: true, text: 'Hello', className: 'text-4xl', attrs: {} } }),
      'POST /api/projects/p1/visual-edit': () => { n++; return Response.json({ versionId: `v${n + 1}` }); },
    });
    const fetchSpy = vi.mocked(globalThis.fetch);
    const onSaved = vi.fn();
    render(<VisualPanel projectId="p1" selection={sel} onSaved={onSaved} onClose={() => {}} />);
    expect(await screen.findByText('This changes all 3 copies')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Text'), { target: { value: 'Hi' } });
    fireEvent.change(screen.getByLabelText('Font size'), { target: { value: 'text-5xl' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('v3'));
    const posts = fetchSpy.mock.calls.filter(([, i]) => i?.method === 'POST').map(([, i]) => JSON.parse(String(i!.body)));
    expect(posts[0]).toMatchObject({ baseVersionId: 'v1', edit: { kind: 'text', value: 'Hi' } });
    expect(posts[1]).toMatchObject({ baseVersionId: 'v2', edit: { kind: 'className', value: 'text-5xl' } });
    expect(screen.queryByText(/credit/i)).toBeNull();
  });

  it('shows the conflict message on 409', async () => {
    mockFetch({
      'GET /api/projects/p1/element-state': () => Response.json({ versionId: 'v1', state: { ok: true, text: 'Hello', className: '', attrs: {} } }),
      'POST /api/projects/p1/visual-edit': () => Response.json({ error: { code: 'conflict', message: 'stale' } }, { status: 409 }),
    });
    render(<VisualPanel projectId="p1" selection={{ ...sel, count: 1 }} onSaved={() => {}} onClose={() => {}} />);
    fireEvent.change(await screen.findByLabelText('Text'), { target: { value: 'Hi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('The page changed. Select the element again.')).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/web exec vitest run src/components/editor/visual/visual-panel.test.tsx`
Expected: FAIL — cannot find `./visual-panel`.

- [ ] **Step 3: Implement the element-state route, `VisualPanel`, and the editor toggle**

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/web exec vitest run src/components/editor/visual/visual-panel.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Manual check**

Run: `pnpm --filter @vb/web dev`, open a project, click **Edit**, click a heading, change text and font size, Save.
Expected: preview updates, version list shows "Visual edit in src/…", credit balance unchanged.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/editor apps/web/src/app/api/projects/[projectId]/element-state apps/web/src/app/p
git commit -m "web: visual edit side panel"
```

---

### Task 9: GitHub App install and repo link

**Files:**
- Create: `apps/web/src/server/github.ts`
- Create: `apps/web/src/app/api/github/install/route.ts`, `apps/web/src/app/api/github/callback/route.ts`, `apps/web/src/app/api/projects/[projectId]/github/route.ts`
- Create: `apps/web/src/components/project/github-dialog.tsx`
- Test: `apps/web/src/server/github.test.ts`

**Interfaces:**
- Consumes: `assertCan` (`@vb/billing`), `requireUser`, `requireWorkspace`, `getDeps`, `ForbiddenError`; env `GITHUB_APP_SLUG`, `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`, plus **new** `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET` (user authorization during install — see report gaps).
- Produces:
  - `export interface GitHubUserApi { listUserInstallationIds(userToken: string): Promise<number[]>; exchangeCode(code: string): Promise<string /* user token */> }`
  - `export interface GitHubInstallationApi { listRepos(installationId: number): Promise<{ fullName: string; empty: boolean }[]> }`
  - `export function signInstallState(args: { workspaceId: string; projectId: string }, secret: string): string` / `verifyInstallState(state: string, secret: string): { workspaceId: string; projectId: string }` — HMAC-SHA256 over JSON + 10-minute expiry, using `INTERNAL_JWT_SECRET`.
  - `export function completeInstall(deps: { redis: Redis; userApi: GitHubUserApi }, args: { workspaceId: string; installationId: number; code: string }): Promise<void>` — exchanges `code`, checks `installationId` is in the user's installations (else `ForbiddenError`), then `SADD gh-installs:{workspaceId} installationId` (expires 30 days).
  - `export function linkRepo(db: Db, deps: { redis: Redis; installApi: GitHubInstallationApi }, args: { workspaceId: string; plan: PlanId; projectId: string; installationId: number; repoFullName: string }): Promise<void>` — `assertCan(plan, { kind: 'githubExport' })`; installation must be in `gh-installs:{workspaceId}`; repo must be in `listRepos(installationId)`; upserts `github_links`.
  - Routes:
    - `GET /api/github/install?projectId=` → 302 to `https://github.com/apps/${GITHUB_APP_SLUG}/installations/new?state=<signed>`.
    - `GET /api/github/callback?installation_id&code&state` → `completeInstall` → 302 to `/p/<projectId>?github=pick`.
    - `GET /api/projects/:projectId/github` → `{ link: { repoFullName, lastExportAt } | null, installations: { installationId, repos: string[] }[] }`.
    - `PUT /api/projects/:projectId/github` `{ installationId, repoFullName }` → `linkRepo`.
  - Dialog: Free/Starter users see the upgrade dialog for `github_export_locked`; Pro+ see "Connect GitHub" → install → repo picker. Repo picker text: "Pick an empty repo or one you want to overwrite. Need a new one? Create it on GitHub, then refresh." with a link to `https://github.com/new`.
- GitHub App settings (document in `docs/runbooks/github-app.md`, created in this task): permissions **Contents: read & write**, **Metadata: read**; "Request user authorization (OAuth) during installation" on; Setup URL `https://virtuosobuild.com/api/github/callback`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { createTestDb, createRedis, schema } from '@vb/db';
import { seedProjectWithVersion } from '@vb/db/testing';
import { signInstallState, verifyInstallState, completeInstall, linkRepo } from './github';

const userApi = { exchangeCode: async () => 'utok', listUserInstallationIds: async () => [42] };
const installApi = { listRepos: async () => [{ fullName: 'me/site', empty: true }] };

describe('github install', () => {
  it('signs and verifies state, rejecting tampering and expiry', () => {
    const s = signInstallState({ workspaceId: 'w1', projectId: 'p1' }, 'secret');
    expect(verifyInstallState(s, 'secret')).toEqual({ workspaceId: 'w1', projectId: 'p1' });
    expect(() => verifyInstallState(s + 'x', 'secret')).toThrow();
  });

  it('refuses an installation the user does not own', async () => {
    const redis = createRedis('memory://');
    await expect(completeInstall({ redis, userApi }, { workspaceId: 'w1', installationId: 99, code: 'c' })).rejects.toThrow();
  });

  it('links a repo for Pro, refuses for Starter', async () => {
    const db = await createTestDb();
    const redis = createRedis('memory://');
    const { projectId, workspaceId } = await seedProjectWithVersion(db);
    await completeInstall({ redis, userApi }, { workspaceId, installationId: 42, code: 'c' });
    await expect(linkRepo(db, { redis, installApi }, { workspaceId, plan: 'starter', projectId, installationId: 42, repoFullName: 'me/site' }))
      .rejects.toMatchObject({ code: 'github_export_locked', requiredPlan: 'pro' });
    await linkRepo(db, { redis, installApi }, { workspaceId, plan: 'pro', projectId, installationId: 42, repoFullName: 'me/site' });
    const rows = await db.select().from(schema.githubLinks);
    expect(rows[0]).toMatchObject({ projectId, installationId: 42, repoFullName: 'me/site' });
  });

  it('refuses a repo outside the installation', async () => {
    const db = await createTestDb();
    const redis = createRedis('memory://');
    const { projectId, workspaceId } = await seedProjectWithVersion(db);
    await completeInstall({ redis, userApi }, { workspaceId, installationId: 42, code: 'c' });
    await expect(linkRepo(db, { redis, installApi }, { workspaceId, plan: 'pro', projectId, installationId: 42, repoFullName: 'other/repo' })).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/web exec vitest run src/server/github.test.ts`
Expected: FAIL — cannot find `./github`.

- [ ] **Step 3: Implement `github.ts` (real `GitHubUserApi`/`GitHubInstallationApi` via `@octokit/app`), the routes, the dialog, and the runbook**

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/web exec vitest run src/server/github.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/server/github.ts apps/web/src/server/github.test.ts apps/web/src/app/api/github apps/web/src/app/api/projects/[projectId]/github apps/web/src/components/project/github-dialog.tsx docs/runbooks/github-app.md
git commit -m "web: github app install and repo linking (pro and up)"
```

---

### Task 10: GitHub export job

**Files:**
- Create: `apps/worker/src/github/client.ts`, `apps/worker/src/github/export.ts`, `apps/worker/src/jobs/github-export.ts`
- Modify: `apps/worker/src/jobs/index.ts` (register `JOBS.githubExport`), `apps/worker/src/deps.ts` (add `github: GitHubFactory` to `WorkerDeps`)
- Create: `apps/web/src/app/api/projects/[projectId]/github/export/route.ts`
- Modify: `apps/web/src/components/project/github-dialog.tsx` (Export button, last export time, poll)
- Test: `apps/worker/src/github/export.test.ts`, `apps/worker/src/jobs/github-export.test.ts`

**Interfaces:**
- Produces:
  - `export interface GitHubRepoApi { getRef(owner: string, repo: string, ref: string): Promise<{ sha: string } | null>; putFileContents(owner: string, repo: string, path: string, content: string, message: string): Promise<{ commitSha: string }>; createBlob(owner: string, repo: string, contentBase64: string): Promise<string>; createTree(owner: string, repo: string, entries: { path: string; sha: string; mode: '100644'; type: 'blob' }[]): Promise<string>; createCommit(owner: string, repo: string, message: string, tree: string, parents: string[]): Promise<string>; updateRef(owner: string, repo: string, ref: string, sha: string): Promise<void> }`
  - `export type GitHubFactory = { forInstallation(installationId: number): Promise<GitHubRepoApi> }` (`client.ts`, built on `@octokit/app` installation Octokit)
  - `export function exportToGitHub(gh: GitHubRepoApi, args: { repoFullName: string; files: FileMap; message: string }): Promise<{ commitSha: string }>`
    1. `getRef(owner, repo, 'heads/main')`. If `null` (empty repo, GitHub answers 409/404) → `putFileContents(…, 'README.md', '# <repo>\n', 'Initialize repository')` and use its `commitSha` as parent.
    2. Create one blob per file (concurrency 8, base64 content). Text files are base64-encoded from UTF-8. Binary `public/` files (Phase 1.5) already hold base64 after the `base64:` prefix: strip the prefix and send the rest as is, so GitHub gets the real image bytes (`encoding: 'base64'`).
    3. `createTree` with **no** `base_tree` — the tree mirrors the project exactly.
    4. `createCommit(message, tree, [parentSha])`, then `updateRef('heads/main', sha)` (non-force).
  - Job `github.export` data `{ projectId: string; requestedBy: string }`: loads `github_links` (missing → fail job), checks the workspace plan with `assertCan(plan, { kind: 'githubExport' })` again, loads current files, calls `exportToGitHub` with message `"VirtuosoBuild export <versionId>"`, sets `last_export_sha`, `last_export_at`. Uses `singletonKey: projectId` so two exports never overlap.
  - Route `POST /api/projects/:projectId/github/export` → plan check → `boss.send(JOBS.githubExport, { projectId, requestedBy }, { singletonKey: projectId })` → `{ queued: true }`.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/worker/src/github/export.test.ts
import { describe, it, expect } from 'vitest';
import { exportToGitHub, type GitHubRepoApi } from './export';

function fakeRepo(initialHead: string | null) {
  const log: string[] = [];
  let head = initialHead;
  const api: GitHubRepoApi = {
    getRef: async () => (head ? { sha: head } : null),
    putFileContents: async (_o, _r, path) => { log.push(`put ${path}`); head = 'init'; return { commitSha: 'init' }; },
    createBlob: async (_o, _r, b64) => { log.push('blob'); return `b-${b64.length}`; },
    createTree: async (_o, _r, entries) => { log.push(`tree ${entries.map((e) => e.path).sort().join(',')}`); return 'tree1'; },
    createCommit: async (_o, _r, _m, tree, parents) => { log.push(`commit ${tree} <- ${parents.join(',')}`); return 'c1'; },
    updateRef: async (_o, _r, ref, sha) => { log.push(`ref ${ref}=${sha}`); head = sha; },
  };
  return { api, log };
}

const files = { 'index.html': '<div id="root"></div>', 'src/App.tsx': 'export default () => null;' };

describe('exportToGitHub', () => {
  it('initializes an empty repo first', async () => {
    const { api, log } = fakeRepo(null);
    const r = await exportToGitHub(api, { repoFullName: 'me/site', files, message: 'm' });
    expect(r.commitSha).toBe('c1');
    expect(log[0]).toBe('put README.md');
    expect(log).toContain('tree index.html,src/App.tsx');
    expect(log).toContain('commit tree1 <- init');
    expect(log.at(-1)).toBe('ref heads/main=c1');
  });
  it('sends binary files as their own base64 bytes', async () => {
    const sent: string[] = [];
    const { api } = fakeRepo('old');
    api.createBlob = async (_o, _r, b64) => { sent.push(b64); return 'b'; };
    await exportToGitHub(api, { repoFullName: 'me/site', files: { 'public/logo.png': 'base64:iVBORw0K' }, message: 'm' });
    expect(sent).toEqual(['iVBORw0K']);
  });
  it('commits on top of existing history', async () => {
    const { api, log } = fakeRepo('old');
    await exportToGitHub(api, { repoFullName: 'me/site', files, message: 'm' });
    expect(log).not.toContain('put README.md');
    expect(log).toContain('commit tree1 <- old');
  });
});
```

```ts
// apps/worker/src/jobs/github-export.test.ts
import { describe, it, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, schema } from '@vb/db';
import { seedProjectWithVersion } from '@vb/db/testing';
import { handleGithubExport } from './github-export';

describe('github.export job', () => {
  it('records the export sha', async () => {
    const db = await createTestDb();
    const { projectId, workspaceId, userId } = await seedProjectWithVersion(db);
    await db.update(schema.workspaces).set({ plan: 'pro' }).where(eq(schema.workspaces.id, workspaceId));
    await db.insert(schema.githubLinks).values({ projectId, installationId: 42, repoFullName: 'me/site' });
    const github = { forInstallation: async () => ({
      getRef: async () => ({ sha: 'old' }), putFileContents: async () => ({ commitSha: '' }),
      createBlob: async () => 'b', createTree: async () => 't', createCommit: async () => 'c9', updateRef: async () => {},
    }) };
    await handleGithubExport({ db, github } as never, { projectId, requestedBy: userId });
    const [link] = await db.select().from(schema.githubLinks);
    expect(link.lastExportSha).toBe('c9');
    expect(link.lastExportAt).toBeInstanceOf(Date);
  });
  it('refuses when the workspace dropped below Pro', async () => {
    const db = await createTestDb();
    const { projectId, userId } = await seedProjectWithVersion(db); // plan 'free'
    await db.insert(schema.githubLinks).values({ projectId, installationId: 42, repoFullName: 'me/site' });
    await expect(handleGithubExport({ db, github: { forInstallation: async () => { throw new Error('not called'); } } } as never, { projectId, requestedBy: userId }))
      .rejects.toMatchObject({ code: 'github_export_locked' });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/worker exec vitest run src/github/export.test.ts src/jobs/github-export.test.ts`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement `client.ts`, `exportToGitHub`, `handleGithubExport`, register the job, add the export route and button**

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/worker exec vitest run src/github/export.test.ts src/jobs/github-export.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/worker/src/github apps/worker/src/jobs apps/worker/src/deps.ts apps/web/src/app/api/projects/[projectId]/github/export apps/web/src/components/project/github-dialog.tsx
git commit -m "worker: export projects to github in one commit"
```

---

### Task 11: Templates server logic (publish, list, remix)

**Files:**
- Create: `apps/web/src/server/templates.ts`
- Create: `apps/web/src/app/api/admin/templates/route.ts` (POST create, GET list all), `apps/web/src/app/api/admin/templates/[id]/route.ts` (PATCH status/featured/fields), `apps/web/src/app/api/templates/[slug]/remix/route.ts`
- Test: `apps/web/src/server/templates.test.ts`

**Interfaces:**
- Consumes: `createVersion`, `readFiles` (`@vb/project-fs`), `assertCan(plan, { kind: 'projectCount', current })` (`@vb/billing`), `createCf` (`@vb/cloudflare`) instantiated with `r2Bucket: 'vb-cdn'` for covers.
- Produces:
  - `export const templateInput = z.object({ projectId: z.string(), name: z.string().min(2).max(60), slug: z.string().regex(/^[a-z0-9-]{3,48}$/), description: z.string().min(10).max(300), category: z.enum(TEMPLATE_CATEGORIES) })`
  - `export function publishTemplate(db: Db, args: z.infer<typeof templateInput> & { adminWorkspaceId: string; coverR2Key: string }): Promise<{ templateId: string }>` — snapshots the project's **current** `version_id` (later edits to the project do not change the template); status starts `draft`.
  - `export function listTemplates(db: Db, opts: { category?: string; limit?: number }): Promise<TemplateCard[]>` — published only; order `featured desc, remix_count desc, created_at desc`.
  - `export type TemplateCard = { slug: string; name: string; description: string; category: string; coverUrl: string; remixCount: number; featured: boolean }` (`coverUrl = https://cdn.virtuosobuild.com/<cover_r2_key>`).
  - `export function getTemplate(db: Db, slug: string): Promise<TemplateCard & { id: string; versionId: string } | null>` — published only.
  - `export function remixTemplate(db: Db, args: { slug: string; userId: string; workspaceId: string; plan: PlanId }): Promise<{ projectId: string }>` — `assertCan` project count; creates a project named after the template, a version with the template version's **manifest** (blobs are shared, no copy) and `source: 'remix'`, sets `current_version_id`, increments `remix_count` atomically (`remix_count = remix_count + 1`). Draft templates → `NotFoundError`.
  - Admin cover upload: `POST /api/admin/templates` is `multipart/form-data` with the fields above plus `cover` (webp/png/jpeg, ≤ 1 MB); stored at `templates/<templateId>.<ext>`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, schema } from '@vb/db';
import { seedProjectWithVersion, seedWorkspace } from '@vb/db/testing';
import { publishTemplate, listTemplates, getTemplate, remixTemplate } from './templates';

async function setup() {
  const db = await createTestDb();
  const admin = await seedProjectWithVersion(db);
  const { templateId } = await publishTemplate(db, { projectId: admin.projectId, name: 'SaaS Landing', slug: 'saas-landing',
    description: 'A clean landing page.', category: 'landing', adminWorkspaceId: admin.workspaceId, coverR2Key: 'templates/x.webp' });
  return { db, admin, templateId };
}

describe('templates', () => {
  it('hides drafts and shows published', async () => {
    const { db, templateId } = await setup();
    expect(await listTemplates(db, {})).toHaveLength(0);
    expect(await getTemplate(db, 'saas-landing')).toBeNull();
    await db.update(schema.templates).set({ status: 'published' }).where(eq(schema.templates.id, templateId));
    expect((await listTemplates(db, {}))[0]).toMatchObject({ slug: 'saas-landing', coverUrl: 'https://cdn.virtuosobuild.com/templates/x.webp' });
  });

  it('remix copies the template version and bumps the count', async () => {
    const { db, admin, templateId } = await setup();
    await db.update(schema.templates).set({ status: 'published' }).where(eq(schema.templates.id, templateId));
    const user = await seedWorkspace(db); // { userId, workspaceId } on free plan with 0 projects
    const { projectId } = await remixTemplate(db, { slug: 'saas-landing', userId: user.userId, workspaceId: user.workspaceId, plan: 'free' });
    const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, projectId));
    const [v] = await db.select().from(schema.projectVersions).where(eq(schema.projectVersions.id, p.currentVersionId!));
    const [src] = await db.select().from(schema.projectVersions).where(eq(schema.projectVersions.id, admin.versionId));
    expect(v.source).toBe('remix');
    expect(v.manifest).toEqual(src.manifest);
    const [t] = await db.select().from(schema.templates);
    expect(t.remixCount).toBe(1);
  });

  it('remix respects the free project limit', async () => {
    const { db, templateId } = await setup();
    await db.update(schema.templates).set({ status: 'published' }).where(eq(schema.templates.id, templateId));
    const user = await seedWorkspace(db, { projects: 3 });
    await expect(remixTemplate(db, { slug: 'saas-landing', userId: user.userId, workspaceId: user.workspaceId, plan: 'free' }))
      .rejects.toMatchObject({ code: 'project_limit' });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/web exec vitest run src/server/templates.test.ts`
Expected: FAIL — cannot find `./templates`.

- [ ] **Step 3: Implement `templates.ts` and the three routes (admin routes check `role === 'admin'`)**

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/web exec vitest run src/server/templates.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/server/templates.ts apps/web/src/server/templates.test.ts apps/web/src/app/api/admin/templates apps/web/src/app/api/templates
git commit -m "web: template publishing, listing and remix"
```

---

### Task 12: Templates gallery and admin pages

**Files:**
- Create: `apps/web/src/app/templates/page.tsx`, `apps/web/src/app/templates/[slug]/page.tsx`, `apps/web/src/app/templates/category/[category]/page.tsx`
- Create: `apps/web/src/app/admin/templates/page.tsx`, `apps/web/src/components/admin/template-form.tsx`
- Modify: `apps/web/src/app/sitemap.ts` (add published template URLs), the dashboard "new project" area (add "Start from a template" link)
- Test: `apps/web/src/app/templates/templates-pages.test.tsx`

**Interfaces:**
- Consumes: `listTemplates`, `getTemplate` (Task 11).
- Produces:
  - Public pages are server components with `export const revalidate = 300`. Each `[slug]` page exports `generateMetadata` returning `title: "<name> — Free <category> template | VirtuosoBuild"`, `description`, `openGraph.images: [coverUrl]`, `alternates.canonical: "/templates/<slug>"`, and renders JSON-LD `{"@type":"CreativeWork","name","description","image"}`. `generateStaticParams` returns published slugs.
  - "Use this template" button: signed-out users → `/signup?next=/templates/<slug>/use`; signed-in → POST remix then go to `/p/<projectId>`. `apps/web/src/app/templates/[slug]/use/page.tsx` performs the remix after signup.
  - Admin page lists all templates with status toggle (draft/published), featured toggle, and a form to publish a project as a template.

- [ ] **Step 1: Write the failing test**

```tsx
import { describe, it, expect, vi } from 'vitest';
vi.mock('@/server/templates', () => ({
  getTemplate: vi.fn(async (_db, slug) => slug === 'saas-landing'
    ? { id: 't1', versionId: 'v1', slug, name: 'SaaS Landing', description: 'A clean landing page.', category: 'landing', coverUrl: 'https://cdn.virtuosobuild.com/templates/t1.webp', remixCount: 4, featured: true }
    : null),
  listTemplates: vi.fn(async () => []),
}));
vi.mock('@/server/deps', () => ({ getDeps: () => ({ db: {} }) }));
import { generateMetadata } from './[slug]/page';

describe('template page metadata', () => {
  it('builds SEO metadata', async () => {
    const m = await generateMetadata({ params: Promise.resolve({ slug: 'saas-landing' }) });
    expect(m.title).toBe('SaaS Landing — Free landing template | VirtuosoBuild');
    expect(m.alternates?.canonical).toBe('/templates/saas-landing');
    expect(m.openGraph?.images).toEqual(['https://cdn.virtuosobuild.com/templates/t1.webp']);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/web exec vitest run src/app/templates/templates-pages.test.tsx`
Expected: FAIL — cannot find `./[slug]/page`.

- [ ] **Step 3: Implement the pages, admin page, sitemap entries and dashboard link**

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/web exec vitest run src/app/templates/templates-pages.test.tsx`
Expected: PASS (1 test).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app/templates apps/web/src/app/admin/templates apps/web/src/components/admin/template-form.tsx apps/web/src/app/sitemap.ts apps/web/src/app/dashboard
git commit -m "web: public templates gallery and admin template manager"
```

---

### Task 13: Seed the 12 official templates

**Files:**
- Create: `packages/template/official/index.json`
- Create: `packages/template/official/<slug>/**` for each of the 12 slugs below (full project trees built on `TEMPLATE_FILES`; only `src/**`, `public/**`, `vb.config.json`, `index.html`, and `entities/**` differ from the base template)
- Create: `packages/template/official/covers/<slug>.webp` (1200×750)
- Create: `apps/web/scripts/seed-templates.ts`
- Modify: `apps/web/package.json` (`"seed:templates": "tsx scripts/seed-templates.ts"`)
- Test: `packages/template/src/official.test.ts`, `apps/web/scripts/seed-templates.test.ts`

**Interfaces:**
- `index.json`: `[{ "slug", "name", "category", "description", "featured" }]` for exactly these 12: `saas-landing` (landing, featured), `startup-waitlist` (landing), `agency` (business, featured), `restaurant` (business), `portfolio` (portfolio, featured), `photographer` (portfolio), `blog` (blog), `event-conference` (event), `link-in-bio` (portfolio), `product-showcase` (store), `fitness-coach` (business), `task-tracker` (app — includes `entities/Task.json`).
- `packages/template` exports `export function loadOfficialTemplates(): { meta: OfficialTemplateMeta; files: FileMap; cover: Uint8Array }[]` (node only, reads from disk with `import.meta.dirname`); merges each folder over `TEMPLATE_FILES`.
- `seed-templates.ts` (`--admin-email <email>` required): finds that admin's workspace; for each template, idempotent by slug: if missing → create project, `putBlobs` + `createVersion(source: 'template')`, upload cover to `vb-cdn` at `templates/<id>.webp`, `publishTemplate`, then set `status: 'published'` and `featured` from `index.json`; if present → skip and print `skip <slug>`.
- How the 12 trees are made (one-time, recorded in `packages/template/official/README.md`): build each with the `smart` tier in the product from the prompt stored in `index.json` as `"prompt"`, fix by hand, export, copy files in. Each must pass the official test below.

- [ ] **Step 1: Write the failing tests**

```ts
// packages/template/src/official.test.ts
import { describe, it, expect } from 'vitest';
import * as esbuild from 'esbuild';
import { createBundler } from '@vb/bundler';
import { loadOfficialTemplates } from './index';
import { validatePath, PATH_RULES } from '@vb/project-fs';

const templates = loadOfficialTemplates();

describe('official templates', () => {
  it('has exactly the 12 launch templates', () => {
    expect(templates.map((t) => t.meta.slug).sort()).toEqual(['agency','blog','event-conference','fitness-coach','link-in-bio','photographer','portfolio','product-showcase','restaurant','saas-landing','startup-waitlist','task-tracker']);
  });
  it.each(templates.map((t) => [t.meta.slug, t] as const))('%s is valid and builds for production', async (_slug, t) => {
    const total = Object.values(t.files).reduce((n, c) => n + Buffer.byteLength(c), 0);
    expect(total).toBeLessThanOrEqual(PATH_RULES.maxProjectBytes);
    for (const p of Object.keys(t.files)) expect(validatePath(p, 'read').ok).toBe(true);
    const out = await createBundler(esbuild, { compileCss: async () => '' }).bundle({
      files: t.files, mode: 'production', defines: { __VB_APP_ID__: '"seed"', __VB_DATA_URL__: '"https://data.virtuosobuild.com"' } });
    expect(out.errors).toEqual([]);
    expect(t.cover.byteLength).toBeGreaterThan(0);
  });
});
```

```ts
// apps/web/scripts/seed-templates.test.ts
import { describe, it, expect } from 'vitest';
import { createTestDb, schema } from '@vb/db';
import { seedAdmin } from '@vb/db/testing'; // creates user with role 'admin' + workspace
import { seedTemplates } from './seed-templates';

describe('seedTemplates', () => {
  it('creates 12 published templates and is idempotent', async () => {
    const db = await createTestDb();
    const admin = await seedAdmin(db, 'admin@virtuosobuild.com');
    const uploads: string[] = [];
    const cdn = { r2: { putObject: async (k: string) => { uploads.push(k); }, deletePrefix: async () => {} } };
    await seedTemplates(db, cdn as never, { adminEmail: 'admin@virtuosobuild.com' });
    await seedTemplates(db, cdn as never, { adminEmail: 'admin@virtuosobuild.com' });
    const rows = await db.select().from(schema.templates);
    expect(rows).toHaveLength(12);
    expect(rows.every((r) => r.status === 'published')).toBe(true);
    expect(rows.filter((r) => r.featured).map((r) => r.slug).sort()).toEqual(['agency', 'portfolio', 'saas-landing']);
    expect(uploads).toHaveLength(12);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/template exec vitest run src/official.test.ts && pnpm --filter @vb/web exec vitest run scripts/seed-templates.test.ts`
Expected: FAIL — `loadOfficialTemplates` not exported.

- [ ] **Step 3: Build the 12 template trees and covers, implement `loadOfficialTemplates` and `seedTemplates` (export the function; the CLI wrapper parses `--admin-email`)**

- [ ] **Step 4: Run tests to verify they pass**

Run: same commands as Step 2.
Expected: PASS (13 + 1 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/template/official packages/template/src apps/web/scripts apps/web/package.json
git commit -m "templates: 12 official templates and seed script"
```

---

### Task 14: Prerender routes in an isolate

**Files:**
- Create: `packages/bundler/src/prerender-entry.ts` (export `bundleForPrerender` from `index.ts`)
- Modify: `packages/template/files/src/main.tsx` (hydrate when the root already has markup)
- Create: `apps/worker/src/deploy/routes.ts`, `apps/worker/src/deploy/prerender.ts`
- Modify: `apps/worker/package.json` (add `isolated-vm`; the worker image built for the OVH server installs it — it is a native module, Node 24 prebuilds), `apps/worker/Dockerfile` if the build stage needs `python3`, `make` and `g++` for it
- Test: `packages/bundler/src/prerender-entry.test.ts`, `apps/worker/src/deploy/prerender.test.ts`, `apps/worker/src/deploy/routes.test.ts`

**Interfaces:**
- `export function bundleForPrerender(esbuild: EsbuildLike, files: FileMap, defines: Record<string, string>): Promise<{ ok: boolean; js: string; errors: BundleError[] }>` — adds a virtual entry `__vb_prerender.tsx`:
  ```tsx
  import { renderToString } from 'react-dom/server.browser';
  import { StaticRouter } from 'react-router';
  import App from './src/App';
  globalThis.__vbRender = (url: string) => renderToString(<StaticRouter location={url}><App /></StaticRouter>);
  ```
  Bundled with `platform: 'browser'`, `format: 'iife'`, all deps bundled from `node_modules` (same resolution as production), CSS imports replaced by empty modules, `define` + `process.env.NODE_ENV: '"production"'`.
- Template `main.tsx` rule: `const el = document.getElementById('root')!; const app = <StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>; el.hasChildNodes() ? hydrateRoot(el, app) : createRoot(el).render(app);` (projects created before this change keep `createRoot`, which replaces the prerendered markup on load — still correct).
- `export function readRoutes(files: FileMap): string[]` — from `vb.config.json` `routes`; keeps only values matching `^\/[a-z0-9\-\/]*$`, drops duplicates, normalizes trailing slash (`/about/` → `/about`), always includes `/`, max 50.
- `export function routeToFile(route: string): string` — `/` → `index.html`, `/about` → `about/index.html`.
- `export function prerenderRoutes(js: string, routes: string[], opts?: { timeoutMs?: number; memoryMb?: number }): Promise<Record<string, { ok: true; html: string } | { ok: false; error: string }>>`
  - **Sandbox (decided here):** one `isolated-vm` `Isolate` per deploy with `memoryLimit: 128` MB; a fresh `Context` with only these globals: `globalThis`, a `TextEncoder`/`TextDecoder` shim (inject `fast-text-encoding` source), `queueMicrotask`, `setTimeout` stub that never fires, `console` that drops output. No `window`, `document`, `localStorage`, `fetch`, `process`, `require`. Run the bundle once (`timeout: 3000`), then for each route `__vbRender(route)` with `timeout: opts.timeoutMs ?? 2000`. Any throw or timeout → `{ ok: false, error }` for that route only. Dispose the isolate at the end.
  - User code (including hand-edited code from Starter+) never runs in the worker's own Node context.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/worker/src/deploy/routes.test.ts
import { describe, it, expect } from 'vitest';
import { readRoutes, routeToFile } from './routes';
describe('readRoutes', () => {
  it('cleans routes', () => {
    const files = { 'vb.config.json': JSON.stringify({ routes: ['/about/', '/blog/:id', '/x*', '/pricing', '/about', 'nope'] }) };
    expect(readRoutes(files)).toEqual(['/', '/about', '/pricing']);
    expect(routeToFile('/')).toBe('index.html');
    expect(routeToFile('/about')).toBe('about/index.html');
  });
});
```

```ts
// apps/worker/src/deploy/prerender.test.ts
import { describe, it, expect } from 'vitest';
import * as esbuild from 'esbuild';
import { bundleForPrerender } from '@vb/bundler';
import { TEMPLATE_FILES } from '@vb/template';
import { prerenderRoutes } from './prerender';

const defines = { __VB_APP_ID__: '"p"', __VB_DATA_URL__: '"https://data.virtuosobuild.com"' };
const app = (pages: string) => ({ ...TEMPLATE_FILES, 'src/App.tsx': `import { Routes, Route } from 'react-router';\n${pages}` });

describe('prerenderRoutes', () => {
  it('renders each route to HTML', async () => {
    const files = app(`export default function App(){return <Routes><Route path="/" element={<h1>Home</h1>} /><Route path="/about" element={<h1>About us</h1>} /></Routes>}`);
    const b = await bundleForPrerender(esbuild, files, defines);
    expect(b.ok).toBe(true);
    const r = await prerenderRoutes(b.js, ['/', '/about']);
    expect(r['/']).toEqual({ ok: true, html: '<h1>Home</h1>' });
    expect(r['/about']).toEqual({ ok: true, html: '<h1>About us</h1>' });
  });

  it('fails only the route that touches window', async () => {
    const files = app(`function Bad(){ return <p>{window.innerWidth}</p>; }\nexport default function App(){return <Routes><Route path="/" element={<h1>Home</h1>} /><Route path="/bad" element={<Bad />} /></Routes>}`);
    const r = await prerenderRoutes((await bundleForPrerender(esbuild, files, defines)).js, ['/', '/bad']);
    expect(r['/'].ok).toBe(true);
    expect(r['/bad']).toMatchObject({ ok: false });
  });

  it('stops an infinite loop with a timeout', async () => {
    const files = app(`function Spin(){ while(true){} }\nexport default function App(){return <Routes><Route path="/" element={<Spin />} /></Routes>}`);
    const r = await prerenderRoutes((await bundleForPrerender(esbuild, files, defines)).js, ['/'], { timeoutMs: 200 });
    expect(r['/']).toMatchObject({ ok: false });
  });

  it('cannot reach node APIs', async () => {
    const files = app(`export default function App(){ return <p>{typeof process + ',' + typeof require + ',' + typeof fetch}</p>; }`);
    const r = await prerenderRoutes((await bundleForPrerender(esbuild, files, defines)).js, ['/']);
    expect(r['/']).toEqual({ ok: true, html: '<p>undefined,undefined,undefined</p>' });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/worker exec vitest run src/deploy/routes.test.ts src/deploy/prerender.test.ts`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement `bundleForPrerender`, the `main.tsx` change, `readRoutes`, `routeToFile`, `prerenderRoutes`**

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/worker exec vitest run src/deploy/routes.test.ts src/deploy/prerender.test.ts && pnpm --filter @vb/template exec vitest run`
Expected: PASS (5 tests, and template tests still pass).

- [ ] **Step 5: Commit**

```bash
git add packages/bundler/src packages/template/files/src/main.tsx apps/worker/src/deploy apps/worker/package.json pnpm-lock.yaml
git commit -m "worker: prerender site routes in an isolated sandbox"
```

---

### Task 15: Deploy integration, prerendered serving, sitemap and robots

**Files:**
- Modify: `apps/worker/src/jobs/deploy-build.ts` (the P3 handler for `JOBS.deployBuild`)
- Modify: the P3 HTML shell renderer (`apps/worker/src/deploy/html.ts` or its P3 name) to accept optional `rootHtml: string`
- Modify: `apps/site-router/src/handler.ts` (P3) — prerendered lookup, `/sitemap.xml`, `/robots.txt`
- Create: `apps/site-router/src/seo.ts`
- Test: `apps/worker/src/jobs/deploy-build.prerender.test.ts`, `apps/site-router/test/prerender.test.ts`

**Interfaces:**
- Deploy changes (after the production bundle, before `scanDeploy`):
  1. `routes = readRoutes(files)`; `bundleForPrerender` → `prerenderRoutes(js, routes)`.
  2. For every route: write `routeToFile(route)` with the shell + `rootHtml` when `ok`, else the plain shell (same as `index.html`).
  3. Write `routes.json` = `{ "routes": [...], "prerendered": [...ok routes], "builtAt": ISO }` under the deploy prefix.
  4. `scanDeploy` input `html` = all route HTML files joined with `\n` (so scanned text matches what visitors see).
  5. Save `{ prerender: { ok: string[]; failed: { route: string; error: string }[] } }` into `deploys.scan_result` alongside the `ScanResult` fields (extra key; the P3 type gets an optional `prerender` field).
  6. A failing `bundleForPrerender` never fails the deploy: all routes fall back to the shell and the error is recorded under `prerender.failed` with route `*`.
- Site router (`handler.ts`):
  - Path without extension: try `<prefix>/<path>/index.html` (path trimmed of leading/trailing `/`; `/` → `index.html`), then fall back to `<prefix>/index.html` (spec 12.2).
  - `GET /sitemap.xml` → `buildSitemap(origin, routes)` from `<prefix>/routes.json`; `GET /robots.txt` → `buildRobots(origin)`. `origin` = `https://` + request host, so custom domains and subdomains each get correct URLs without a rebuild. Both `cache-control: public, max-age=300`. If the user's project has its own `public/robots.txt` or `public/sitemap.xml`, serve that file instead.
  - Status pages (`blocked`, `held`, `sleeping`) still win over all of this.
- `export function buildSitemap(origin: string, routes: string[], lastmod: string): string` — XML with one `<url><loc>origin+route</loc><lastmod>lastmod</lastmod></url>` per route, XML-escaped.
- `export function buildRobots(origin: string): string` — exactly `User-agent: *\nAllow: /\nSitemap: <origin>/sitemap.xml\n`.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/worker/src/jobs/deploy-build.prerender.test.ts
import { describe, it, expect } from 'vitest';
import { createTestDb, schema } from '@vb/db';
import { seedProjectWithFiles } from '@vb/db/testing';
import { TEMPLATE_FILES } from '@vb/template';
import { handleDeployBuild } from './deploy-build';
import { fakeCf, fakeModelAllowing, queueDeploy } from '../test/deploy-fakes'; // P3 test helpers

describe('deploy.build with prerender', () => {
  it('writes route files, routes.json and records prerender results', async () => {
    const db = await createTestDb();
    const files = { ...TEMPLATE_FILES,
      'vb.config.json': JSON.stringify({ name: 'x', meta: { title: 'X', description: 'd' }, routes: ['/', '/about', '/bad'] }),
      'src/App.tsx': `import { Routes, Route } from 'react-router';\nfunction Bad(){return <p>{window.name}</p>}\nexport default function App(){return <Routes><Route path="/" element={<h1>Home</h1>} /><Route path="/about" element={<h1>About</h1>} /><Route path="/bad" element={<Bad/>} /></Routes>}` };
    const s = await seedProjectWithFiles(db, files);
    const { deployId, siteId } = await queueDeploy(db, s, 'mysite');
    const cf = fakeCf();
    await handleDeployBuild({ db, cf, model: fakeModelAllowing() } as never, { deployId });
    const prefix = `sites/${siteId}/${deployId}/`;
    expect(cf.objects.get(prefix + 'index.html')).toContain('<div id="root"><h1>Home</h1></div>');
    expect(cf.objects.get(prefix + 'about/index.html')).toContain('<h1>About</h1>');
    expect(cf.objects.get(prefix + 'bad/index.html')).toContain('<div id="root"></div>');
    expect(JSON.parse(cf.objects.get(prefix + 'routes.json')!)).toMatchObject({ routes: ['/', '/about', '/bad'], prerendered: ['/', '/about'] });
    const [d] = await db.select().from(schema.deploys);
    expect(d.status).toBe('live');
    expect(d.scanResult).toMatchObject({ prerender: { ok: ['/', '/about'], failed: [{ route: '/bad' }] } });
  });
});
```

```ts
// apps/site-router/test/prerender.test.ts
import { env, SELF } from 'cloudflare:test';
import { describe, it, expect, beforeAll } from 'vitest';

beforeAll(async () => {
  await env.HOSTS.put('mysite.vbsite.app', JSON.stringify({ siteId: 's1', deployPrefix: 'sites/s1/d1/', plan: 'pro', status: 'live' }));
  await env.SITES.put('sites/s1/d1/index.html', '<html><body><div id="root"><h1>Home</h1></div></body></html>');
  await env.SITES.put('sites/s1/d1/about/index.html', '<html><body><div id="root"><h1>About</h1></div></body></html>');
  await env.SITES.put('sites/s1/d1/routes.json', JSON.stringify({ routes: ['/', '/about'], prerendered: ['/', '/about'], builtAt: '2026-12-13T00:00:00.000Z' }));
});

describe('prerendered serving', () => {
  it('serves the route file, falls back to index.html, and builds SEO files per host', async () => {
    expect(await (await SELF.fetch('https://mysite.vbsite.app/about')).text()).toContain('<h1>About</h1>');
    expect(await (await SELF.fetch('https://mysite.vbsite.app/about/')).text()).toContain('<h1>About</h1>');
    expect(await (await SELF.fetch('https://mysite.vbsite.app/contact')).text()).toContain('<h1>Home</h1>');
    const sm = await (await SELF.fetch('https://mysite.vbsite.app/sitemap.xml')).text();
    expect(sm).toContain('<loc>https://mysite.vbsite.app/about</loc>');
    expect(await (await SELF.fetch('https://mysite.vbsite.app/robots.txt')).text())
      .toBe('User-agent: *\nAllow: /\nSitemap: https://mysite.vbsite.app/sitemap.xml\n');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/worker exec vitest run src/jobs/deploy-build.prerender.test.ts && pnpm --filter @vb/site-router exec vitest run test/prerender.test.ts`
Expected: FAIL — route files missing; `/about` returns the SPA index; `/sitemap.xml` 404.

- [ ] **Step 3: Implement the deploy changes, the shell `rootHtml` option, `seo.ts`, and the router changes**

- [ ] **Step 4: Run tests to verify they pass**

Run: same commands as Step 2, then the full P3 suites: `pnpm --filter @vb/worker test && pnpm --filter @vb/site-router test`
Expected: PASS, no P3 regressions.

- [ ] **Step 5: Commit**

```bash
git add apps/worker/src apps/site-router/src apps/site-router/test
git commit -m "hosting: serve prerendered routes with per-host sitemap and robots"
```

---

### Task 16: Site analytics (views and unique visitors)

**Files:**
- Create: `apps/site-router/src/visitor.ts`
- Modify: `apps/site-router/src/handler.ts` (Analytics Engine point gains a third blob), `apps/site-router/wrangler.toml` (secret `VISITOR_SALT`)
- Modify: `packages/cloudflare/src/analytics.ts` (add `siteStats`), `packages/cloudflare/src/index.ts`
- Create: `apps/web/src/app/api/sites/[siteId]/stats/route.ts`, `apps/web/src/components/project/site-stats.tsx`
- Modify: the P3 project/publish panel to render `<SiteStats siteId=… />` when the site has ever been live
- Test: `apps/site-router/test/visitor.test.ts`, `packages/cloudflare/src/analytics.test.ts`, `apps/web/src/app/api/sites/[siteId]/stats/route.test.ts`

**Interfaces:**
- `export function visitorHash(ip: string, userAgent: string, day: string /* YYYY-MM-DD UTC */, salt: string): Promise<string>` — `sha256(ip|ua|day|salt)` as hex, first 16 chars. Rotates daily; no cookies; raw IP never stored.
- Site router Analytics Engine point for HTML responses becomes `blobs: [siteId, country, visitorHash]`, `indexes: [siteId]` (spec 12.2 keeps the first two blobs unchanged; this adds `blob3`).
- `@vb/cloudflare`: `analytics.siteStats(siteId: string, days: number): Promise<{ day: string; views: number; visitors: number }[]>`
  - Rejects `siteId` that does not match the UUID regex (AE SQL takes no parameters; the ID is inlined only after this check). `days` clamped to 1–90.
  - SQL sent to `POST https://api.cloudflare.com/client/v4/accounts/{accountId}/analytics_engine/sql`:
    ```sql
    SELECT toStartOfDay(timestamp) AS day,
           SUM(_sample_interval) AS views,
           COUNT(DISTINCT blob3) AS visitors
    FROM vb_visits
    WHERE index1 = '<siteId>' AND timestamp > NOW() - INTERVAL '<days>' DAY
    GROUP BY day ORDER BY day
    ```
  - Fills missing days with zeros so the result always has `days` entries, oldest first, `day` formatted `YYYY-MM-DD`. Note: `visitors` is approximate under sampling (shown as "about").
- Route `GET /api/sites/:siteId/stats` → membership check → Redis cache `stats:{siteId}` 10 minutes → `{ days: [...], totals: { views, visitors } }` (`totals.visitors` = sum of daily visitors, labeled "daily visitors" in the UI).
- `SiteStats` component: 30-day bar chart (views) with a visitors line, totals above; empty state "No visits yet".

- [ ] **Step 1: Write the failing tests**

```ts
// apps/site-router/test/visitor.test.ts
import { describe, it, expect } from 'vitest';
import { visitorHash } from '../src/visitor';
describe('visitorHash', () => {
  it('is stable within a day and changes across days', async () => {
    const a = await visitorHash('1.2.3.4', 'UA', '2026-12-13', 's');
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(await visitorHash('1.2.3.4', 'UA', '2026-12-13', 's')).toBe(a);
    expect(await visitorHash('1.2.3.4', 'UA', '2026-12-14', 's')).not.toBe(a);
  });
});
```

```ts
// packages/cloudflare/src/analytics.test.ts
import { describe, it, expect, vi } from 'vitest';
import { createCf } from './index';
const cfg = { accountId: 'acc', apiToken: 't', zoneId: 'z', kvHostsNamespaceId: 'kv', r2Bucket: 'b', r2AccessKeyId: 'a', r2SecretAccessKey: 's' };
const SITE = '0193b3a2-7c1d-7e2f-8a9b-0c1d2e3f4a5b';

describe('analytics.siteStats', () => {
  it('queries AE SQL and fills missing days', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-13T12:00:00Z'));
    const fetchImpl = vi.fn(async () => Response.json({ data: [{ day: '2026-12-12 00:00:00', views: '40', visitors: '9' }] }));
    const stats = await createCf(cfg, fetchImpl as never).analytics.siteStats(SITE, 3);
    const body = String((fetchImpl.mock.calls[0] as unknown[])[1] && (fetchImpl.mock.calls[0][1] as RequestInit).body);
    expect(body).toContain(`index1 = '${SITE}'`);
    expect(body).toContain('COUNT(DISTINCT blob3)');
    expect(stats).toEqual([
      { day: '2026-12-11', views: 0, visitors: 0 },
      { day: '2026-12-12', views: 40, visitors: 9 },
      { day: '2026-12-13', views: 0, visitors: 0 },
    ]);
    vi.useRealTimers();
  });
  it('rejects a non-UUID site id', async () => {
    await expect(createCf(cfg, vi.fn() as never).analytics.siteStats("x' OR 1=1 --", 30)).rejects.toThrow();
  });
});
```

```ts
// apps/web/src/app/api/sites/[siteId]/stats/route.test.ts
import { describe, it, expect, vi } from 'vitest';
// Mocks P0 session/workspace helpers and getDeps; asserts membership is enforced and cache is used.
vi.mock('@/server/session', () => ({ requireUser: async () => ({ id: 'u1', email: 'a@b.c', name: null, emailVerified: true, role: 'user' }) }));
vi.mock('@/server/workspace', () => ({ requireWorkspace: async () => ({ id: 'w1' }) }));
const siteStats = vi.fn(async () => [{ day: '2026-12-13', views: 5, visitors: 2 }]);
vi.mock('@/server/deps', () => ({ getDeps: () => ({ db: fakeDbWithSite('s1', 'w1'), redis: fakeRedis(), cf: { analytics: { siteStats } } }) }));
import { GET } from './route';
import { fakeDbWithSite, fakeRedis } from '@/test/fakes';

describe('GET /api/sites/:siteId/stats', () => {
  it('returns stats and caches them', async () => {
    const r1 = await GET(new Request('http://x'), { params: Promise.resolve({ siteId: 's1' }) });
    expect(await r1.json()).toEqual({ days: [{ day: '2026-12-13', views: 5, visitors: 2 }], totals: { views: 5, visitors: 2 } });
    await GET(new Request('http://x'), { params: Promise.resolve({ siteId: 's1' }) });
    expect(siteStats).toHaveBeenCalledTimes(1);
  });
  it('404s for a site in another workspace', async () => {
    const r = await GET(new Request('http://x'), { params: Promise.resolve({ siteId: 'other' }) });
    expect(r.status).toBe(404);
  });
});
```

(`@/test/fakes` is a small helper file created in this task: `fakeDbWithSite(siteId, workspaceId)` answers the one site lookup the route makes; `fakeRedis()` returns `createRedis('memory://')`. If P0–P3 already provide equivalents, use those.)

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/site-router exec vitest run test/visitor.test.ts && pnpm --filter @vb/cloudflare exec vitest run src/analytics.test.ts && pnpm --filter @vb/web exec vitest run "src/app/api/sites/[siteId]/stats/route.test.ts"`
Expected: FAIL — modules/functions not found.

- [ ] **Step 3: Implement `visitorHash` + router blob, `siteStats`, the route, `SiteStats`, and wire it into the project panel; add `VISITOR_SALT` with `wrangler secret put VISITOR_SALT`**

- [ ] **Step 4: Run tests to verify they pass**

Run: same commands as Step 2.
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/site-router packages/cloudflare/src apps/web/src/app/api/sites apps/web/src/components/project/site-stats.tsx apps/web/src/test
git commit -m "analytics: per-site views and daily unique visitors"
```

---

## Phase exit check

- [ ] Run: `pnpm turbo typecheck test build`
  Expected: all green.
- [ ] Run: `pnpm --filter @vb/e2e exec playwright test --trace off visual-edit.spec.ts` — add this spec in Task 8's style if time allows: open a seeded project, toggle Edit, click the heading, change text, Save, assert the preview shows the new text and the version list grows by one. Expected: PASS.
- [ ] Manual: publish a template-based project with three routes; `curl -s https://<sub>.vbsite.app/about | grep '<h1'` shows server-rendered markup; `/sitemap.xml` lists all three; the stats panel shows the visit within a few minutes.
