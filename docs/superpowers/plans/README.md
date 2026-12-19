# VirtuosoBuild build plans

> **2026-12-19: P0 to P9 are dropped.** VirtuosoBuild is now the Activepieces fork on its own (branch `vb-automations-fork`), with Activepieces' own sign-up, sign-in and projects. Only P10 is in use. The P0 to P9 plans stay here for reference. Status lives in `docs/vb/STATUS.md` on the fork branch.

Read the spec first: `../specs/2026-12-13-virtuosobuild-design.md`. It holds every shared name, table and route. Section 24 lists decisions made while writing these plans.

Build in this order. Each phase ends with working, tested software.

| Phase | Plan | Tasks | Delivers |
|---|---|---|---|
| P0 (dropped) | `2026-12-13-p0-foundation.md` | 12 | Monorepo, CI, database, sign up and sign in, empty dashboard, OVH deploy |
| P1 (dropped) | `2026-12-13-p1-builder-core.md` | 18 | Projects, file versions, template, in-browser preview, AI agent, chat editor, undo, tier quality check |
| P1.5 (dropped) | `2026-12-13-p1-5-design-system-brand.md` | 19 | Brand step at project start, 12 style presets, brand tokens, section library, Brand tab, workspace brands, design checks |
| P2 (dropped) | `2026-12-13-p2-credits-billing.md` | 15 | Plans, credits, limits, Stripe, top-ups, code editing for paid plans, usage and economics pages, AI spend alarm |
| P3 (dropped) | `2026-12-13-p3-publish-hosting.md` | 19 | Publishing, site hosting on Cloudflare, badge, scam checks, reports, moderation, custom domains, sleeping free sites |
| P4 (dropped) | `2026-12-13-p4-app-backend.md` | 18 | Built-in backend for apps: login, data, files, AI and email calls, `@vb/sdk` |
| P5 (dropped) | `2026-12-13-p5-editor-growth.md` | 16 | Click-to-edit, GitHub export, templates gallery, SEO prerender, site analytics |
| P6 (dropped) | `2026-12-13-p6-brand-media-content.md` | 21 | Free bug fixes, action credits, brand builder, AI images and video, blog builder and autopilot |
| P7 (dropped) | `2026-12-13-p7-seo-launch-growth.md` | 25 | Keyword data, programmatic pages, GEO, SEO audits, launch kit, growth agent, A/B testing |
| P8 (dropped) | `2026-12-13-p8-commerce.md` | 20 | Stripe Connect, payment links, invoices, store with Printful and CJ, bookings |
| P9 (dropped) | `2026-12-13-p9-agency-services.md` | 19 | Agency plan, client workspaces, white label, client billing, handover, human finish, company formation, Money |
| P10 | `2026-12-18-p10-automations-agents.md` | 17 | Activepieces fork: workspace tenancy, plan limits and credits, VirtuosoBuild pieces, agents, brand |

Private beta after P3. Public launch after P4. P6 starts right after launch. P7 and P8 can run in parallel. P9 needs P8. P10 can start after P8, in parallel with P9.

Phases 6–9 turn VirtuosoBuild into a business in a box (spec section 25).

Shared test seed helpers for every phase live in `@vb/db/testing` (spec 21.1).
