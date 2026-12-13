# Phase 1.5 — Design System and Brand Kit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every new project starts from the user's brand. Before the first agent run, the user picks a style preset, a main color, a font pair and a logo (or lets us pick). The generated site uses brand tokens and a ready section library, and the user can restyle it later from a Brand tab without spending an agent run.

**Architecture:** A new browser-safe package `@vb/design` holds the 12 style presets, 16 font pairs, color math, the token-to-CSS writer and `applyBrand`, which turns a `BrandInput` into project files (`src/theme.css`, font links in `index.html`, `public/logo.*`, the `brand` block in `vb.config.json`). The template maps the tokens to Tailwind names through `@theme inline`, so `bg-primary`, `font-heading` and `rounded-brand` follow the brand. Project files under `public/` may now be binary (`base64:` prefix); the bundler passes them to the preview frame, which maps their paths to blob URLs. The agent gets a `<brand>` block, design rules, a `set_theme` tool, and design warnings from `checkDesignRules` after each run.

**Tech Stack:** TypeScript 5 (strict), `zod`, Drizzle + PGlite, Next.js 16, Tailwind v4 (`@theme inline`, `@custom-variant`), shadcn/ui, Google Fonts, esbuild / esbuild-wasm, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-13-virtuosobuild-design.md` (sections 4 flow 2, 8.1, 8.4, 8.6, 9.1, 10.2–10.4, 11, 21, 24 "Phase 1.5", 26)

**Assumes done:** Phase 0 and Phase 1. In particular: `TEMPLATE_FILES`, `renderPackageJson` (`@vb/template`); `PATH_RULES`, `validatePath`, `WorkingTree`, `TreeError`, `putBlobs`, `readFiles`, `createVersion`, `getCurrentFiles` (`@vb/project-fs`); `createBundler`, `previewCompileCss`, `vfsPlugin` (`@vb/bundler`); `TOOLS`, `TOOL_INPUT_SCHEMAS`, `executeTool`, `buildSystemPrompt`, `buildFirstUserMessage`, `runAgent`, `FakeModelClient` (`@vb/agent-core`); `createRunManager` in `apps/agent/src/runs/run-manager.ts`; `createProject`, `getProjectForUser`, `getProjectDetail` in `apps/web/src/server/projects.ts`; the preview protocol, worker and frame in `apps/web/src/features/preview/` and `apps/web/preview-frame/`; the editor in `apps/web/src/features/editor/`.

## Global Constraints

- No credits, no plan gating and no AI calls in this phase. Everything here is free on every plan. The `brandKits` count limit starts in Phase 6 (spec 26.7).
- Shared names are exactly spec 26.3 plus the spec 24 "Phase 1.5" group. `@vb/design` depends on `@vb/shared` only and must run in the browser and in Node (no `node:` imports, no `Buffer`; use `atob`/`btoa` and `TextEncoder`).
- Colors in tokens are lowercase 6-digit hex (`#2563eb`). Inputs from users are normalized first.
- AA means a contrast ratio of at least 4.5 for: `foreground` on `background`, `foreground` on `muted`, and the readable text color (`#ffffff` or `#0a0a0a`, whichever is higher) on `primary`, `secondary` and `accent`. Every preset passes AA in light and dark mode without `fixPalette` changing it.
- Brand-managed files: `src/theme.css`, `public/logo.svg`, `public/logo.png`, `public/logo.webp`. `validatePath(path, 'write')` refuses them, so `write_file`, `edit_file` and `delete_file` cannot touch them. Only `set_theme`, `applyBrand` and the Brand tab write them.
- Binary files: content starts with `base64:`; allowed only under `public/`; at most 1,000,000 characters each and 15,000,000 for all binary files in a project. `WorkingTree` text limits skip binary files. The agent can read that a binary file exists but cannot write one in this phase.
- Logo upload: SVG, PNG or WebP, at most 700 KB, so its `base64:` form fits the binary file limit (spec 24 Phase 1.5). SVG logos are sanitized and stored as plain text in `public/logo.svg`.
- Fonts load from Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`). Phase 3's free CSP allows both. Phase 6 later mirrors them to our CDN.
- `SYSTEM_PROMPT_VERSION` becomes `p1.5-2026-12-13`. `TOOLS` appends `set_theme` last; the order of earlier tools does not change.
- Design warnings never block a run or a version.
- Phase 3 (upload) and Phase 5 (GitHub export) must treat `public/` binary files as bytes (spec 26.4). This phase does not touch those plans.

## Review Focus

1. **A preset fails contrast in dark mode** (light text on a light accent, gray text on a gray surface). Expect: the preset test names the preset, mode and pair that failed. Test: `presets › every preset passes AA in light and dark` in Task 6.
2. **An uploaded SVG carries a script** (`<script>`, `onload=`, `javascript:` link, `<foreignObject>`, external `href`). Expect: the upload is refused with a plain reason and nothing is saved. Test: `sanitizeSvg` table test in Task 8 and `brand server › refuses an SVG with a script` in Task 13.
3. **The agent tries to edit `src/theme.css` or the logo with `write_file`.** Expect: the tool returns an error that says to use `set_theme`, and the file is unchanged. Test: `validatePath › brand-managed files` in Task 2 and `set_theme › write_file to theme.css is refused` in Task 14.
4. **A Phase 1 project with no brand opens the Brand tab.** Expect: `readBrand` returns `null`, the tab offers "Add a brand", and `applyBrand` adds the theme import and the `Logo` component without breaking the old `index.css`. Test: `applyBrand › upgrades a project without brand files` in Task 8.
5. **Preview of a project with a PNG logo.** Expect: the `<img src="/logo.png">` in the preview shows the logo through a blob URL, and a bundle of a project with a 900,000-character logo stays fast (no base64 inside the JS bundle). Test: `collectPublicAssets` in Task 3 and the e2e test in Task 18.
6. **Two people edit the brand while a run is going.** Expect: `PUT /api/projects/:id/brand` answers 409 while a run is `running`, like restore. Test: `brand server › setProjectBrand conflicts while a run is running` in Task 13.

## File Map

| Path | What |
|---|---|
| `packages/shared/src/design.ts` | Brand types, `STYLE_PRESET_IDS`, zod schemas, `DesignWarning` |
| `packages/shared/src/agent-events.ts` | (modify) `set_theme` tool name, `design.warnings` event |
| `packages/project-fs/src/binary.ts` | `BINARY_PREFIX`, `encodeBinary`, `decodeBinary`, `isBinaryContent`, `checkFileSizes` |
| `packages/project-fs/src/paths.ts` | (modify) binary limits, `BRAND_MANAGED_PATHS` |
| `packages/project-fs/src/working-tree.ts` | (modify) text limits skip binary files |
| `packages/agent-core/src/tools/execute.ts` | (modify) binary read, no binary write, `set_theme` |
| `packages/bundler/src/public-assets.ts` | `collectPublicAssets` |
| `packages/bundler/src/vfs-plugin.ts`, `bundle.ts` | (modify) JSON imports, binary image imports, font links in preview HTML, local CSS imports |
| `apps/web/src/features/preview/*`, `apps/web/preview-frame/frame.ts` | (modify) `publicAssets` in `vb:render`, blob URL mapping |
| `packages/design/src/{color,palette,fonts,presets,suggest,extract,css,svg,brand,rules,sources}.ts` | The design system |
| `packages/template/files/**` | `src/theme.css`, `src/index.css`, `src/components/brand/Logo.tsx`, `src/components/sections/*.tsx`, ui components on tokens, `vb.config.json` brand, font links |
| `packages/db/src/schema/brand.ts` | `brand_kits` |
| `packages/db/src/schema/agent.ts` | (modify) `agent_runs.design_warnings` |
| `packages/db/src/testing.ts` | (modify) `seedBrandKit` |
| `apps/web/src/server/brand.ts` | Brand validation, project brand, brand kits |
| `apps/web/src/server/projects.ts` | (modify) `createProject` takes `brand` |
| `apps/web/src/app/api/brand/presets/route.ts`, `api/projects/[projectId]/brand/route.ts`, `api/brand-kits/route.ts`, `api/brand-kits/[id]/route.ts` | Routes (spec 26.7) |
| `packages/agent-core/src/tools/definitions.ts`, `prompt/system.ts`, `prompt/context.ts` | `set_theme`, design rules, `<brand>` and `<design_warnings>` blocks |
| `apps/agent/src/runs/run-manager.ts` | (modify) warnings after runs, warnings into the next run |
| `apps/web/src/features/brand/*` | `BrandEditor`, `brandDraftReducer`, `PresetThumb`, `LogoUpload`, `BrandSheet`, `BrandPanel`, `guessBusinessName` |
| `apps/web/src/app/dashboard/page.tsx`, `apps/web/src/features/editor/EditorShell.tsx`, `apps/web/src/app/brand/page.tsx` | (modify / create) UI wiring |
| `e2e/brand.spec.ts`, `e2e/builder.spec.ts` | End to end |
| `scripts/tier-check/run.ts` | (modify) `--brands` mode and the raw color count |

---

### Task 1: Shared brand types, schemas and events

**Files:**
- Create: `packages/shared/src/design.ts`
- Modify: `packages/shared/src/index.ts`, `packages/shared/src/agent-events.ts` (the file that holds `AgentToolName`, `AgentEvent` and `agentEventSchema` from Phase 1)
- Test: `packages/shared/src/design.test.ts`

**Interfaces:**
- Produces (spec 26.3, plus spec 24 Phase 1.5):
  - Types `BrandPalette`, `BrandFonts`, `StylePresetId`, `DesignTokens`, `BrandInput` exactly as spec 26.3.
  - `STYLE_PRESET_IDS = ['clean', 'bold', 'luxury', 'playful', 'tech', 'organic', 'editorial', 'brutal', 'warm', 'corporate', 'midnight', 'retro'] as const`.
  - `hexColorSchema` (lowercase `#rrggbb`), `brandPaletteSchema`, `designTokensSchema`, `brandInputSchema` (all `.strict()`).
  - `type DesignWarning = { path: string; line: number; rule: 'raw_color' | 'arbitrary_color' | 'inline_font' | 'missing_alt'; text: string }` (lives in `@vb/shared` so `AgentEvent` can use it; `@vb/design` re-exports it).
  - `AgentToolName` adds `'set_theme'`. `AgentEvent` adds `{ type: 'design.warnings'; runId: string; warnings: DesignWarning[] }`; `agentEventSchema` accepts it.

- [ ] **Step 1: Write the failing test**

```ts
// packages/shared/src/design.test.ts
import { describe, it, expect } from 'vitest';
import { brandInputSchema, designTokensSchema, STYLE_PRESET_IDS, agentEventSchema } from './index';

const palette = { primary: '#2563eb', secondary: '#eff6ff', accent: '#0ea5e9', background: '#ffffff', foreground: '#0a0a0a', muted: '#f4f4f5' };
const tokens = { palette, darkPalette: palette, fonts: { heading: 'Inter', body: 'Inter' }, radius: 'md', shadow: 'soft', density: 'normal', buttonStyle: 'solid', headingCase: 'normal' };

describe('design schemas', () => {
  it('lists 12 presets', () => { expect(STYLE_PRESET_IDS).toHaveLength(12); expect(new Set(STYLE_PRESET_IDS).size).toBe(12); });
  it('accepts valid tokens and rejects bad colors and extra keys', () => {
    expect(designTokensSchema.parse(tokens)).toEqual(tokens);
    expect(designTokensSchema.safeParse({ ...tokens, palette: { ...palette, primary: '#2563EB' } }).success).toBe(false);
    expect(designTokensSchema.safeParse({ ...tokens, palette: { ...palette, primary: 'blue' } }).success).toBe(false);
    expect(designTokensSchema.safeParse({ ...tokens, extra: 1 }).success).toBe(false);
  });
  it('accepts text and image logos', () => {
    const base = { name: 'Ace Bakery', presetId: 'warm', tokens };
    expect(brandInputSchema.safeParse({ ...base, logo: { kind: 'text' } }).success).toBe(true);
    expect(brandInputSchema.safeParse({ ...base, logo: { kind: 'png', content: 'base64:iVBORw0KGgo=' } }).success).toBe(true);
    expect(brandInputSchema.safeParse({ ...base, logo: { kind: 'png', content: 'iVBORw0KGgo=' } }).success).toBe(false);
    expect(brandInputSchema.safeParse({ ...base, name: '' , logo: { kind: 'text' } }).success).toBe(false);
    expect(brandInputSchema.safeParse({ ...base, presetId: 'neon', logo: { kind: 'text' } }).success).toBe(false);
  });
  it('accepts the design.warnings event', () => {
    const e = { type: 'design.warnings', runId: 'r1', warnings: [{ path: 'src/App.tsx', line: 3, rule: 'raw_color', text: '#ff0000' }] };
    expect(agentEventSchema.parse(e)).toEqual(e);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/shared test -- design`
Expected: FAIL, `brandInputSchema` not exported.

- [ ] **Step 3: Implement `design.ts` and the event changes**

```ts
// packages/shared/src/design.ts
import { z } from 'zod';

export const STYLE_PRESET_IDS = ['clean', 'bold', 'luxury', 'playful', 'tech', 'organic', 'editorial', 'brutal', 'warm', 'corporate', 'midnight', 'retro'] as const;
export type StylePresetId = (typeof STYLE_PRESET_IDS)[number];

export const hexColorSchema = z.string().regex(/^#[0-9a-f]{6}$/, 'Use a 6-digit lowercase hex color like #2563eb.');
export const brandPaletteSchema = z.object({
  primary: hexColorSchema, secondary: hexColorSchema, accent: hexColorSchema,
  background: hexColorSchema, foreground: hexColorSchema, muted: hexColorSchema,
}).strict();
export type BrandPalette = z.infer<typeof brandPaletteSchema>;

const fontName = z.string().min(1).max(40).regex(/^[A-Za-z0-9 ]+$/);
export const brandFontsSchema = z.object({ heading: fontName, body: fontName }).strict();
export type BrandFonts = z.infer<typeof brandFontsSchema>;

export const designTokensSchema = z.object({
  palette: brandPaletteSchema, darkPalette: brandPaletteSchema, fonts: brandFontsSchema,
  radius: z.enum(['none', 'sm', 'md', 'lg', 'full']),
  shadow: z.enum(['none', 'soft', 'hard']),
  density: z.enum(['compact', 'normal', 'airy']),
  buttonStyle: z.enum(['solid', 'outline', 'pill']),
  headingCase: z.enum(['normal', 'upper']),
}).strict();
export type DesignTokens = z.infer<typeof designTokensSchema>;

const imageLogo = z.object({ kind: z.enum(['svg', 'png', 'webp']), content: z.string().startsWith('base64:').max(1_000_000) }).strict();
export const brandInputSchema = z.object({
  name: z.string().trim().min(1).max(60),
  presetId: z.enum(STYLE_PRESET_IDS),
  tokens: designTokensSchema,
  logo: z.union([z.object({ kind: z.literal('text') }).strict(), imageLogo]),
}).strict();
export type BrandInput = z.infer<typeof brandInputSchema>;

export type DesignWarning = { path: string; line: number; rule: 'raw_color' | 'arbitrary_color' | 'inline_font' | 'missing_alt'; text: string };
export const designWarningSchema = z.object({
  path: z.string(), line: z.number().int(), rule: z.enum(['raw_color', 'arbitrary_color', 'inline_font', 'missing_alt']), text: z.string(),
});
```

In `agent-events.ts`, add `'set_theme'` to the `AgentToolName` union and its zod enum, and add a `design.warnings` member to the `AgentEvent` union and the discriminated union in `agentEventSchema` (`{ type: z.literal('design.warnings'), runId: z.string(), warnings: z.array(designWarningSchema) }`). Export everything from `index.ts`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/shared test -- design`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/shared
git commit -m "shared: add brand types, design schemas and design.warnings event"
```

---

### Task 2: Binary `public/` files and brand-managed paths

**Files:**
- Create: `packages/project-fs/src/binary.ts`
- Modify: `packages/project-fs/src/paths.ts`, `packages/project-fs/src/working-tree.ts`, `packages/project-fs/src/index.ts`
- Modify: `packages/agent-core/src/tools/execute.ts`
- Test: `packages/project-fs/src/binary.test.ts`, `packages/project-fs/src/paths.test.ts` (add cases), `packages/agent-core/src/tools/execute.test.ts` (add cases)

**Interfaces (spec 24 Phase 1.5):**
- `BINARY_PREFIX = 'base64:'`; `encodeBinary(bytes: Uint8Array): string`; `decodeBinary(content: string): Uint8Array` (throws `Error('not a binary file')` without the prefix); `isBinaryContent(content: string): boolean`.
- `checkFileSizes(files: FileMap): { ok: true } | { ok: false; reason: string }` — binary files only under `public/`; each binary file ≤ `PATH_RULES.maxBinaryFileChars` (1,000,000); all binary files together ≤ `PATH_RULES.maxBinaryProjectChars` (15,000,000). Text limits are left to `WorkingTree`.
- `PATH_RULES` adds `maxBinaryFileChars: 1_000_000`, `maxBinaryProjectChars: 15_000_000`.
- `BRAND_MANAGED_PATHS = ['src/theme.css', 'public/logo.svg', 'public/logo.png', 'public/logo.webp'] as const`. `validatePath(p, 'write')` returns `{ ok: false, reason: '<path> is part of the brand. Use set_theme to change colors, fonts or radius. The logo changes only in the Brand tab.' }` for them. Reading stays allowed.
- `WorkingTree`: binary files do not count toward `maxFileBytes` or `maxProjectBytes`. `sizes()` reports decoded byte length for binary files.
- `executeTool`: `read_file` on a binary file returns `(binary file, N bytes)`. `write_file` and `edit_file` with content (or `new_str`) that starts with `base64:` return an error "Writing binary files is not supported." `edit_file` on a binary file returns an error "This is a binary file and cannot be edited."

- [ ] **Step 1: Write the failing tests**

```ts
// packages/project-fs/src/binary.test.ts
import { describe, it, expect } from 'vitest';
import { encodeBinary, decodeBinary, isBinaryContent, checkFileSizes, WorkingTree, PATH_RULES } from './index';

describe('binary files', () => {
  it('round-trips bytes', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 255]);
    const s = encodeBinary(bytes);
    expect(s.startsWith('base64:')).toBe(true); expect(isBinaryContent(s)).toBe(true);
    expect(Array.from(decodeBinary(s))).toEqual([0, 1, 2, 250, 255]);
    expect(() => decodeBinary('hello')).toThrow(/not a binary/);
  });
  it('allows binary only under public/', () => {
    expect(checkFileSizes({ 'public/logo.png': 'base64:AAAA' })).toEqual({ ok: true });
    const r = checkFileSizes({ 'src/logo.png': 'base64:AAAA' });
    expect(r.ok).toBe(false);
  });
  it('enforces the binary size limits', () => {
    expect(checkFileSizes({ 'public/a.png': `base64:${'A'.repeat(PATH_RULES.maxBinaryFileChars)}` }).ok).toBe(false);
    const many = Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`public/p${i}.png`, `base64:${'A'.repeat(990_000)}`]));
    expect(checkFileSizes(many).ok).toBe(false);
  });
  it('keeps binary files out of the text limits in WorkingTree', () => {
    const t = new WorkingTree({ 'public/logo.png': `base64:${'A'.repeat(900_000)}`, 'src/App.tsx': 'x' });
    t.write('src/Big.tsx', 'y'.repeat(150_000)); // would fail if the logo counted as text
    expect(t.sizes()['public/logo.png']).toBe(675_000);
  });
});
```

```ts
// packages/project-fs/src/paths.test.ts — add to the table
    ['src/theme.css', 'read', true],
    ['src/theme.css', 'write', false],
    ['public/logo.png', 'write', false],
    ['public/logo.svg', 'write', false],
    ['public/logo-old.png', 'write', true],
```

```ts
// packages/agent-core/src/tools/execute.test.ts — add
  it('reads a binary file as a size line and refuses binary writes', () => {
    const t = new WorkingTree({ ...TEMPLATE_FILES, 'public/hero.png': 'base64:AAAAAA==' });
    expect(executeTool(t, 'read_file', { path: 'public/hero.png' })).toMatchObject({ ok: true, content: '(binary file, 4 bytes)' });
    expect(executeTool(t, 'write_file', { path: 'public/x.png', content: 'base64:AAAA' }).ok).toBe(false);
    expect(executeTool(t, 'edit_file', { path: 'public/hero.png', old_str: 'A', new_str: 'B' }).content).toMatch(/binary/);
  });
  it('brand-managed files point the model to set_theme', () => {
    const r = executeTool(new WorkingTree({ ...TEMPLATE_FILES }), 'write_file', { path: 'src/theme.css', content: ':root{}' });
    expect(r.ok).toBe(false); expect(r.content).toMatch(/set_theme/);
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/project-fs test && pnpm --filter @vb/agent-core test -- execute`
Expected: FAIL, `encodeBinary` not exported; theme.css write allowed.

- [ ] **Step 3: Implement**

```ts
// packages/project-fs/src/binary.ts
import type { FileMap } from './store';
import { PATH_RULES } from './paths';

export const BINARY_PREFIX = 'base64:';
export const isBinaryContent = (content: string): boolean => content.startsWith(BINARY_PREFIX);

export function encodeBinary(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return BINARY_PREFIX + btoa(s);
}

export function decodeBinary(content: string): Uint8Array {
  if (!isBinaryContent(content)) throw new Error('not a binary file');
  const bin = atob(content.slice(BINARY_PREFIX.length));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const binaryByteLength = (content: string): number => {
  const b64 = content.slice(BINARY_PREFIX.length);
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
};

export function checkFileSizes(files: FileMap): { ok: true } | { ok: false; reason: string } {
  let total = 0;
  for (const [path, content] of Object.entries(files)) {
    if (!isBinaryContent(content)) continue;
    if (!path.startsWith('public/')) return { ok: false, reason: `${path}: binary files are allowed only under public/.` };
    if (content.length >= PATH_RULES.maxBinaryFileChars) return { ok: false, reason: `${path} is too large. Images must be under 700 KB.` };
    total += content.length;
  }
  if (total > PATH_RULES.maxBinaryProjectChars) return { ok: false, reason: 'This project has too many images. Remove some and try again.' };
  return { ok: true };
}
```

`checkFileSizes` uses `>=` for the per-file check so a file of exactly 1,000,000 characters (the test) fails; the shared schema caps `content` at 1,000,000 characters, so anything that passes `checkFileSizes` also passes `brandInputSchema`.

In `paths.ts` add the two limits and `BRAND_MANAGED_PATHS`, and check it in `validatePath` before the writable-root check. In `working-tree.ts`, skip `isBinaryContent` files when summing text bytes and when checking `maxFileBytes`; `sizes()` uses `binaryByteLength` for them (export it from the package for `executeTool`). In `execute.ts`, add the three binary rules listed in Interfaces.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/project-fs test && pnpm --filter @vb/agent-core test -- execute`
Expected: PASS (new binary tests 4, path table +5 cases, execute +2).

- [ ] **Step 5: Commit**

```bash
git add packages/project-fs packages/agent-core
git commit -m "project-fs: allow binary public files and protect brand-managed paths"
```

---

### Task 3: Bundler public assets, JSON imports and preview font links; frame asset mapping

**Files:**
- Create: `packages/bundler/src/public-assets.ts`
- Modify: `packages/bundler/src/vfs-plugin.ts`, `packages/bundler/src/bundle.ts`, `packages/bundler/src/index.ts`
- Modify: `apps/web/src/features/preview/protocol.ts`, `apps/web/src/features/preview/bundle.worker.ts`, `apps/web/src/features/preview/use-preview.ts`, `apps/web/preview-frame/frame.ts`
- Test: `packages/bundler/src/public-assets.test.ts`, `packages/bundler/src/bundle.test.ts` (add cases), `apps/web/preview-frame/frame.assets.test.ts`

**Interfaces (spec 24 Phase 1.5):**
- `collectPublicAssets(files: FileMap): Record<string, { contentType: string; bytes: Uint8Array }>` — every file under `public/`, text or binary. Key is the URL path (`public/images/a.webp` → `/images/a.webp`). Content types by extension: `svg` `image/svg+xml`, `png` `image/png`, `jpg`/`jpeg` `image/jpeg`, `webp` `image/webp`, `ico` `image/x-icon`, `txt` `text/plain`, `json` `application/json`, else `application/octet-stream`. Text files are UTF-8 encoded.
- `bundle` in `preview` mode returns these in `BundleOutput.assets`, keyed by URL path.
- The vfs plugin:
  - loads `.json` files with loader `json`
  - loads binary `.png`/`.jpg`/`.webp` imports from `decodeBinary` bytes with loader `dataurl` (text `.svg` keeps loader `dataurl` from text)
- Preview `html`: the `<!-- vb-fonts -->…<!-- /vb-fonts -->` block from `<head>` of `index.html` is put at the start of the returned body HTML, so Google Font links load in the frame.
- `previewCompileCss(files)` inlines local imports of the form `@import "./x.css";` inside `src/index.css` (one level, files under `src/` only), so `src/theme.css` reaches the in-browser Tailwind.
- Protocol: `ParentToFrame` `vb:render` gains `publicAssets: Record<string, { type: string; b64: string }>`. `bundle.worker.ts` fills it from `BundleOutput.assets`.
- Frame: `startFrame` turns each asset into a blob URL once per render, replaces `url(<path>)` and `url("<path>")` in the CSS text, and runs a `MutationObserver` (subtree, attributes `src`, `href`, `poster`, `srcset`) that rewrites values equal to a known path or starting with `<path>?`. `href` is rewritten only on `link` elements.
- `export function mapAssetUrls(value: string, urls: Record<string, string>): string` in `frame.ts` (exported for tests; handles `srcset` lists).

- [ ] **Step 1: Write the failing tests**

```ts
// packages/bundler/src/public-assets.test.ts
import { describe, it, expect } from 'vitest';
import { collectPublicAssets } from './index';

describe('collectPublicAssets', () => {
  it('maps public files to URL paths with content types', () => {
    const a = collectPublicAssets({ 'public/logo.png': 'base64:AAAA', 'public/logo.svg': '<svg/>', 'public/robots.txt': 'x', 'src/App.tsx': 'y' });
    expect(Object.keys(a).sort()).toEqual(['/logo.png', '/logo.svg', '/robots.txt']);
    expect(a['/logo.png']).toMatchObject({ contentType: 'image/png' }); expect(a['/logo.png'].bytes.length).toBe(3);
    expect(new TextDecoder().decode(a['/logo.svg'].bytes)).toBe('<svg/>');
  });
});
```

```ts
// packages/bundler/src/bundle.test.ts — add
  it('imports JSON and keeps base64 out of the JS for public images', async () => {
    const big = `base64:${'A'.repeat(900_000)}`;
    const files = { ...TEMPLATE_FILES, 'public/logo.png': big,
      'src/pages/Home.tsx': `import cfg from '../../vb.config.json'; export default function Home(){ return <img src="/logo.png" alt={cfg.name} /> }` };
    const out = await bundler.bundle({ files, mode: 'preview', defines });
    expect(out.ok).toBe(true); expect(out.js.length).toBeLessThan(200_000);
    expect(out.assets['/logo.png'].bytes.length).toBe(675_000);
  });
  it('puts the font block into the preview HTML and inlines theme.css', async () => {
    const files = { ...TEMPLATE_FILES,
      'index.html': TEMPLATE_FILES['index.html'].replace('<!-- vb-fonts -->', '<!-- vb-fonts --><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter">'),
      'src/theme.css': ':root{--primary:#123456}' };
    const out = await bundler.bundle({ files, mode: 'preview', defines });
    expect(out.html.indexOf('fonts.googleapis.com')).toBeLessThan(out.html.indexOf('<div id="root">'));
    expect(out.css).toContain('--primary:#123456'); expect(out.css).not.toContain('@import "./theme.css"');
  });
```

```ts
// apps/web/preview-frame/frame.assets.test.ts
import { describe, it, expect } from 'vitest';
import { mapAssetUrls } from './frame';

const urls = { '/logo.png': 'blob:x/1', '/images/a.webp': 'blob:x/2' };
describe('mapAssetUrls', () => {
  it('maps exact paths, query strings and srcset lists', () => {
    expect(mapAssetUrls('/logo.png', urls)).toBe('blob:x/1');
    expect(mapAssetUrls('/logo.png?v=2', urls)).toBe('blob:x/1');
    expect(mapAssetUrls('/images/a.webp 1x, /logo.png 2x', urls)).toBe('blob:x/2 1x, blob:x/1 2x');
    expect(mapAssetUrls('https://example.com/logo.png', urls)).toBe('https://example.com/logo.png');
    expect(mapAssetUrls('/other.png', urls)).toBe('/other.png');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/bundler test && pnpm --filter @vb/web exec vitest run preview-frame/frame.assets.test.ts`
Expected: FAIL, `collectPublicAssets` and `mapAssetUrls` not exported.

- [ ] **Step 3: Implement**

`mapAssetUrls` splits on `,`, maps the first space-separated token of each part, and joins with `, `. A token maps when it equals a key or starts with `key + '?'`. In `startFrame`, after the bundle body is inserted, create the blob URLs (`URL.createObjectURL(new Blob([bytes], { type }))` from `b64`), rewrite existing elements once, then start the observer. Do not observe the `<script>` the frame inserts.

The worker converts `Uint8Array` to base64 in chunks (same loop as `encodeBinary`) because `postMessage` of 15 MB of bytes is fine but the frame message must be plain JSON-safe data.

- [ ] **Step 4: Run tests to verify they pass**

Run: same commands as Step 2.
Expected: PASS (1 + 2 + 1 new tests; earlier bundler tests still pass).

- [ ] **Step 5: Commit**

```bash
git add packages/bundler apps/web/src/features/preview apps/web/preview-frame
git commit -m "bundler, preview: serve public assets as blob URLs and load brand fonts"
```

---

### Task 4: `@vb/design` color math, `fixPalette` and `derivePalette`

**Files:**
- Create: `packages/design/package.json` (name `@vb/design`, deps `@vb/shared`), `packages/design/tsconfig.json`
- Create: `packages/design/src/color.ts`, `packages/design/src/palette.ts`, `packages/design/src/index.ts`
- Test: `packages/design/src/palette.test.ts`

**Interfaces:**
- `contrastRatio(fg: string, bg: string): number` (WCAG 2.1 relative luminance).
- `normalizeHex(input: string): string | null` — accepts `#abc`, `#AABBCC`, `aabbcc`; returns lowercase `#aabbcc` or `null`.
- `readableOn(bg: string): '#ffffff' | '#0a0a0a'` — whichever has the higher contrast.
- `mixHex(a: string, b: string, t: number): string` — linear mix in sRGB, `t = 0` gives `a`.
- `fixPalette(p: BrandPalette): BrandPalette` — returns `p` unchanged (same values) when it passes AA. Otherwise:
  1. moves `foreground` lightness away from `background` in steps of 0.03 (HSL) until AA, at most 30 steps
  2. moves `muted` toward `background` until `foreground` on `muted` passes
  3. for `primary`, `secondary`, `accent`: moves lightness in the direction that raises `contrastRatio(readableOn(c), c)` until it passes
- `derivePalette(primary: string, presetId: StylePresetId): { palette: BrandPalette; darkPalette: BrandPalette }`:
  - Light: the preset's light palette with `primary` replaced, `secondary = hsl(h, s × 0.35, 0.95)`, `accent = hsl(h + 40, s, l)`.
  - Dark: the preset's dark palette with `primary = hsl(h, s, max(l, 0.62))`, `secondary = hsl(h, s × 0.3, 0.18)`, `accent = hsl(h + 40, s, max(l, 0.62))`.
  - Both go through `fixPalette`.
  - It reads `STYLE_PRESETS` (Task 6). Until Task 6 lands, its test uses a local stub through `vi.mock('./presets')`.

- [ ] **Step 1: Write the failing test**

```ts
// packages/design/src/palette.test.ts
import { describe, it, expect } from 'vitest';
import { contrastRatio, normalizeHex, readableOn, fixPalette, derivePalette, mixHex } from './index';
import type { BrandPalette } from '@vb/shared';

const aa = (p: BrandPalette) => [
  contrastRatio(p.foreground, p.background), contrastRatio(p.foreground, p.muted),
  ...(['primary', 'secondary', 'accent'] as const).map((k) => contrastRatio(readableOn(p[k]), p[k])),
].every((r) => r >= 4.5);

describe('color math', () => {
  it('computes WCAG contrast', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(contrastRatio('#2563eb', '#ffffff')).toBeCloseTo(5.17, 1);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
  });
  it('normalizes hex input', () => {
    expect(normalizeHex('#ABC')).toBe('#aabbcc'); expect(normalizeHex('2563EB')).toBe('#2563eb');
    expect(normalizeHex('blue')).toBeNull(); expect(normalizeHex('#12345')).toBeNull();
  });
  it('picks a readable text color', () => {
    expect(readableOn('#1d4ed8')).toBe('#ffffff'); expect(readableOn('#facc15')).toBe('#0a0a0a');
  });
  it('mixes colors', () => { expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080'); expect(mixHex('#123456', '#ffffff', 0)).toBe('#123456'); });
});

describe('fixPalette', () => {
  const good: BrandPalette = { primary: '#2563eb', secondary: '#eff6ff', accent: '#0ea5e9', background: '#ffffff', foreground: '#0a0a0a', muted: '#f4f4f5' };
  it('leaves a good palette alone', () => { expect(fixPalette(good)).toEqual(good); });
  it('fixes light gray text and a mid-tone primary', () => {
    const bad = { ...good, foreground: '#bbbbbb', primary: '#7aa2ff', muted: '#d4d4d8' };
    const fixed = fixPalette(bad);
    expect(aa(fixed)).toBe(true); expect(fixed.foreground).not.toBe('#bbbbbb');
  });
  it('fixes a dark palette too', () => {
    const dark: BrandPalette = { primary: '#3b3b9a', secondary: '#1e293b', accent: '#444444', background: '#0a0a0a', foreground: '#555555', muted: '#18181b' };
    expect(aa(fixPalette(dark))).toBe(true);
  });
});

describe('derivePalette', () => {
  it('keeps a good primary and passes AA in both modes', () => {
    const { palette, darkPalette } = derivePalette('#2563eb', 'clean');
    expect(palette.primary).toBe('#2563eb'); expect(aa(palette)).toBe(true); expect(aa(darkPalette)).toBe(true);
  });
  it.each(['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#ff00ff', '#777777', '#000000', '#ffffff'])('fixes %s', (c) => {
    for (const id of ['clean', 'luxury', 'midnight', 'brutal'] as const) {
      const { palette, darkPalette } = derivePalette(c, id);
      expect(aa(palette), `${c} ${id} light`).toBe(true); expect(aa(darkPalette), `${c} ${id} dark`).toBe(true);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/design test -- palette`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `color.ts` and `palette.ts`**

```ts
// packages/design/src/color.ts
export type Rgb = [number, number, number];
export type Hsl = [number, number, number]; // h 0..360, s 0..1, l 0..1

export function normalizeHex(input: string): string | null {
  const m = input.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{3}$/.test(m)) return `#${m.split('').map((c) => c + c).join('')}`;
  return /^[0-9a-f]{6}$/.test(m) ? `#${m}` : null;
}
export const hexToRgb = (hex: string): Rgb => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as Rgb;
export const rgbToHex = (rgb: Rgb): string => `#${rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;

const channel = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const luminance = (hex: string): number => { const [r, g, b] = hexToRgb(hex); return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b); };
export function contrastRatio(fg: string, bg: string): number {
  const a = luminance(fg); const b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
export const readableOn = (bg: string): '#ffffff' | '#0a0a0a' => (contrastRatio('#ffffff', bg) >= contrastRatio('#0a0a0a', bg) ? '#ffffff' : '#0a0a0a');
export const mixHex = (a: string, b: string, t: number): string => {
  const x = hexToRgb(a); const y = hexToRgb(b);
  return rgbToHex([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * t) as Rgb);
};

export function rgbToHsl([r, g, b]: Rgb): Hsl {
  const [R, G, B] = [r / 255, g / 255, b / 255]; const max = Math.max(R, G, B); const min = Math.min(R, G, B);
  const l = (max + min) / 2; const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}
export function hslToRgb([h, s, l]: Hsl): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s; const x = c * (1 - Math.abs(((h / 60) % 2) - 1)); const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}
export const hexToHsl = (hex: string): Hsl => rgbToHsl(hexToRgb(hex));
export const hslToHex = (hsl: Hsl): string => rgbToHex(hslToRgb([((hsl[0] % 360) + 360) % 360, Math.min(1, Math.max(0, hsl[1])), Math.min(1, Math.max(0, hsl[2]))]));
```

```ts
// packages/design/src/palette.ts
import type { BrandPalette, StylePresetId } from '@vb/shared';
import { contrastRatio, readableOn, hexToHsl, hslToHex, normalizeHex } from './color';
import { STYLE_PRESETS } from './presets';

const AA = 4.5;
const step = (hex: string, dir: 1 | -1) => { const [h, s, l] = hexToHsl(hex); return hslToHex([h, s, l + dir * 0.03]); };

function pushAway(fg: string, bg: string): string {
  const dir: 1 | -1 = hexToHsl(bg)[2] > 0.5 ? -1 : 1;
  let c = fg;
  for (let i = 0; i < 30 && contrastRatio(c, bg) < AA; i++) c = step(c, dir);
  return contrastRatio(c, bg) >= AA ? c : dir === -1 ? '#0a0a0a' : '#fafafa';
}
function pushToward(surface: string, bg: string, fg: string): string {
  const dir: 1 | -1 = hexToHsl(bg)[2] > hexToHsl(surface)[2] ? 1 : -1;
  let c = surface;
  for (let i = 0; i < 30 && contrastRatio(fg, c) < AA; i++) c = step(c, dir);
  return contrastRatio(fg, c) >= AA ? c : bg;
}
function fixFill(c: string): string {
  if (contrastRatio(readableOn(c), c) >= AA) return c;
  const dir: 1 | -1 = readableOn(c) === '#ffffff' ? -1 : 1; // darken under white text, lighten under dark text
  let x = c;
  for (let i = 0; i < 30 && contrastRatio(readableOn(x), x) < AA; i++) x = step(x, dir);
  return x;
}

export function fixPalette(p: BrandPalette): BrandPalette {
  const foreground = pushAway(p.foreground, p.background);
  const muted = pushToward(p.muted, p.background, foreground);
  const next = { ...p, foreground, muted, primary: fixFill(p.primary), secondary: fixFill(p.secondary), accent: fixFill(p.accent) };
  return (Object.keys(p) as (keyof BrandPalette)[]).every((k) => next[k] === p[k]) ? p : next;
}

export function derivePalette(primary: string, presetId: StylePresetId): { palette: BrandPalette; darkPalette: BrandPalette } {
  const base = STYLE_PRESETS[presetId].tokens;
  const hex = normalizeHex(primary) ?? base.palette.primary;
  const [h, s, l] = hexToHsl(hex);
  const palette = fixPalette({ ...base.palette, primary: hex, secondary: hslToHex([h, s * 0.35, 0.95]), accent: hslToHex([h + 40, s, l]) });
  const lift = Math.max(l, 0.62);
  const darkPalette = fixPalette({ ...base.darkPalette, primary: hslToHex([h, s, lift]), secondary: hslToHex([h, s * 0.3, 0.18]), accent: hslToHex([h + 40, s, lift]) });
  return { palette, darkPalette };
}
```

Note: `readableOn` flips between white and near-black as a fill moves, so `fixFill` re-reads it every step; with 30 steps of 0.03 lightness it always reaches one end. Export from `index.ts`: `contrastRatio`, `normalizeHex`, `readableOn`, `mixHex`, `fixPalette`, `derivePalette` (the HSL helpers stay internal).

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/design test -- palette`
Expected: PASS (all cases, including 8 colors × 4 presets after Task 6; before Task 6 use the stub mock described above).

- [ ] **Step 5: Commit**

```bash
git add packages/design pnpm-lock.yaml
git commit -m "design: add color math, palette fixing and palette derivation"
```

---

### Task 5: Font pairs and font links

**Files:**
- Create: `packages/design/src/fonts.ts`
- Modify: `packages/design/src/index.ts`
- Test: `packages/design/src/fonts.test.ts`

**Interfaces (spec 26.3, spec 24 Phase 1.5):**
- `FONT_FAMILIES: Record<string, { category: 'sans' | 'serif' | 'mono'; weights: number[] }>` — every family used in `FONT_PAIRS`.
- `FONT_PAIRS` — 16 entries `{ id, heading, body, weights, mood }`:

| id | heading | body | mood |
|---|---|---|---|
| `inter` | Inter | Inter | clean and neutral |
| `archivo` | Archivo Black | Archivo | loud and sporty |
| `playfair-source` | Playfair Display | Source Sans 3 | elegant |
| `fredoka-nunito` | Fredoka | Nunito | friendly and fun |
| `space-grotesk-inter` | Space Grotesk | Inter | modern tech |
| `lora-open-sans` | Lora | Open Sans | calm and natural |
| `dm-serif-dm-sans` | DM Serif Display | DM Sans | magazine |
| `space-mono-grotesk` | Space Mono | Space Grotesk | raw and artsy |
| `fraunces-inter` | Fraunces | Inter | warm and crafted |
| `ibm-plex` | IBM Plex Sans | IBM Plex Sans | trustworthy |
| `manrope` | Manrope | Manrope | sleek |
| `righteous-work-sans` | Righteous | Work Sans | retro |
| `cormorant-montserrat` | Cormorant Garamond | Montserrat | luxury fashion |
| `bebas-roboto` | Bebas Neue | Roboto | bold events |
| `merriweather-source` | Merriweather | Source Sans 3 | classic and serious |
| `outfit` | Outfit | Outfit | simple and modern |

- `fontLinks(fonts: BrandFonts): string` — returns, in order: preconnect to `https://fonts.googleapis.com`, preconnect to `https://fonts.gstatic.com` with `crossorigin`, and one stylesheet link `https://fonts.googleapis.com/css2?family=<A>:wght@<w;w>&family=<B>:wght@<w;w>&display=swap` (one `family` when heading equals body; spaces become `+`; weights from `FONT_FAMILIES`). Throws `Error('unknown font: <name>')` for a family not in `FONT_FAMILIES`.
- `fontStack(family: string): string` — `'<family>', ui-sans-serif, system-ui, sans-serif` (sans), `'<family>', ui-serif, Georgia, serif` (serif), `'<family>', ui-monospace, monospace` (mono).

- [ ] **Step 1: Write the failing test**

```ts
// packages/design/src/fonts.test.ts
import { describe, it, expect } from 'vitest';
import { FONT_PAIRS, FONT_FAMILIES, fontLinks, fontStack } from './index';

describe('fonts', () => {
  it('has 16 unique pairs whose families are all known', () => {
    expect(FONT_PAIRS).toHaveLength(16); expect(new Set(FONT_PAIRS.map((p) => p.id)).size).toBe(16);
    for (const p of FONT_PAIRS) { expect(FONT_FAMILIES[p.heading], p.heading).toBeDefined(); expect(FONT_FAMILIES[p.body], p.body).toBeDefined(); }
  });
  it('builds one Google Fonts link for two families', () => {
    const html = fontLinks({ heading: 'Space Grotesk', body: 'Inter' });
    expect(html).toContain('<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>');
    expect(html).toContain('family=Space+Grotesk:wght@');
    expect(html).toContain('&family=Inter:wght@'); expect(html).toContain('display=swap');
    expect(html.match(/rel="stylesheet"/g)).toHaveLength(1);
  });
  it('uses one family when heading equals body', () => {
    expect(fontLinks({ heading: 'Inter', body: 'Inter' }).match(/family=/g)).toHaveLength(1);
  });
  it('refuses unknown fonts', () => { expect(() => fontLinks({ heading: 'Comic Sans MS', body: 'Inter' })).toThrow(/unknown font/); });
  it('gives each category the right fallback', () => {
    expect(fontStack('Lora')).toMatch(/serif$/); expect(fontStack('Space Mono')).toMatch(/monospace$/); expect(fontStack('Inter')).toMatch(/sans-serif$/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/design test -- fonts`
Expected: FAIL, `FONT_PAIRS` not exported.

- [ ] **Step 3: Implement `fonts.ts`**

Fill `FONT_FAMILIES` with the 24 families from the table. Weights: `[400]` for Archivo Black, DM Serif Display, Righteous and Bebas Neue; `[400, 700]` for Space Mono; `[400, 500, 600, 700]` for the rest. `FONT_PAIRS[i].weights` is `[400, 600, 700]` filtered to weights both families have, plus `400`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/design test -- fonts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/design
git commit -m "design: add font pairs and Google Fonts links"
```

---

### Task 6: The 12 style presets

**Files:**
- Create: `packages/design/src/presets.ts`
- Modify: `packages/design/src/index.ts`
- Test: `packages/design/src/presets.test.ts`

**Interfaces:**
- `STYLE_PRESETS: Record<StylePresetId, { id; name; description; tokens: DesignTokens }>` with these values. If a hex fails the AA test, nudge that hex until it passes; never loosen the test.

| id | light primary / secondary / accent / background / foreground / muted | dark primary / secondary / accent / background / foreground / muted | fonts | radius | shadow | density | button | headings |
|---|---|---|---|---|---|---|---|---|
| `clean` | `#2563eb` `#eff6ff` `#0ea5e9` `#ffffff` `#0a0a0a` `#f4f4f5` | `#60a5fa` `#1e293b` `#38bdf8` `#0a0a0a` `#fafafa` `#18181b` | Inter / Inter | md | soft | normal | solid | normal |
| `bold` | `#dc2626` `#fef2f2` `#facc15` `#ffffff` `#0a0a0a` `#f5f5f4` | `#f87171` `#292524` `#fde047` `#0c0a09` `#fafaf9` `#1c1917` | Archivo Black / Archivo | sm | hard | normal | solid | upper |
| `luxury` | `#1c1917` `#f5f0e6` `#a16207` `#fffdf8` `#1c1917` `#f3efe7` | `#d6b56d` `#292524` `#e7c98a` `#0c0a09` `#f5f0e6` `#1c1917` | Playfair Display / Source Sans 3 | none | none | airy | outline | upper |
| `playful` | `#7c3aed` `#fdf4ff` `#f472b6` `#fffbf5` `#1e1b4b` `#f5f3ff` | `#a78bfa` `#2e1065` `#f9a8d4` `#0f0a1f` `#faf5ff` `#1e1538` | Fredoka / Nunito | full | soft | normal | pill | normal |
| `tech` | `#4f46e5` `#eef2ff` `#06b6d4` `#ffffff` `#0b1120` `#f1f5f9` | `#818cf8` `#1e1b4b` `#22d3ee` `#030712` `#f8fafc` `#111827` | Space Grotesk / Inter | md | soft | normal | solid | normal |
| `organic` | `#15803d` `#f0fdf4` `#ca8a04` `#fbfaf5` `#1a2e05` `#f1f5e9` | `#4ade80` `#14281d` `#facc15` `#0b120d` `#f0fdf4` `#16211a` | Lora / Open Sans | lg | soft | airy | pill | normal |
| `editorial` | `#111111` `#f5f5f4` `#b91c1c` `#ffffff` `#111111` `#f5f5f4` | `#fafafa` `#262626` `#f87171` `#0a0a0a` `#fafafa` `#171717` | DM Serif Display / DM Sans | none | none | airy | solid | normal |
| `brutal` | `#000000` `#fef08a` `#ff5c00` `#ffffff` `#000000` `#f4f4f4` | `#ffffff` `#422006` `#ff7a33` `#000000` `#ffffff` `#171717` | Space Mono / Space Grotesk | none | hard | compact | solid | upper |
| `warm` | `#c2410c` `#fff7ed` `#d97706` `#fffaf5` `#292018` `#f8efe5` | `#fb923c` `#2c1a0e` `#fbbf24` `#140d08` `#fff7ed` `#23170f` | Fraunces / Inter | lg | soft | normal | pill | normal |
| `corporate` | `#1d4ed8` `#f1f5f9` `#0f766e` `#ffffff` `#0f172a` `#f1f5f9` | `#93c5fd` `#1e293b` `#5eead4` `#0b1120` `#f1f5f9` `#111827` | IBM Plex Sans / IBM Plex Sans | sm | soft | normal | solid | normal |
| `midnight` | `#6d28d9` `#ede9fe` `#db2777` `#fafafa` `#18181b` `#f4f4f5` | `#a78bfa` `#27213d` `#f472b6` `#09090f` `#f4f4f5` `#16161f` | Manrope / Manrope | lg | soft | normal | solid | normal |
| `retro` | `#b45309` `#fef3c7` `#0d9488` `#fdf6e3` `#3b2f2f` `#f5ebd3` | `#f59e0b` `#3b2f1e` `#2dd4bf` `#1c1611` `#fdf6e3` `#2a2118` | Righteous / Work Sans | md | hard | normal | solid | upper |

- Names are the id in title case. Descriptions are one plain sentence each (for example `clean`: "Simple, bright and easy to read. Works for almost anything.").

- [ ] **Step 1: Write the failing test**

```ts
// packages/design/src/presets.test.ts
import { describe, it, expect } from 'vitest';
import { STYLE_PRESET_IDS, designTokensSchema, type BrandPalette } from '@vb/shared';
import { STYLE_PRESETS, FONT_FAMILIES, contrastRatio, readableOn, fixPalette } from './index';

const failures = (p: BrandPalette) => {
  const out: string[] = [];
  if (contrastRatio(p.foreground, p.background) < 4.5) out.push('foreground/background');
  if (contrastRatio(p.foreground, p.muted) < 4.5) out.push('foreground/muted');
  for (const k of ['primary', 'secondary', 'accent'] as const) if (contrastRatio(readableOn(p[k]), p[k]) < 4.5) out.push(`text on ${k}`);
  return out;
};

describe('presets', () => {
  it('has one valid preset per id', () => {
    expect(Object.keys(STYLE_PRESETS).sort()).toEqual([...STYLE_PRESET_IDS].sort());
    for (const id of STYLE_PRESET_IDS) {
      const p = STYLE_PRESETS[id]; expect(p.id).toBe(id); expect(designTokensSchema.parse(p.tokens)).toEqual(p.tokens);
      expect(FONT_FAMILIES[p.tokens.fonts.heading], id).toBeDefined(); expect(FONT_FAMILIES[p.tokens.fonts.body], id).toBeDefined();
      expect(p.description.length).toBeGreaterThan(20);
    }
  });
  it.each([...STYLE_PRESET_IDS])('every preset passes AA in light and dark: %s', (id) => {
    const { palette, darkPalette } = STYLE_PRESETS[id].tokens;
    expect(failures(palette), `${id} light`).toEqual([]); expect(failures(darkPalette), `${id} dark`).toEqual([]);
    expect(fixPalette(palette)).toBe(palette); expect(fixPalette(darkPalette)).toBe(darkPalette);
  });
  it('gives each preset its own look', () => {
    const keys = STYLE_PRESET_IDS.map((id) => JSON.stringify([STYLE_PRESETS[id].tokens.palette.primary, STYLE_PRESETS[id].tokens.fonts]));
    expect(new Set(keys).size).toBe(12);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/design test -- presets`
Expected: FAIL, `STYLE_PRESETS` not exported.

- [ ] **Step 3: Implement `presets.ts`** with the table values, then remove the `vi.mock('./presets')` stub from `palette.test.ts`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/design test`
Expected: PASS (presets 14 cases; palette tests now run against the real presets).

- [ ] **Step 5: Commit**

```bash
git add packages/design
git commit -m "design: add the 12 style presets with contrast tests"
```

---

### Task 7: `suggestPreset` and `extractPalette`

**Files:**
- Create: `packages/design/src/suggest.ts`, `packages/design/src/extract.ts`
- Modify: `packages/design/src/index.ts`
- Test: `packages/design/src/suggest.test.ts`, `packages/design/src/extract.test.ts`

**Interfaces:**
- `suggestPreset(prompt: string): StylePresetId` — lowercase the prompt, split on non-letters, count keyword hits per preset, return the preset with the most hits. Ties go to the earlier preset in `SUGGEST_ORDER = ['luxury', 'tech', 'playful', 'organic', 'editorial', 'brutal', 'warm', 'corporate', 'bold', 'midnight', 'retro']`. No hits → `'clean'`. Keywords:

| preset | keywords |
|---|---|
| `luxury` | luxury, jewelry, jewellery, spa, boutique, wedding, fashion, salon, premium, perfume, watch, villa |
| `tech` | saas, app, software, ai, startup, api, developer, crypto, tech, platform, dashboard, cloud |
| `playful` | kids, toy, toys, game, party, pet, pets, candy, fun, daycare, birthday |
| `organic` | farm, organic, garden, yoga, wellness, plant, plants, eco, vegan, florist, herbal |
| `editorial` | blog, magazine, news, writer, author, journal, portfolio, photographer, newsletter, podcast |
| `brutal` | agency, studio, art, gallery, music, band, streetwear, zine, designer |
| `warm` | bakery, cafe, coffee, restaurant, food, home, family, bnb, kitchen, catering, pizza |
| `corporate` | law, lawyer, attorney, accounting, consulting, insurance, finance, clinic, dentist, dental, realty, construction |
| `bold` | gym, fitness, sports, event, festival, launch, sale, crossfit, boxing |
| `midnight` | night, club, bar, gaming, cinema, nightclub, lounge, esports |
| `retro` | vintage, retro, diner, barber, barbershop, vinyl, arcade, classic |

- `extractPalette(pixels: Uint8ClampedArray): string[]` — RGBA input, up to 5 hex colors out, most common first:
  1. Sample every `max(1, floor(n / 4096))`-th pixel. Skip pixels with alpha < 128.
  2. Drop near-white (HSL lightness > 0.95) and near-black (< 0.05) pixels, unless that leaves nothing.
  3. k-means with k = min(5, distinct colors). Start points: the most common sampled color, then each next start is the sample farthest from all chosen ones. 8 iterations.
  4. Sort clusters by size, return their centers as hex, drop clusters under 3% of samples.

- [ ] **Step 1: Write the failing tests**

```ts
// packages/design/src/suggest.test.ts
import { describe, it, expect } from 'vitest';
import { suggestPreset } from './index';

describe('suggestPreset', () => {
  it.each([
    ['A website for my bakery in Austin', 'warm'],
    ['Landing page for an AI SaaS startup', 'tech'],
    ['Wedding planner and luxury events', 'luxury'],
    ['Portfolio for a wedding photographer', 'editorial'], // editorial 2 hits beat luxury 1
    ['Personal injury lawyer in Dallas', 'corporate'],
    ['Kids birthday party venue', 'playful'],
    ['Make me a page', 'clean'],
    ['', 'clean'],
  ])('%s -> %s', (prompt, expected) => {
    expect(suggestPreset(prompt)).toBe(expected);
  });
});
```

```ts
// packages/design/src/extract.test.ts
import { describe, it, expect } from 'vitest';
import { extractPalette, contrastRatio } from './index';

const image = (parts: [number, number, number, number][]) => {
  const total = parts.reduce((s, p) => s + p[3], 0); const px = new Uint8ClampedArray(total * 4); let i = 0;
  for (const [r, g, b, count] of parts) for (let k = 0; k < count; k++) { px.set([r, g, b, 255], i); i += 4; }
  return px;
};

describe('extractPalette', () => {
  it('finds the main brand colors and skips white background', () => {
    const colors = extractPalette(image([[255, 255, 255, 6000], [37, 99, 235, 3000], [250, 204, 21, 800]]));
    expect(colors.length).toBeGreaterThanOrEqual(2);
    expect(contrastRatio(colors[0], '#2563eb')).toBeLessThan(1.1);
    expect(contrastRatio(colors[1], '#facc15')).toBeLessThan(1.1);
  });
  it('skips transparent pixels', () => {
    const px = image([[220, 38, 38, 500]]); const clear = new Uint8ClampedArray(4000 * 4); // all alpha 0
    const both = new Uint8ClampedArray(px.length + clear.length); both.set(px); both.set(clear, px.length);
    expect(extractPalette(both)).toHaveLength(1);
  });
  it('returns black for an all-black logo', () => { expect(extractPalette(image([[0, 0, 0, 100]]))).toEqual(['#000000']); });
  it('returns nothing for a fully transparent image', () => { expect(extractPalette(new Uint8ClampedArray(400))).toEqual([]); });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/design test -- suggest extract`
Expected: FAIL, functions not exported.

- [ ] **Step 3: Implement `suggest.ts` and `extract.ts`** as described. Keep `extract.ts` free of DOM types so it runs in Node tests and in the browser.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/design test -- suggest extract`
Expected: PASS (8 + 4 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/design
git commit -m "design: add preset suggestion and logo color extraction"
```

---

### Task 8: `tokensToCss`, `sanitizeSvg`, `applyBrand` and `readBrand`

**Files:**
- Create: `packages/design/src/css.ts`, `packages/design/src/svg.ts`, `packages/design/src/sources.ts`, `packages/design/src/brand.ts`
- Modify: `packages/design/src/index.ts`
- Test: `packages/design/src/brand.test.ts`, `packages/design/src/svg.test.ts`

**Interfaces (spec 26.3, spec 24 Phase 1.5):**
- `tokensToCss(tokens: DesignTokens): string` — the full text of `src/theme.css`:
  - Line 1: `/* vb-tokens <JSON of tokens> */`. `readBrand` parses this line. Line 2: `/* Made by VirtuosoBuild from your brand. Change it in the Brand tab. */`.
  - `:root { … }` with `--background`, `--foreground`, `--primary`, `--primary-foreground` (`readableOn(primary)`), `--secondary`, `--secondary-foreground`, `--accent`, `--accent-foreground`, `--muted`, `--muted-foreground`, `--card`, `--card-foreground`, `--popover`, `--popover-foreground`, `--border`, `--input`, `--ring`, `--destructive` (`#dc2626`), `--destructive-foreground` (`#ffffff`), `--radius`, `--vb-button-radius`, `--vb-shadow`, `--vb-section-y`, `--vb-font-heading`, `--vb-font-body`, `--vb-heading-transform`, `--vb-heading-tracking`.
  - `.dark { … }` with the same color variables from `darkPalette`.
  - `--muted-foreground` = `mixHex(foreground, background, 0.35)`, stepped back toward `foreground` by 0.05 until it has AA on `background`. `--border` and `--input` = `mixHex(foreground, background, 0.85)`. `--card` and `--popover` = `background`. `--ring` = `primary`.
  - Radius: none `0`, sm `0.25rem`, md `0.5rem`, lg `1rem`, full `1.5rem`. `--vb-button-radius` is `9999px` for `pill` or `full`, else `var(--radius)`.
  - Shadow: none `none`; soft `0 1px 2px rgb(0 0 0 / 0.06), 0 8px 24px rgb(0 0 0 / 0.08)`; hard `4px 4px 0 0 var(--foreground)`.
  - Density (`--vb-section-y`): compact `3rem`, normal `5rem`, airy `7.5rem`.
  - Fonts: `fontStack(heading)`, `fontStack(body)`. Headings: `upper` → `uppercase` and `0.04em`; `normal` → `none` and `normal`.
  - `outline` buttons add: `[data-slot="button"][data-variant="default"] { background: transparent; color: var(--primary); border: 2px solid var(--primary); }` and a hover rule that fills with `--primary`.
- `sanitizeSvg(svg: string): string | null` — `null` when the text has `<script`, `<foreignObject`, any `on…=` attribute, `javascript:`, `<iframe`, `<embed`, `<object`, an `href`/`xlink:href` that does not start with `#`, `<!ENTITY`, or `<!DOCTYPE`, or when it does not start (after an optional `<?xml …?>` and whitespace) with `<svg`. Otherwise returns the trimmed text.
- `LOGO_COMPONENT_SOURCE: string` and `INDEX_CSS_BRAND_BLOCK: string` in `sources.ts` — the exact text of `src/components/brand/Logo.tsx` and of the brand part of `src/index.css` (everything after the two `@import` lines). The template (Task 10) uses the same strings, and a template test checks they match.
- `applyBrand(files: FileMap, brand: BrandInput): FileMap` — returns a new map:
  1. `brandInputSchema.parse(brand)`; both font families must be in `FONT_FAMILIES` (else `Error('unknown font: …')`).
  2. `src/theme.css` = `tokensToCss(brand.tokens)`.
  3. `index.html`: replace the text between `<!-- vb-fonts -->` and `<!-- /vb-fonts -->` with `fontLinks`; if the markers are missing, insert `<!-- vb-fonts -->…<!-- /vb-fonts -->` before `</head>`.
  4. Delete every `public/logo.{svg,png,webp}`. For `svg`: decode, `sanitizeSvg`, throw `Error('This SVG file is not allowed.')` on `null`, write the text to `public/logo.svg`. For `png`/`webp`: check the magic bytes (PNG `89 50 4E 47`, WebP `RIFF....WEBP`), else throw `Error('This image file is not a real PNG or WebP.')`; write the `base64:` content as-is.
  5. `vb.config.json`: set `brand = { name, presetId, logo: '/logo.<ext>' | null }`, keep every other key. A missing or broken config starts from `{}`.
  6. Upgrade path for Phase 1 projects: if `src/index.css` lacks `@import "./theme.css";`, insert it after `@import "tailwindcss";` and append `INDEX_CSS_BRAND_BLOCK`. If `src/components/brand/Logo.tsx` is missing, add `LOGO_COMPONENT_SOURCE`.
  7. Throws `Error('Logo files must be 700 KB or smaller.')` when the logo content is 1,000,000 characters or longer. (The full project check, `checkFileSizes`, runs on the server before saving.)
- `readBrand(files: FileMap): BrandInput | null` — `null` when `src/theme.css` is missing or its first line is not a valid `vb-tokens` comment. Name and preset come from `vb.config.json.brand` (name falls back to `vb.config.json.name`, then `'My site'`; preset falls back to `'clean'`). Logo: the file at `public/logo.*` named by `brand.logo`; SVG text is encoded back to `base64:`. Missing logo file → `{ kind: 'text' }`.

- [ ] **Step 1: Write the failing tests**

```ts
// packages/design/src/svg.test.ts
import { describe, it, expect } from 'vitest';
import { sanitizeSvg } from './index';

describe('sanitizeSvg', () => {
  it('keeps a plain logo', () => {
    expect(sanitizeSvg('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"><circle r="4" fill="#f00"/><use href="#a"/></svg>')).toMatch(/^<\?xml/);
  });
  it.each([
    '<svg><script>alert(1)</script></svg>',
    '<svg onload="alert(1)"></svg>',
    '<svg><a href="javascript:alert(1)">x</a></svg>',
    '<svg><foreignObject><div/></foreignObject></svg>',
    '<svg><image href="https://evil.example/x.png"/></svg>',
    '<svg><image xlink:href="data:text/html,x"/></svg>',
    '<!DOCTYPE svg [<!ENTITY x "y">]><svg/>',
    '<html><svg/></html>',
  ])('refuses %s', (svg) => { expect(sanitizeSvg(svg)).toBeNull(); });
});
```

```ts
// packages/design/src/brand.test.ts
import { describe, it, expect } from 'vitest';
import type { BrandInput } from '@vb/shared';
import { applyBrand, readBrand, tokensToCss, STYLE_PRESETS, contrastRatio, LOGO_COMPONENT_SOURCE, INDEX_CSS_BRAND_BLOCK } from './index';

// A small stand-in for the template, so @vb/design does not depend on @vb/template.
const TEMPLATE_FILES: Record<string, string> = {
  'index.html': '<!doctype html><html><head><title>x</title><!-- vb-fonts --><!-- /vb-fonts --></head><body><div id="root"></div></body></html>',
  'vb.config.json': '{"name":"x","routes":["/"]}',
  'src/index.css': `@import "tailwindcss";\n@import "./theme.css";\n\n${INDEX_CSS_BRAND_BLOCK}`,
  'src/components/brand/Logo.tsx': LOGO_COMPONENT_SOURCE,
};

const PNG = 'base64:iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const brand = (over: Partial<BrandInput> = {}): BrandInput => ({ name: 'Ace Bakery', presetId: 'warm', tokens: STYLE_PRESETS.warm.tokens, logo: { kind: 'text' }, ...over });

describe('tokensToCss', () => {
  it('writes the tokens header, light and dark variables', () => {
    const css = tokensToCss(STYLE_PRESETS.clean.tokens);
    expect(css.split('\n')[0]).toMatch(/^\/\* vb-tokens \{.*\} \*\/$/);
    expect(css).toContain('--primary: #2563eb;'); expect(css).toContain('--primary-foreground: #ffffff;');
    expect(css).toMatch(/\.dark \{[^}]*--primary: #60a5fa;/);
    expect(css).toContain("--vb-font-heading: 'Inter', ui-sans-serif");
  });
  it('keeps muted text readable', () => {
    const css = tokensToCss(STYLE_PRESETS.luxury.tokens);
    const muted = css.match(/--muted-foreground: (#[0-9a-f]{6});/)![1];
    expect(contrastRatio(muted, STYLE_PRESETS.luxury.tokens.palette.background)).toBeGreaterThanOrEqual(4.5);
  });
  it('adds outline button rules only for outline presets', () => {
    expect(tokensToCss(STYLE_PRESETS.luxury.tokens)).toContain('[data-slot="button"][data-variant="default"]');
    expect(tokensToCss(STYLE_PRESETS.clean.tokens)).not.toContain('[data-slot="button"]');
  });
});

describe('applyBrand and readBrand', () => {
  it('round-trips a brand with a PNG logo', () => {
    const files = applyBrand(TEMPLATE_FILES, brand({ logo: { kind: 'png', content: PNG } }));
    expect(files['public/logo.png']).toBe(PNG);
    expect(JSON.parse(files['vb.config.json']).brand).toEqual({ name: 'Ace Bakery', presetId: 'warm', logo: '/logo.png' });
    expect(files['index.html']).toContain('family=Fraunces');
    expect(readBrand(files)).toEqual(brand({ logo: { kind: 'png', content: PNG } }));
  });
  it('swaps the logo kind and removes the old file', () => {
    const a = applyBrand(TEMPLATE_FILES, brand({ logo: { kind: 'png', content: PNG } }));
    const svg = `base64:${btoa('<svg xmlns="http://www.w3.org/2000/svg"/>')}`;
    const b = applyBrand(a, brand({ logo: { kind: 'svg', content: svg } }));
    expect(b['public/logo.png']).toBeUndefined(); expect(b['public/logo.svg']).toBe('<svg xmlns="http://www.w3.org/2000/svg"/>');
    expect(readBrand(b)?.logo).toEqual({ kind: 'svg', content: svg });
  });
  it('refuses fake PNG bytes and unsafe SVG', () => {
    expect(() => applyBrand(TEMPLATE_FILES, brand({ logo: { kind: 'png', content: 'base64:AAAA' } }))).toThrow(/not a real PNG/);
    expect(() => applyBrand(TEMPLATE_FILES, brand({ logo: { kind: 'svg', content: `base64:${btoa('<svg onload="x()"/>')}` } }))).toThrow(/not allowed/);
  });
  it('keeps other config keys', () => {
    const files = { ...TEMPLATE_FILES, 'vb.config.json': JSON.stringify({ name: 'x', routes: ['/', '/about'], meta: { title: 'T' } }) };
    const cfg = JSON.parse(applyBrand(files, brand())['vb.config.json']);
    expect(cfg.routes).toEqual(['/', '/about']); expect(cfg.meta.title).toBe('T');
  });
  it('upgrades a project without brand files', () => {
    const old = { ...TEMPLATE_FILES, 'src/index.css': '@import "tailwindcss";\n\nbody { margin: 0 }\n', 'index.html': '<html><head><title>x</title></head><body><div id="root"></div></body></html>' };
    delete (old as Record<string, string>)['src/theme.css']; delete (old as Record<string, string>)['src/components/brand/Logo.tsx'];
    expect(readBrand(old)).toBeNull();
    const up = applyBrand(old, brand());
    expect(up['src/index.css']).toMatch(/@import "tailwindcss";\n@import "\.\/theme\.css";/);
    expect(up['src/index.css']).toContain('body { margin: 0 }'); expect(up['src/index.css']).toContain('@theme inline');
    expect(up['src/components/brand/Logo.tsx']).toBe(LOGO_COMPONENT_SOURCE);
    expect(up['index.html']).toMatch(/<!-- vb-fonts -->.*<!-- \/vb-fonts --><\/head>/s);
    expect(readBrand(up)?.name).toBe('Ace Bakery');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/design test -- brand svg`
Expected: FAIL, `applyBrand` not exported.

- [ ] **Step 3: Implement `css.ts`, `svg.ts`, `sources.ts`, `brand.ts`**

```ts
// packages/design/src/brand.ts (core)
import { brandInputSchema, type BrandInput } from '@vb/shared';
import { tokensToCss } from './css';
import { fontLinks, FONT_FAMILIES } from './fonts';
import { sanitizeSvg } from './svg';
import { LOGO_COMPONENT_SOURCE, INDEX_CSS_BRAND_BLOCK } from './sources';

type FileMap = Record<string, string>;
const LOGO_PATHS = ['public/logo.svg', 'public/logo.png', 'public/logo.webp'] as const;
const FONT_BLOCK = /<!-- vb-fonts -->[\s\S]*?<!-- \/vb-fonts -->/;
const b64ToBytes = (c: string) => Uint8Array.from(atob(c.slice('base64:'.length)), (ch) => ch.charCodeAt(0));
const isPng = (b: Uint8Array) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
const isWebp = (b: Uint8Array) => String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP';

export function applyBrand(files: FileMap, input: BrandInput): FileMap {
  const brand = brandInputSchema.parse(input);
  for (const f of [brand.tokens.fonts.heading, brand.tokens.fonts.body]) if (!FONT_FAMILIES[f]) throw new Error(`unknown font: ${f}`);
  const out: FileMap = { ...files };
  out['src/theme.css'] = tokensToCss(brand.tokens);

  const block = `<!-- vb-fonts -->${fontLinks(brand.tokens.fonts)}<!-- /vb-fonts -->`;
  const html = out['index.html'] ?? '<!doctype html><html><head></head><body><div id="root"></div></body></html>';
  out['index.html'] = FONT_BLOCK.test(html) ? html.replace(FONT_BLOCK, block) : html.replace('</head>', `${block}</head>`);

  for (const p of LOGO_PATHS) delete out[p];
  let logoUrl: string | null = null;
  if (brand.logo.kind === 'svg') {
    const clean = sanitizeSvg(new TextDecoder().decode(b64ToBytes(brand.logo.content)));
    if (clean === null) throw new Error('This SVG file is not allowed.');
    out['public/logo.svg'] = clean; logoUrl = '/logo.svg';
  } else if (brand.logo.kind !== 'text') {
    if (brand.logo.content.length >= 1_000_000) throw new Error('Logo files must be 700 KB or smaller.');
    const bytes = b64ToBytes(brand.logo.content);
    if (!(brand.logo.kind === 'png' ? isPng(bytes) : isWebp(bytes))) throw new Error('This image file is not a real PNG or WebP.');
    out[`public/logo.${brand.logo.kind}`] = brand.logo.content; logoUrl = `/logo.${brand.logo.kind}`;
  }

  let cfg: Record<string, unknown> = {};
  try { const parsed = JSON.parse(out['vb.config.json'] ?? '{}'); if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) cfg = parsed; } catch { /* start fresh */ }
  out['vb.config.json'] = `${JSON.stringify({ ...cfg, brand: { name: brand.name, presetId: brand.presetId, logo: logoUrl } }, null, 2)}\n`;

  const css = out['src/index.css'] ?? '@import "tailwindcss";\n';
  if (!css.includes('@import "./theme.css";')) {
    const withImport = css.includes('@import "tailwindcss";') ? css.replace('@import "tailwindcss";', '@import "tailwindcss";\n@import "./theme.css";') : `@import "tailwindcss";\n@import "./theme.css";\n${css}`;
    out['src/index.css'] = `${withImport.trimEnd()}\n\n${INDEX_CSS_BRAND_BLOCK}`;
  }
  out['src/components/brand/Logo.tsx'] ??= LOGO_COMPONENT_SOURCE;
  return out;
}
```

`@vb/design` keeps its own `FileMap` alias (`Record<string, string>`), the same shape as `@vb/project-fs`'s, so it stays free of database code.

`readBrand`: split the first line of `src/theme.css`, `JSON.parse` the part between `vb-tokens ` and ` */`, and run `designTokensSchema.safeParse`; return `null` on any failure.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/design test -- brand svg`
Expected: PASS (9 + 3 + 5 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/design
git commit -m "design: add theme css writer, svg sanitizer, applyBrand and readBrand"
```

---

### Task 9: `checkDesignRules`

**Files:**
- Create: `packages/design/src/rules.ts`
- Modify: `packages/design/src/index.ts`
- Test: `packages/design/src/rules.test.ts`

**Interfaces:**
- `checkDesignRules(files: FileMap): DesignWarning[]` — scans text files under `src/` ending in `.tsx`, `.ts`, `.jsx`, `.js`, `.css`, except `src/theme.css` and `src/components/ui/**`. At most 50 warnings, in path then line order.
  - `raw_color`: a hex color (`#` + 3, 4, 6 or 8 hex digits, not followed by a letter, digit, `_` or `-`) unless the 8 characters before it contain `href=`, `to=`, `id=` or `#` sits inside a URL path; or a call to `rgb(`, `rgba(`, `hsl(`, `hsla(`, `oklch(`, `oklab(`.
  - `arbitrary_color`: a class like `bg-[#…]`, `text-[rgb(…)]`, `border-[color:…]`, or a Tailwind default palette class (`bg|text|border|ring|fill|stroke|from|via|to|outline|decoration|divide|placeholder|caret|accent|shadow` `-` `slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose` `-` `50..950`, optional `/opacity`).
  - `inline_font`: `fontFamily` in a style object, a `font-[` arbitrary class, or `font-family:` in a `.css` file.
  - `missing_alt`: a JSX `<img` tag (may span lines) with no `alt` attribute.
  - `text` is the matched text, cut to 60 characters.

- [ ] **Step 1: Write the failing test**

```ts
// packages/design/src/rules.test.ts
import { describe, it, expect } from 'vitest';
import { checkDesignRules } from './index';

const run = (src: string, path = 'src/pages/Home.tsx') => checkDesignRules({ [path]: src }).map((w) => `${w.line}:${w.rule}:${w.text}`);

describe('checkDesignRules', () => {
  it('flags raw colors with line numbers', () => {
    expect(run('const a = 1;\n<div style={{ color: "#ff0000" }} />\n<p style={{ background: "rgb(0 0 0)" }} />')).toEqual(['2:raw_color:#ff0000', '3:raw_color:rgb(']);
  });
  it('does not flag anchors, ids or token classes', () => {
    expect(run('<a href="#add">Add</a><Link to="#faces" /><div id="#cafe" className="bg-primary text-foreground border-border" />')).toEqual([]);
  });
  it('flags arbitrary and default palette color classes', () => {
    expect(run('<div className="bg-[#123456] text-blue-500 hover:bg-rose-600/80 bg-white" />')).toEqual([
      '1:arbitrary_color:bg-[#123456]', '1:arbitrary_color:text-blue-500', '1:arbitrary_color:bg-rose-600/80',
    ]);
  });
  it('flags inline fonts and images without alt', () => {
    expect(run('<p style={{ fontFamily: "Arial" }} className="font-[Comic]" />\n<img\n  src="/a.png"\n/>\n<img src="/b.png" alt="" />')).toEqual([
      '1:inline_font:fontFamily', '1:inline_font:font-[', '2:missing_alt:<img',
    ]);
  });
  it('skips theme.css, ui components and non-source files', () => {
    expect(checkDesignRules({ 'src/theme.css': ':root{--p:#fff}', 'src/components/ui/button.tsx': 'bg-[#000]', 'public/x.svg': '#fff', 'src/a.css': 'a{color:#fff}' })
      .map((w) => w.path)).toEqual(['src/a.css']);
  });
  it('caps the list at 50', () => { expect(checkDesignRules({ 'src/a.tsx': '"#ffffff"\n'.repeat(80) })).toHaveLength(50); });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/design test -- rules`
Expected: FAIL, `checkDesignRules` not exported.

- [ ] **Step 3: Implement `rules.ts`** with one regex per rule, run per line for `raw_color`, `arbitrary_color`, `inline_font`, and over the whole file for `missing_alt` (compute the line from the match index). Re-export `DesignWarning` from `@vb/shared`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/design test -- rules`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/design
git commit -m "design: add design rule checks for generated code"
```

---

### Task 10: Template on brand tokens

**Files:**
- Create: `packages/template/files/src/theme.css` (written by the generator from the `clean` preset)
- Create: `packages/template/files/src/components/brand/Logo.tsx`
- Modify: `packages/template/files/src/index.css`, `packages/template/files/index.html`, `packages/template/files/vb.config.json`, `packages/template/files/src/components/ui/*.tsx` (only where they use non-token colors), `packages/template/files/src/pages/Home.tsx`
- Modify: `packages/template/scripts/gen-files.ts`, `packages/template/package.json` (dep `@vb/design`)
- Test: `packages/template/src/template.test.ts` (add cases)

**Interfaces:**
- `src/index.css` is exactly:

```css
@import "tailwindcss";
@import "./theme.css";

@custom-variant dark (&:where(.dark, .dark *));

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --color-destructive: var(--destructive);
  --color-destructive-foreground: var(--destructive-foreground);
  --radius-brand: var(--radius);
  --radius-button: var(--vb-button-radius);
  --shadow-brand: var(--vb-shadow);
  --font-heading: var(--vb-font-heading);
  --font-body: var(--vb-font-body);
  --spacing-section: var(--vb-section-y);
}

@layer base {
  * { border-color: var(--border); }
  body { background: var(--background); color: var(--foreground); font-family: var(--vb-font-body); }
  h1, h2, h3, h4 { font-family: var(--vb-font-heading); text-transform: var(--vb-heading-transform); letter-spacing: var(--vb-heading-tracking); }
}
```

  The part after the two `@import` lines equals `INDEX_CSS_BRAND_BLOCK`.
- `index.html` has `<!-- vb-fonts --><!-- /vb-fonts -->` in `<head>`; the generator fills it with `fontLinks` for `clean`.
- `vb.config.json` adds `"brand": { "name": "My site", "presetId": "clean", "logo": null }`.
- `Logo.tsx` equals `LOGO_COMPONENT_SOURCE`:

```tsx
import config from '../../../vb.config.json';
import { cn } from '@/lib/utils';

type BrandConfig = { name?: string; logo?: string | null };
const brand: BrandConfig = (config as { brand?: BrandConfig }).brand ?? {};

export function Logo({ className, size = 32 }: { className?: string; size?: number }) {
  const name = brand.name ?? 'My site';
  if (brand.logo) {
    return <img src={brand.logo} alt={name} style={{ height: size, width: 'auto' }} className={cn('block', className)} />;
  }
  return <span className={cn('font-heading text-xl font-bold tracking-tight text-foreground', className)}>{name}</span>;
}
```

- `button.tsx` sets `data-slot="button"` and `data-variant={variant ?? 'default'}` on the element and uses `rounded-button` in place of `rounded-md`. All ui components keep shadcn's token classes (`bg-primary`, `text-muted-foreground`, …); replace any leftover default palette class with a token class.
- `Home.tsx` uses `Navbar`, `Hero` and `Footer` from Task 11, so a fresh project shows the brand right away (the e2e text "Hello from VirtuosoBuild" stays as the hero title).
- The generator (`gen-files.ts`) writes `src/theme.css` = `tokensToCss(STYLE_PRESETS.clean.tokens)` and the font block before it serializes `files/` into `generated-files.ts`. `gen:check` fails when they differ.

- [ ] **Step 1: Write the failing test**

```ts
// packages/template/src/template.test.ts — add
import { readBrand, checkDesignRules, LOGO_COMPONENT_SOURCE, INDEX_CSS_BRAND_BLOCK, STYLE_PRESETS } from '@vb/design';

describe('template brand', () => {
  it('ships the clean brand', () => {
    expect(readBrand(TEMPLATE_FILES)).toEqual({ name: 'My site', presetId: 'clean', tokens: STYLE_PRESETS.clean.tokens, logo: { kind: 'text' } });
    expect(TEMPLATE_FILES['index.html']).toMatch(/<!-- vb-fonts -->.*fonts\.googleapis\.com.*<!-- \/vb-fonts -->/s);
  });
  it('keeps shared sources in sync', () => {
    expect(TEMPLATE_FILES['src/components/brand/Logo.tsx']).toBe(LOGO_COMPONENT_SOURCE);
    expect(TEMPLATE_FILES['src/index.css']).toBe(`@import "tailwindcss";\n@import "./theme.css";\n\n${INDEX_CSS_BRAND_BLOCK}`);
  });
  it('has no design warnings in the starter files', () => {
    expect(checkDesignRules(TEMPLATE_FILES)).toEqual([]);
  });
  it('button carries slot and variant data attributes', () => {
    expect(TEMPLATE_FILES['src/components/ui/button.tsx']).toContain('data-slot="button"');
    expect(TEMPLATE_FILES['src/components/ui/button.tsx']).toContain('rounded-button');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/template test`
Expected: FAIL, no `src/theme.css` in `TEMPLATE_FILES`.

- [ ] **Step 3: Implement** the files above, then run `pnpm --filter @vb/template gen`. Update the P1 template test that checks `src/index.css` contains `@import "tailwindcss"` (still true).

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/template test && pnpm --filter @vb/template gen:check && pnpm --filter @vb/bundler test`
Expected: PASS (template +4; bundler tests still pass with the new files).

- [ ] **Step 5: Commit**

```bash
git add packages/template
git commit -m "template: put the starter project on brand tokens with a Logo component"
```

---

### Task 11: Section library

**Files:**
- Create: `packages/template/files/src/components/sections/{Navbar,Hero,LogoCloud,Features,Stats,Testimonials,Pricing,FAQ,CTA,Contact,Footer}.tsx`
- Create: `packages/template/files/src/components/sections/index.ts`
- Test: `packages/template/src/sections.test.ts`

**Interfaces:**
- Every section is a named export with typed props, uses only token classes, wraps its content in `<section className="py-section">` (except `Navbar` and `Footer`), and has sensible defaults so `<Hero />` renders something real.

| Component | Props |
|---|---|
| `Navbar` | `links?: { label: string; href: string }[]`, `cta?: { label: string; href: string }` |
| `Hero` | `title: string`, `subtitle?: string`, `primaryCta?`, `secondaryCta?` (`{ label; href }`), `image?: { src: string; alt: string }`, `variant?: 'centered' \| 'split' \| 'image'` |
| `LogoCloud` | `title?: string`, `logos: { name: string; src?: string }[]` |
| `Features` | `title: string`, `subtitle?: string`, `items: { icon?: LucideIcon; title: string; text: string }[]`, `variant?: 'grid' \| 'alternating'` |
| `Stats` | `items: { value: string; label: string }[]` |
| `Testimonials` | `title?: string`, `items: { quote: string; name: string; role?: string; avatar?: string }[]` |
| `Pricing` | `title: string`, `plans: { name: string; price: string; period?: string; features: string[]; cta: { label; href }; featured?: boolean }[]` |
| `FAQ` | `title?: string`, `items: { q: string; a: string }[]` |
| `CTA` | `title: string`, `text?: string`, `cta: { label; href }` |
| `Contact` | `title?: string`, `email?: string`, `phone?: string`, `address?: string`, `showForm?: boolean` (form posts nowhere until Phase 4; it shows a thank-you toast) |
| `Footer` | `links?: { label; href }[]`, `note?: string` |

Example, `Hero.tsx`:

```tsx
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type Cta = { label: string; href: string };
export type HeroProps = {
  title: string; subtitle?: string; primaryCta?: Cta; secondaryCta?: Cta;
  image?: { src: string; alt: string }; variant?: 'centered' | 'split' | 'image';
};

export function Hero({ title, subtitle, primaryCta, secondaryCta, image, variant = 'centered' }: HeroProps) {
  const ctas = (
    <div className={cn('mt-8 flex flex-wrap gap-3', variant === 'centered' && 'justify-center')}>
      {primaryCta && <Button asChild size="lg"><a href={primaryCta.href}>{primaryCta.label}</a></Button>}
      {secondaryCta && <Button asChild size="lg" variant="outline"><a href={secondaryCta.href}>{secondaryCta.label}</a></Button>}
    </div>
  );
  if (variant === 'image' && image) {
    return (
      <section className="relative isolate overflow-hidden py-section">
        <img src={image.src} alt={image.alt} className="absolute inset-0 -z-10 size-full object-cover opacity-30" />
        <div className="mx-auto max-w-3xl px-6 text-center">
          <h1 className="text-4xl font-bold sm:text-6xl">{title}</h1>
          {subtitle && <p className="mt-6 text-lg text-muted-foreground">{subtitle}</p>}
          {ctas}
        </div>
      </section>
    );
  }
  return (
    <section className="py-section">
      <div className={cn('mx-auto max-w-6xl px-6', variant === 'split' ? 'grid items-center gap-12 md:grid-cols-2' : 'max-w-3xl text-center')}>
        <div>
          <h1 className="text-4xl font-bold sm:text-6xl">{title}</h1>
          {subtitle && <p className="mt-6 text-lg text-muted-foreground">{subtitle}</p>}
          {ctas}
        </div>
        {variant === 'split' && image && <img src={image.src} alt={image.alt} className="w-full rounded-brand shadow-brand" />}
      </div>
    </section>
  );
}
```

`Navbar` shows `<Logo />`, links, the CTA button, and a `Sheet` menu under `md`. `Footer` shows `<Logo />`, links and `© <year> <brand name>`. `index.ts` re-exports all 11.

- [ ] **Step 1: Write the failing test**

```ts
// packages/template/src/sections.test.ts
import { describe, it, expect } from 'vitest';
import * as esbuild from 'esbuild';
import { createBundler, previewCompileCss } from '@vb/bundler';
import { checkDesignRules } from '@vb/design';
import { TEMPLATE_FILES } from './index';

const NAMES = ['Navbar', 'Hero', 'LogoCloud', 'Features', 'Stats', 'Testimonials', 'Pricing', 'FAQ', 'CTA', 'Contact', 'Footer'];

describe('section library', () => {
  it('ships all 11 sections with no design warnings', () => {
    for (const n of NAMES) expect(TEMPLATE_FILES[`src/components/sections/${n}.tsx`], n).toBeTypeOf('string');
    expect(checkDesignRules(TEMPLATE_FILES)).toEqual([]);
  });
  it('bundles a page that uses every section', async () => {
    const page = `import { ${NAMES.join(', ')} } from '@/components/sections';
export default function Home() { return (<>
  <Navbar /><Hero title="T" variant="split" image={{ src: '/a.png', alt: 'a' }} /><LogoCloud logos={[{ name: 'A' }]} />
  <Features title="F" items={[{ title: 'a', text: 'b' }]} /><Stats items={[{ value: '1', label: 'x' }]} />
  <Testimonials items={[{ quote: 'q', name: 'n' }]} /><Pricing title="P" plans={[{ name: 'Basic', price: '$9', features: ['a'], cta: { label: 'Buy', href: '#' } }]} />
  <FAQ items={[{ q: 'q', a: 'a' }]} /><CTA title="C" cta={{ label: 'Go', href: '#' }} /><Contact email="a@b.co" /><Footer />
</>) }`;
    const bundler = createBundler(esbuild, { compileCss: previewCompileCss });
    const out = await bundler.bundle({ files: { ...TEMPLATE_FILES, 'src/pages/Home.tsx': page }, mode: 'preview', defines: { __VB_APP_ID__: '"p"', __VB_DATA_URL__: '"d"' } });
    expect(out.errors).toEqual([]); expect(out.ok).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/template test -- sections`
Expected: FAIL, section files missing.

- [ ] **Step 3: Implement the 11 sections**, run `pnpm --filter @vb/template gen`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/template test -- sections`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/template
git commit -m "template: add the brand-aware section library"
```

---

### Task 12: `brand_kits`, `agent_runs.design_warnings` and `seedBrandKit`

**Files:**
- Create: `packages/db/src/schema/brand.ts`
- Modify: `packages/db/src/schema/agent.ts`, `packages/db/src/schema/index.ts`, `packages/db/src/testing.ts`
- Create: `packages/db/drizzle/<next>_brand.sql` (generated)
- Test: `packages/db/src/schema/brand.test.ts`

**Interfaces:**
- `brandKits` exactly as spec 26.6: `id`, `workspaceId → workspaces.id`, `projectId → projects.id null`, `name text not null`, `presetId text not null`, `tokens jsonb not null` (`$type<DesignTokens>()`), `logoKind text not null default 'text'`, `logoBlobHash text null → file_blobs.hash`, `voice text not null default ''`, `status text not null default 'ready'`, `updatedAt`, `createdAt`. Index (`workspace_id`, `updated_at desc`).
- `agentRuns.designWarnings jsonb null` (`$type<DesignWarning[]>()`).
- `seedBrandKit(db, opts: { workspaceId: string; tokens: DesignTokens; projectId?: string | null; presetId?: StylePresetId; name?: string }): Promise<{ brandKitId: string }>` — `presetId` defaults to `'clean'`, `name` to `'Test brand'`. `@vb/db` must not import `@vb/design`, so callers pass `tokens` (tests get them from `STYLE_PRESETS`; `@vb/db` adds `@vb/design` as a dev dependency for its own tests only).

- [ ] **Step 1: Write the failing test**

```ts
// packages/db/src/schema/brand.test.ts
import { describe, it, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, schema } from '../index';
import { STYLE_PRESETS } from '@vb/design';
import { seedWorkspace, seedBrandKit, seedProjectWithVersion } from '../testing';

describe('brand schema', () => {
  it('stores a workspace brand kit with defaults', async () => {
    const db = await createTestDb(); const { workspaceId } = await seedWorkspace(db);
    const { brandKitId } = await seedBrandKit(db, { workspaceId, name: 'Ace', presetId: 'warm', tokens: STYLE_PRESETS.warm.tokens });
    const [k] = await db.select().from(schema.brandKits).where(eq(schema.brandKits.id, brandKitId));
    expect(k).toMatchObject({ name: 'Ace', presetId: 'warm', projectId: null, logoKind: 'text', voice: '', status: 'ready' });
  });
  it('keeps design warnings on a run', async () => {
    const db = await createTestDb(); const s = await seedProjectWithVersion(db);
    const msg = 'm1';
    await db.insert(schema.chatMessages).values({ id: msg, projectId: s.projectId, role: 'user', text: 'x' });
    await db.insert(schema.agentRuns).values({ id: 'r1', projectId: s.projectId, workspaceId: s.workspaceId, userMessageId: msg, modelTier: 'fast', model: 'claude-haiku-5-5', status: 'done', creditsCharged: 0, startedAt: new Date(),
      designWarnings: [{ path: 'src/a.tsx', line: 1, rule: 'raw_color', text: '#fff' }] });
    const [r] = await db.select().from(schema.agentRuns);
    expect(r.designWarnings).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/db test -- brand`
Expected: FAIL, `schema.brandKits` undefined.

- [ ] **Step 3: Implement** the table, the column, the helper, then `pnpm --filter @vb/db generate`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/db test -- brand`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/db
git commit -m "db: add brand kits and run design warnings"
```

---

### Task 13: Brand server logic and routes

**Files:**
- Create: `apps/web/src/server/brand.ts`
- Create: `apps/web/src/features/brand/guess-name.ts`
- Modify: `apps/web/src/server/projects.ts` (`createProject` takes `brand`)
- Create: `apps/web/src/app/api/brand/presets/route.ts`, `apps/web/src/app/api/projects/[projectId]/brand/route.ts`, `apps/web/src/app/api/brand-kits/route.ts`, `apps/web/src/app/api/brand-kits/[id]/route.ts`
- Modify: `apps/web/src/app/api/projects/route.ts` (POST body adds `brand`)
- Test: `apps/web/src/server/brand.test.ts`

**Interfaces (spec 26.7):**
- `guessBusinessName(prompt: string): string | null` — the first run of 1–4 capitalized words that is not the first word of the prompt and not a stop word (`I`, `A`, `An`, `The`, `My`, `Our`, `For`, `In`, `On`, `With`, `And`). `"a site for Ace Bakery in Austin"` → `"Ace Bakery"`. Used by the sheet and by `defaultBrand`.
- `defaultBrand(prompt: string): BrandInput` — `presetId = suggestPreset(prompt)`, tokens from that preset, name `guessBusinessName(prompt) ?? deriveProjectName(prompt)`, text logo.
- `validateBrandInput(raw: unknown): BrandInput` — zod parse, then a dry run of `applyBrand({}, brand)` so bad SVG, fake PNG and size errors become `BadRequestError` (400) with the plain reason. Logo bytes over 700 KB → "Logo files must be 700 KB or smaller."
- `resolveBrand(db, workspaceId, input: BrandInput | { brandKitId: string } | undefined, prompt: string): Promise<BrandInput>` — kit must belong to the workspace (`NotFoundError` else); the kit logo is read from `file_blobs` by `logo_blob_hash`.
- `createProject(db, { user, workspaceId, prompt?, name?, brand? })` — builds the template files as in Phase 1, then `applyBrand(files, await resolveBrand(...))`, then saves the `template` version.
- `setProjectBrand(db, user, projectId, raw): Promise<{ versionId: string }>` — `getProjectForUser`; `ConflictError` while a run is `running`; `getCurrentFiles` → `applyBrand` → `putBlobs` → `createVersion({ source: 'user', summary: 'Changed the brand' })`.
- `listBrandKits(db, workspaceId)`, `createBrandKit(db, user, workspaceId, { brand: BrandInput; projectId?: string })`, `updateBrandKit(db, user, id, { brand })`, `deleteBrandKit(db, user, id)` — logo bytes go through `putBlobs` (`{ ['logo']: content }`) to get `logo_blob_hash`. Only workspace members; kits of other workspaces are `NotFoundError`.
- Routes:
  - `GET /api/brand/presets` → `{ presets: { id, name, description, tokens }[]; fontPairs: typeof FONT_PAIRS }`, header `cache-control: public, max-age=3600`.
  - `POST /api/projects` body `{ prompt?: string; name?: string; brand?: BrandInput | { brandKitId: string } }`.
  - `PUT /api/projects/:projectId/brand` body `{ brand: BrandInput }` → `{ versionId }`.
  - `GET|POST /api/brand-kits`, `PATCH|DELETE /api/brand-kits/:id`.
- `http.ts` gets `BadRequestError` (400, code `bad_request`) if Phase 0 did not add it.

- [ ] **Step 1: Write the failing test**

```ts
// apps/web/src/server/brand.test.ts
import { describe, it, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, schema } from '@vb/db';
import { getCurrentFiles } from '@vb/project-fs';
import { readBrand, STYLE_PRESETS } from '@vb/design';
import { seedUser, seedBrandKit } from '@vb/db/testing';
import { createProject } from './projects';
import { setProjectBrand, createBrandKit, listBrandKits, deleteBrandKit, validateBrandInput, defaultBrand } from './brand';
import { guessBusinessName } from '../features/brand/guess-name';

const PNG = 'base64:iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const brand = { name: 'Ace Bakery', presetId: 'warm' as const, tokens: STYLE_PRESETS.warm.tokens, logo: { kind: 'png' as const, content: PNG } };

describe('brand server', () => {
  it('guesses a business name', () => {
    expect(guessBusinessName('a site for Ace Bakery in Austin')).toBe('Ace Bakery');
    expect(guessBusinessName('Make me a landing page')).toBeNull();
  });
  it('picks a default brand from the prompt', () => {
    expect(defaultBrand('Website for Joe Pizza Kitchen')).toMatchObject({ presetId: 'warm', name: 'Joe Pizza Kitchen', logo: { kind: 'text' } });
  });
  it('creates a project with a brand applied', async () => {
    const db = await createTestDb(); const { user, workspaceId } = await seedUser(db);
    const { projectId } = await createProject(db, { user, workspaceId, prompt: 'bakery', brand });
    const { files } = await getCurrentFiles(db, projectId);
    expect(readBrand(files)).toEqual(brand); expect(files['public/logo.png']).toBe(PNG);
  });
  it('creates a project from a saved kit', async () => {
    const db = await createTestDb(); const { user, workspaceId } = await seedUser(db);
    const { brandKitId } = await createBrandKit(db, user, workspaceId, { brand });
    const { projectId } = await createProject(db, { user, workspaceId, prompt: 'x', brand: { brandKitId } });
    expect(readBrand((await getCurrentFiles(db, projectId)).files)?.logo).toEqual(brand.logo);
  });
  it('refuses an SVG with a script', () => {
    const svg = `base64:${btoa('<svg onload="alert(1)"/>')}`;
    expect(() => validateBrandInput({ ...brand, logo: { kind: 'svg', content: svg } })).toThrow(/not allowed/);
  });
  it('setProjectBrand saves a user version', async () => {
    const db = await createTestDb(); const { user, workspaceId } = await seedUser(db);
    const { projectId, versionId } = await createProject(db, { user, workspaceId, prompt: 'x' });
    const r = await setProjectBrand(db, user, projectId, { ...brand, presetId: 'tech', tokens: STYLE_PRESETS.tech.tokens });
    expect(r.versionId).not.toBe(versionId);
    const [v] = await db.select().from(schema.projectVersions).where(eq(schema.projectVersions.id, r.versionId));
    expect(v).toMatchObject({ source: 'user', summary: 'Changed the brand' });
  });
  it('setProjectBrand conflicts while a run is running', async () => {
    const db = await createTestDb(); const { user, workspaceId } = await seedUser(db);
    const { projectId } = await createProject(db, { user, workspaceId, prompt: 'x' });
    await db.insert(schema.chatMessages).values({ id: 'm', projectId, role: 'user', text: 'x' });
    await db.insert(schema.agentRuns).values({ id: 'r', projectId, workspaceId, userMessageId: 'm', modelTier: 'fast', model: 'claude-haiku-5-5', status: 'running', creditsCharged: 0, startedAt: new Date() });
    await expect(setProjectBrand(db, user, projectId, brand)).rejects.toMatchObject({ name: 'ConflictError' });
  });
  it('keeps kits inside their workspace', async () => {
    const db = await createTestDb(); const a = await seedUser(db); const b = await seedUser(db, { email: 'b@x.co' });
    await seedBrandKit(db, { workspaceId: b.workspaceId, name: 'Theirs', tokens: STYLE_PRESETS.clean.tokens });
    expect(await listBrandKits(db, a.workspaceId)).toEqual([]);
    const [theirs] = await listBrandKits(db, b.workspaceId);
    await expect(deleteBrandKit(db, a.user, theirs.id)).rejects.toMatchObject({ name: 'NotFoundError' });
  });
});
```

`seedUser` returns `{ user: SessionUser, workspaceId }` as in Phase 1's project tests.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/web exec vitest run src/server/brand.test.ts`
Expected: FAIL, `./brand` not found.

- [ ] **Step 3: Implement** `brand.ts`, `guess-name.ts`, the `createProject` change and the five route files. Each route validates with zod and wraps in `try { … } catch (e) { return jsonError(e) }`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/web exec vitest run src/server/brand.test.ts src/server/projects.test.ts`
Expected: PASS (8 new tests; Phase 1 project tests still pass, since `brand` is optional).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/server apps/web/src/app/api apps/web/src/features/brand
git commit -m "web: add brand routes, saved brands and branded project creation"
```

---

### Task 14: Agent `set_theme` tool, `<brand>` block and design rules

**Files:**
- Modify: `packages/agent-core/src/tools/definitions.ts`, `packages/agent-core/src/tools/execute.ts`, `packages/agent-core/src/prompt/system.ts`, `packages/agent-core/src/prompt/context.ts`, `packages/agent-core/src/run-agent.ts`, `packages/agent-core/package.json` (dep `@vb/design`)
- Test: `packages/agent-core/src/tools/set-theme.test.ts`, `packages/agent-core/src/prompt/prompt.test.ts` (update)

**Interfaces (spec 26.5, spec 24 Phase 1.5):**
- `TOOLS` order: the seven Phase 1 tools, then `set_theme` last (Phase 4 inserts `define_entity` before it, Phase 6 appends `generate_image` after it). Schema, `strict: true`, every key required, nullable values:

```ts
{
  name: 'set_theme',
  description: 'Change the site look: style preset, main color, fonts or corner radius. Use only when the user asks for a new look, new colors or new fonts. Pass null for anything that should stay the same.',
  strict: true,
  input_schema: {
    type: 'object', additionalProperties: false,
    required: ['presetId', 'primary', 'fonts', 'radius'],
    properties: {
      presetId: { type: ['string', 'null'], enum: [...STYLE_PRESET_IDS, null] },
      primary: { type: ['string', 'null'], description: 'Main color as hex, like #2563eb' },
      fonts: { anyOf: [{ type: 'null' }, { type: 'object', additionalProperties: false, required: ['heading', 'body'], properties: { heading: { type: 'string' }, body: { type: 'string' } } }] },
      radius: { type: ['string', 'null'], enum: ['none', 'sm', 'md', 'lg', 'full', null] },
    },
  },
}
```

- `executeTool(tree, 'set_theme', input)`:
  1. `readBrand(tree.toFileMap())`; `null` → error "This project has no brand yet. Ask the user to add one in the Brand tab."
  2. Start from the current tokens. If `presetId` is set, replace all tokens with that preset's tokens (a new preset brings its own palette and fonts). If `primary` is set: `normalizeHex` (error on `null`), then `derivePalette(primary, presetId ?? current presetId)`. If `fonts` is set, both names must be in `FONT_FAMILIES` (error lists 10 allowed names). If `radius` is set, use it.
  3. `applyBrand(files, { ...current, presetId: next preset, tokens })`, then write only the paths whose content changed into the tree (`src/theme.css`, `index.html`, `vb.config.json`).
  4. Content: `Theme updated: preset <id>, primary <hex>, fonts <heading>/<body>, radius <r>.` Summary: `Changed the theme`.
- `buildFirstUserMessage({ files, recentChat, userPrompt, designWarnings? })`:
  - After `</project>` and before `<recent_chat>`, when `readBrand(files)` is not null:

```
<brand>
name: Ace Bakery
preset: warm
colors (light): primary #c2410c, secondary #fff7ed, accent #d97706, background #fffaf5, foreground #292018, muted #f8efe5
fonts: heading Fraunces, body Inter
radius: lg, buttons: pill, headings: normal case, spacing: normal
logo: /logo.png (use <Logo /> from @/components/brand/Logo)
sections: Navbar, Hero, LogoCloud, Features, Stats, Testimonials, Pricing, FAQ, CTA, Contact, Footer (from @/components/sections)
</brand>
```

  - The `sections` line lists the files that exist under `src/components/sections/`, without `index`.
  - When `designWarnings` has items, a `<design_warnings>` block follows `<brand>`: one line per warning, `path:line rule text`, at most 20, then `Fix these while you work on the request if they are in files you touch.`
- `RunInput` adds `designWarnings?: DesignWarning[]`; `runAgent` passes it to `buildFirstUserMessage`.
- System prompt, section 3 "Design rules" adds (exact sentences tested):
  - `Use only the brand token classes for color: bg-background, text-foreground, bg-primary, text-primary-foreground, bg-secondary, bg-accent, bg-muted, text-muted-foreground, border-border, bg-card.`
  - `Never write hex colors, rgb(), hsl() or Tailwind palette classes like bg-blue-500 or bg-[#123456].`
  - `Build pages from the components in src/components/sections first, and use the Logo component in headers and footers.`
  - `Use font-heading for headings, rounded-brand and shadow-brand for cards, and py-section for page sections.`
  - `Only call set_theme when the user asks for a new look, new colors or new fonts.`
  - `Every img needs an alt text.`
- `SYSTEM_PROMPT_VERSION = 'p1.5-2026-12-13'`.

- [ ] **Step 1: Write the failing tests**

```ts
// packages/agent-core/src/tools/set-theme.test.ts
import { describe, it, expect } from 'vitest';
import { WorkingTree } from '@vb/project-fs';
import { TEMPLATE_FILES } from '@vb/template';
import { readBrand, STYLE_PRESETS } from '@vb/design';
import { TOOLS, executeTool } from '../index';

const tree = () => new WorkingTree({ ...TEMPLATE_FILES });

describe('set_theme', () => {
  it('is the last tool and strict', () => {
    expect(TOOLS.at(-1)?.name).toBe('set_theme'); expect(TOOLS.at(-1)?.strict).toBe(true);
  });
  it('changes the primary color and keeps the rest', () => {
    const t = tree();
    const r = executeTool(t, 'set_theme', { presetId: null, primary: '#16A34A', fonts: null, radius: null });
    expect(r.ok).toBe(true);
    const b = readBrand(t.toFileMap())!;
    expect(b.presetId).toBe('clean'); expect(b.tokens.palette.primary).not.toBe(STYLE_PRESETS.clean.tokens.palette.primary);
    expect(b.tokens.fonts).toEqual(STYLE_PRESETS.clean.tokens.fonts);
    expect(t.changedPaths()).toEqual(['src/theme.css']);
  });
  it('switches preset, fonts and radius', () => {
    const t = tree();
    executeTool(t, 'set_theme', { presetId: 'luxury', primary: null, fonts: { heading: 'Lora', body: 'Open Sans' }, radius: 'lg' });
    const b = readBrand(t.toFileMap())!;
    expect(b.presetId).toBe('luxury'); expect(b.tokens.fonts).toEqual({ heading: 'Lora', body: 'Open Sans' }); expect(b.tokens.radius).toBe('lg');
    expect(t.read('index.html')).toContain('family=Lora');
  });
  it('rejects unknown fonts and bad colors', () => {
    expect(executeTool(tree(), 'set_theme', { presetId: null, primary: 'reddish', fonts: null, radius: null }).ok).toBe(false);
    const r = executeTool(tree(), 'set_theme', { presetId: null, primary: null, fonts: { heading: 'Papyrus', body: 'Inter' }, radius: null });
    expect(r.ok).toBe(false); expect(r.content).toMatch(/Inter/);
  });
  it('write_file to theme.css is refused', () => {
    expect(executeTool(tree(), 'write_file', { path: 'src/theme.css', content: '' }).content).toMatch(/set_theme/);
  });
  it('fails cleanly on a project without a brand', () => {
    const t = new WorkingTree({ 'src/App.tsx': 'x' });
    expect(executeTool(t, 'set_theme', { presetId: 'bold', primary: null, fonts: null, radius: null }).content).toMatch(/no brand yet/);
  });
});
```

```ts
// packages/agent-core/src/prompt/prompt.test.ts — update and add
    expect(SYSTEM_PROMPT_VERSION).toBe('p1.5-2026-12-13');
    for (const s of ['Never write hex colors', 'src/components/sections', 'Only call set_theme', 'Every img needs an alt text.']) expect(a).toContain(s);

  it('adds the brand block after the project and before chat', () => {
    const m = buildFirstUserMessage({ files: TEMPLATE_FILES, recentChat: [{ role: 'user', text: 'hi' }], userPrompt: 'go' });
    expect(m.indexOf('</project>')).toBeLessThan(m.indexOf('<brand>')); expect(m.indexOf('</brand>')).toBeLessThan(m.indexOf('<recent_chat>'));
    expect(m).toContain('preset: clean'); expect(m).toMatch(/sections: Navbar, Hero, .*Footer/);
  });
  it('adds design warnings when given', () => {
    const designWarnings = Array.from({ length: 25 }, (_, i) => ({ path: 'src/a.tsx', line: i + 1, rule: 'raw_color' as const, text: '#fff' }));
    const m = buildFirstUserMessage({ files: TEMPLATE_FILES, recentChat: [], userPrompt: 'go', designWarnings });
    expect(m).toContain('<design_warnings>'); expect(m).toContain('src/a.tsx:20 raw_color #fff'); expect(m).not.toContain('src/a.tsx:21 ');
  });
  it('has no brand block for a project without a brand', () => {
    expect(buildFirstUserMessage({ files: {}, recentChat: [], userPrompt: 'go' })).not.toContain('<brand>');
  });
```

Also update the Phase 1 `TOOLS` order test in `execute.test.ts` to end with `'set_theme'`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/agent-core test`
Expected: FAIL, `set_theme` missing and prompt version `p1-2026-12-13`.

- [ ] **Step 3: Implement** the tool definition, the zod input schema in `TOOL_INPUT_SCHEMAS.set_theme`, the executor branch, the prompt lines, the two blocks and the version bump. Overrides apply in this order: `presetId`, then `primary`, then `fonts`, then `radius`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/agent-core test`
Expected: PASS (set_theme 6, prompt +3, earlier tests pass with the updated tool order).

- [ ] **Step 5: Commit**

```bash
git add packages/agent-core
git commit -m "agent-core: add set_theme, the brand block and design rules"
```

---

### Task 15: Design warnings after each run

**Files:**
- Modify: `apps/agent/src/runs/run-manager.ts`
- Modify: `apps/web/src/features/editor/run-state.ts`, `apps/web/src/features/editor/ChatPanel.tsx`
- Test: `apps/agent/src/runs/run-manager.design.test.ts`, `apps/web/src/features/editor/run-state.test.ts` (add case)

**Interfaces:**
- In `done`, after the version is created and before `run.finished`: `warnings = checkDesignRules(pick(result.files, result.changedPaths))` (only changed text files). If any: append `{ type: 'design.warnings', runId, warnings }` and store them in `agent_runs.design_warnings`. Errors in the check are caught and ignored (logged).
- At start, before `runAgent`: load `design_warnings` from the newest earlier run of the project with status `done`, `failed` or `canceled`, and pass them as `RunInput.designWarnings` when not null.
- `RunState` adds `designWarnings: DesignWarning[]`. `runReducer` sets it on `design.warnings` and clears it on `start`.
- `ChatPanel` shows a small "Design notes (N)" toggle under the finished run, listing `path:line text`. No action buttons in this phase.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/agent/src/runs/run-manager.design.test.ts
import { describe, it, expect } from 'vitest';
import { createTestDb, createRedis, schema } from '@vb/db';
import { FakeModelClient } from '@vb/agent-core';
import { TEMPLATE_FILES } from '@vb/template';
import { seedProjectWithFiles } from '@vb/db/testing';
import { desc } from 'drizzle-orm';
import { createRunManager, noopCreditGate } from './run-manager';
import { createRedisRunEventBus } from './event-bus';

const writeRed = { toolUses: [{ id: 't1', name: 'write_file', input: { path: 'src/pages/Home.tsx', content: 'export default () => <h1 style={{ color: "#ff0000" }}>Hi</h1>' } }], stopReason: 'tool_use' as const };
const end = { text: 'Done.', stopReason: 'end_turn' as const, usage: { input_tokens: 10, output_tokens: 5 } };

describe('RunManager design warnings', () => {
  it('stores warnings, emits an event and feeds them to the next run', async () => {
    const db = await createTestDb(); const redis = createRedis('memory://'); const bus = createRedisRunEventBus(redis, { pollMs: 5 });
    const s = await seedProjectWithFiles(db, TEMPLATE_FILES);
    const model = new FakeModelClient([writeRed, end, end]);
    const rm = createRunManager({ db, model, bus, credits: noopCreditGate, redis, instanceId: 'i1' });
    const a = await rm.start({ userId: s.userId, workspaceId: s.workspaceId, projectId: s.projectId, prompt: 'make it red', tier: 'fast' }); await a.done;
    const [run] = await db.select().from(schema.agentRuns);
    expect(run.designWarnings).toEqual([{ path: 'src/pages/Home.tsx', line: 1, rule: 'raw_color', text: '#ff0000' }]);
    const events = []; for await (const e of bus.read(a.runId, null, AbortSignal.timeout(500))) { events.push(e.event); if (e.event.type === 'run.finished') break; }
    expect(events.map((e) => e.type)).toContain('design.warnings');
    const b = await rm.start({ userId: s.userId, workspaceId: s.workspaceId, projectId: s.projectId, prompt: 'next', tier: 'fast' }); await b.done;
    expect(model.requests.at(-1)?.messages[0].content).toMatch(/<design_warnings>[\s\S]*src\/pages\/Home\.tsx:1 raw_color #ff0000/);
  });
});
```

`FakeModelClient.requests` holds the params of every `stream` call (Phase 1 records them; if it does not, add that one field in this task).

```ts
// apps/web/src/features/editor/run-state.test.ts — add
  it('keeps design warnings from the event', () => {
    const w = [{ path: 'src/a.tsx', line: 2, rule: 'raw_color' as const, text: '#000' }];
    const s = runReducer(initialRunState({}), { kind: 'event', id: '1', event: { type: 'design.warnings', runId: 'r', warnings: w } });
    expect(s.designWarnings).toEqual(w);
    expect(runReducer(s, { kind: 'start' }).designWarnings).toEqual([]);
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/agent exec vitest run src/runs/run-manager.design.test.ts && pnpm --filter @vb/web exec vitest run src/features/editor/run-state.test.ts`
Expected: FAIL, no `designWarnings` stored.

- [ ] **Step 3: Implement** the two run-manager steps, the reducer case and the `ChatPanel` toggle.

- [ ] **Step 4: Run tests to verify they pass**

Run: same commands as Step 2.
Expected: PASS (1 + 1 new tests; Phase 1 run-manager tests still pass).

- [ ] **Step 5: Commit**

```bash
git add apps/agent apps/web/src/features/editor
git commit -m "agent: report design warnings after runs and feed them to the next run"
```

---

### Task 16: Brand editor and the "Your brand" sheet

**Files:**
- Create: `apps/web/src/features/brand/brand-draft.ts` (reducer)
- Create: `apps/web/src/features/brand/logo-file.ts` (`checkLogoFile`, `readLogoFile`)
- Create: `apps/web/src/features/brand/PresetThumb.tsx`, `PresetGrid.tsx`, `ColorField.tsx`, `FontPicker.tsx`, `LogoUpload.tsx`, `BrandEditor.tsx`, `BrandSheet.tsx`
- Create: `apps/web/src/features/brand/use-presets.ts` (fetches `/api/brand/presets` once, cached in memory)
- Modify: `apps/web/src/app/dashboard/page.tsx`
- Test: `apps/web/src/features/brand/brand-draft.test.ts`, `apps/web/src/features/brand/logo-file.test.ts`

**Interfaces:**
- `type BrandDraft = { name: string; presetId: StylePresetId; customPrimary: string | null; fonts: BrandFonts | null; radius: DesignTokens['radius'] | null; logo: BrandInput['logo']; suggestedColors: string[] }`.
- `draftFromBrand(b: BrandInput): BrandDraft`; `draftToBrand(d: BrandDraft): BrandInput` — tokens = preset tokens; if `customPrimary`, palettes from `derivePalette(customPrimary, presetId)`; then `fonts` and `radius` overrides.
- `brandDraftReducer(d, action)` with actions `setName`, `setPreset` (keeps `customPrimary`, clears `fonts` and `radius` overrides), `setPrimary` (normalized; invalid input is ignored), `resetPrimary`, `setFonts`, `setRadius`, `setLogo` (`{ logo, suggestedColors }`), `clearLogo`.
- `checkLogoFile(f: { name: string; type: string; size: number }): { ok: true; kind: 'svg' | 'png' | 'webp' } | { ok: false; reason: string }` — by MIME type or extension; size ≤ 700 × 1024.
- `readLogoFile(file: File): Promise<{ logo: BrandInput['logo']; suggestedColors: string[] }>` — reads bytes, encodes `base64:`, draws the image on a 64 × 64 canvas (SVG through an `Image` from a blob URL), reads pixels, and calls `extractPalette`. Pixels that fail to load give `suggestedColors: []`.
- `PresetThumb` draws a tiny sample page (nav bar with a logo dot, headline, two lines of text, a button, three cards) from the preset's light palette and fonts, using inline CSS variables on a wrapper div. This is the only place in `apps/web` where raw preset hex values are rendered.
- `BrandEditor` props: `{ draft: BrandDraft; dispatch: Dispatch<BrandAction>; presets; fontPairs }`. Layout: name field; preset grid (12 thumbs, selected ring); main color (color input + hex field + suggested color chips from the logo); font pair select (16 pairs, shown in their own fonts); radius segmented control; logo upload with preview and "Remove".
- `BrandSheet` (shadcn `Sheet`, right side): title "Your brand", the `BrandEditor`, a "Use a saved brand" select (from `GET /api/brand-kits`; picking one sends `{ brandKitId }`), and three buttons: "Pick for me" (sends no `brand`), "Back", "Start building".
- Dashboard: the Create button opens `BrandSheet` with `draftFromBrand(defaultBrand(prompt))` (computed client-side with the same helpers). On confirm: `POST /api/projects { prompt, brand? }` → `router.push('/p/<id>?prompt=<encoded>')`.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/web/src/features/brand/brand-draft.test.ts
import { describe, it, expect } from 'vitest';
import { STYLE_PRESETS } from '@vb/design';
import { brandDraftReducer, draftFromBrand, draftToBrand } from './brand-draft';

const start = draftFromBrand({ name: 'Ace', presetId: 'clean', tokens: STYLE_PRESETS.clean.tokens, logo: { kind: 'text' } });

describe('brandDraftReducer', () => {
  it('round-trips a preset brand', () => {
    expect(draftToBrand(start)).toEqual({ name: 'Ace', presetId: 'clean', tokens: STYLE_PRESETS.clean.tokens, logo: { kind: 'text' } });
  });
  it('keeps a custom color across preset changes', () => {
    let d = brandDraftReducer(start, { type: 'setPrimary', value: '#16A34A' });
    d = brandDraftReducer(d, { type: 'setPreset', presetId: 'luxury' });
    const b = draftToBrand(d);
    expect(b.presetId).toBe('luxury'); expect(b.tokens.fonts).toEqual(STYLE_PRESETS.luxury.tokens.fonts);
    expect(b.tokens.palette.primary).not.toBe(STYLE_PRESETS.luxury.tokens.palette.primary);
  });
  it('ignores a bad color and applies font and radius overrides', () => {
    let d = brandDraftReducer(start, { type: 'setPrimary', value: 'not a color' });
    expect(d.customPrimary).toBeNull();
    d = brandDraftReducer(d, { type: 'setFonts', fonts: { heading: 'Lora', body: 'Open Sans' } });
    d = brandDraftReducer(d, { type: 'setRadius', radius: 'full' });
    expect(draftToBrand(d).tokens).toMatchObject({ fonts: { heading: 'Lora', body: 'Open Sans' }, radius: 'full' });
    expect(draftToBrand(brandDraftReducer(d, { type: 'setPreset', presetId: 'tech' })).tokens.radius).toBe(STYLE_PRESETS.tech.tokens.radius);
  });
});
```

```ts
// apps/web/src/features/brand/logo-file.test.ts
import { describe, it, expect } from 'vitest';
import { checkLogoFile } from './logo-file';

describe('checkLogoFile', () => {
  it.each([
    [{ name: 'logo.svg', type: 'image/svg+xml', size: 2_000 }, 'svg'],
    [{ name: 'logo.PNG', type: '', size: 100_000 }, 'png'],
    [{ name: 'logo.webp', type: 'image/webp', size: 700 * 1024 }, 'webp'],
  ])('accepts %o', (f, kind) => { expect(checkLogoFile(f)).toEqual({ ok: true, kind }); });
  it.each([
    [{ name: 'logo.jpg', type: 'image/jpeg', size: 1_000 }, /SVG, PNG or WebP/],
    [{ name: 'logo.png', type: 'image/png', size: 700 * 1024 + 1 }, /700 KB/],
  ])('refuses %o', (f, msg) => { const r = checkLogoFile(f); expect(r.ok).toBe(false); if (!r.ok) expect(r.reason).toMatch(msg); });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @vb/web exec vitest run src/features/brand`
Expected: FAIL, modules not found.

- [ ] **Step 3: Implement** the reducer, the logo helpers and the components, then wire the dashboard. Fonts for the font picker load once through a `<link>` built with `fontLinks` for all 24 families, added only while the sheet is open.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @vb/web exec vitest run src/features/brand && pnpm --filter @vb/web typecheck`
Expected: PASS (3 + 5 tests), typecheck clean.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/brand apps/web/src/app/dashboard
git commit -m "web: add the brand editor and the Your brand sheet before the first build"
```

---

### Task 17: Brand tab in the editor and the `/brand` page

**Files:**
- Create: `apps/web/src/features/brand/BrandPanel.tsx`, `apps/web/src/features/brand/use-brand-preview.ts`
- Modify: `apps/web/src/features/editor/EditorShell.tsx` (third tab "Brand" next to Preview and Code)
- Create: `apps/web/src/app/brand/page.tsx`, `apps/web/src/features/brand/BrandKitList.tsx`
- Modify: the app navigation (add "Brand" link next to "Projects")
- Test: `apps/web/src/features/brand/use-brand-preview.test.ts`

**Interfaces:**
- `brandPreviewFiles(files: FileMap, draft: BrandDraft | null): FileMap` (exported from `use-brand-preview.ts`) — `files` unchanged when `draft` is null; else `applyBrand(files, draftToBrand(draft))`, and on an error returns `files` unchanged. `useBrandPreview` wraps it in `useMemo`.
- `BrandPanel` props `{ projectId: string; files: FileMap; running: boolean; onSaved(versionId: string): void }`:
  - `readBrand(files)` → draft. When `null`: an "Add a brand to this site" card with one button that starts from `defaultBrand(project name)`.
  - While editing, the editor passes `brandPreviewFiles(files, draft)` to `usePreview`, so the preview restyles live with no save.
  - Buttons: "Save" (`PUT /api/projects/:id/brand`; disabled while `running` or when nothing changed; shows "Wait for the AI to finish" while running), "Discard", "Save as brand" (`POST /api/brand-kits` with the current brand and a name prompt).
  - After save: `onSaved(versionId)` refetches project detail, like a restore.
- `/brand` page (server component + client list): the workspace's kits as cards (thumb, name, preset, updated date). "New brand" and "Edit" open the `BrandEditor` in a dialog; "Delete" asks for confirmation. Empty state: "Save a brand once and use it on every new site."

- [ ] **Step 1: Write the failing test**

```ts
// apps/web/src/features/brand/use-brand-preview.test.ts
import { describe, it, expect } from 'vitest';
import { TEMPLATE_FILES } from '@vb/template';
import { readBrand, STYLE_PRESETS } from '@vb/design';
import { draftFromBrand } from './brand-draft';
import { brandPreviewFiles } from './use-brand-preview';

describe('brandPreviewFiles', () => {
  it('returns the same files with no draft', () => { expect(brandPreviewFiles(TEMPLATE_FILES, null)).toBe(TEMPLATE_FILES); });
  it('applies the draft for the live preview', () => {
    const d = draftFromBrand({ name: 'Moon Bar', presetId: 'midnight', tokens: STYLE_PRESETS.midnight.tokens, logo: { kind: 'text' } });
    expect(readBrand(brandPreviewFiles(TEMPLATE_FILES, d))?.presetId).toBe('midnight');
  });
  it('falls back to the files when the draft is broken', () => {
    const d = { ...draftFromBrand({ name: 'x', presetId: 'clean', tokens: STYLE_PRESETS.clean.tokens, logo: { kind: 'text' } }), name: '' };
    expect(brandPreviewFiles(TEMPLATE_FILES, d)).toBe(TEMPLATE_FILES);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @vb/web exec vitest run src/features/brand/use-brand-preview.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement** the helper, the panel, the tab, the page and the nav link.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @vb/web exec vitest run src/features/brand && pnpm --filter @vb/web typecheck`
Expected: PASS (3 new tests), typecheck clean.

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "web: add the Brand tab with live preview and the saved brands page"
```

---

### Task 18: End-to-end brand flow

**Files:**
- Create: `e2e/brand.spec.ts`, `e2e/fixtures/logo.png` (a 64 × 64 PNG, solid `#16a34a` square on transparent)
- Modify: `e2e/builder.spec.ts` (click "Pick for me" in the new sheet)

**Interfaces:**
- Uses the Phase 1 e2e servers (web 3000, agent 3001 with `AGENT_MODEL=fake`, preview frame 3005) and the same fake script.

- [ ] **Step 1: Write the test**

```ts
// e2e/brand.spec.ts
import { test, expect } from '@playwright/test';
import { signUpVerified } from './helpers';

test('brand first, then build, then restyle from the Brand tab', async ({ page }) => {
  await signUpVerified(page);
  await page.getByPlaceholder('What do you want to build?').fill('A site for Green Leaf Florist in Austin');
  await page.getByRole('button', { name: 'Create' }).click();

  const sheet = page.getByRole('dialog', { name: 'Your brand' });
  await expect(sheet.getByLabel('Business name')).toHaveValue('Green Leaf Florist');
  await expect(sheet.getByRole('radio', { name: 'Organic' })).toBeChecked(); // suggested from "florist"
  await sheet.getByLabel('Upload logo').setInputFiles('e2e/fixtures/logo.png');
  await expect(sheet.getByRole('button', { name: /^Use color #/ }).first()).toBeVisible(); // suggested from the logo pixels
  await sheet.getByRole('button', { name: 'Start building' }).click();

  const frame = page.frameLocator('iframe[src*="frame.html"]');
  await expect(frame.getByRole('img', { name: 'Green Leaf Florist' }).first()).toBeVisible();
  const src = await frame.getByRole('img', { name: 'Green Leaf Florist' }).first().getAttribute('src');
  expect(src).toMatch(/^blob:/);

  await page.getByRole('tab', { name: 'Brand' }).click();
  await page.getByRole('radio', { name: 'Bold' }).click();
  await expect(frame.locator('h1').first()).toHaveCSS('text-transform', 'uppercase'); // live, before save
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Changed the brand')).toBeVisible(); // version list
});
```

- [ ] **Step 2: Run it**

Run: `pnpm --filter @vb/e2e exec playwright test brand.spec.ts builder.spec.ts --trace off`
Expected: PASS (2 tests).

- [ ] **Step 3: Commit**

```bash
git add e2e
git commit -m "e2e: cover the brand step, logo upload and the Brand tab"
```

---

### Task 19: Quality check with brands (manual)

This task spends real tokens, like Phase 1 Task 18.

**Files:**
- Modify: `scripts/tier-check/run.ts` (flag `--brands`)
- Create: `docs/quality/2026-tier-check-brands.md` (written by the script, then scored by hand)

**Interfaces:**
- With `--brands`, each prompt starts from `applyBrand(TEMPLATE_FILES, defaultBrand(prompt))` (the same thing a user gets with "Pick for me").
- New columns: `preset`, `raw_color`, `arbitrary_color`, `missing_alt` (counts from `checkDesignRules` on the final files), `uses sections` (yes when any page imports `@/components/sections`), `brand look (1–5)` scored by hand.
- Summary per tier adds: results with zero `raw_color` warnings (out of 20; refused prompts count as zero), the share that uses sections, and the mean brand look score.

- [ ] **Step 1: Add the flag and the columns**
- [ ] **Step 2: Run it**

Run: `ANTHROPIC_API_KEY=… pnpm test:live -- --brands`
Expected: 60 rows plus the summary in `docs/quality/2026-tier-check-brands.md`.

- [ ] **Step 3: Score by hand and record the decision**

At the end of the file, write whether each tier meets the exit bar (at least 18 of 20 results with zero `raw_color` warnings). If `fast` misses it, tighten the design rules in the system prompt (one change at a time, re-run only `fast`) before closing the phase.

- [ ] **Step 4: Commit**

```bash
git add scripts/tier-check docs/quality/2026-tier-check-brands.md
git commit -m "quality: run the tier check with brands and record design results"
```

---

## Phase exit check

Run these in order. All must pass before Phase 2 starts.

1. `pnpm turbo typecheck test build` — green across the repo, including `@vb/design` (presets AA for all 12 presets in both modes) and `pnpm --filter @vb/template gen:check`.
2. `pnpm --filter @vb/e2e exec playwright test --trace off` — the Phase 1 builder test (with "Pick for me") and the brand test pass.
3. By hand in a browser: create one project from each of the 12 presets with "Start building" and the fake model. Each preview shows the right fonts, colors and logo. Add the `dark` class on `<html>` in the frame with dev tools: colors switch to the dark palette and text stays readable (spec 26.8).
4. By hand: open an existing generated site, change the preset in the Brand tab, and see the site restyle with no agent run. Save creates a `Changed the brand` version; restoring the previous version brings the old look back.
5. Task 19 decision recorded: at least 18 of 20 results with zero `raw_color` warnings on each tier (spec 26.8).
6. Upload checks: an SVG with `onload=` and a renamed `.jpg` posing as PNG are both refused with a plain message; a 701 KB PNG is refused.
