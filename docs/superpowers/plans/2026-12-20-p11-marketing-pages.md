# P11: Marketing site pages

**Goal:** Give every item in the homepage menus its own page on virtuosobuild.com. Same look as the homepage (Zed style, IBM Plex, blue #1348dc). No open-source pages or claims anywhere.

**Where:** `deploy/ovh/site/` on `vb-automations-fork`. Plain HTML, the shared `site.css` and `site.js`. A push deploys in about 2 minutes.

**URL style:** clean folders, for example `/product/agents/` → `product/agents/index.html`. nginx already serves folders with `index.html`.

## Shared parts (build first)

1. Pull the header, footer and demo toast into one template script (`deploy/ovh/site/tools/build-pages.py`) that stamps them into every page. This stops the nav from drifting between pages.
2. Page layout blocks, reused everywhere:
   - **Page hero:** eyebrow, headline, short lede, two buttons.
   - **Feature rows:** text on one side, product mock on the other.
   - **Use-case cards:** a job, the apps it touches, and a "Try this" template link.
   - **Proof strip:** numbers (600+ apps, runs per month, setup time).
   - **FAQ** and the closing call to action.
3. Menu links swap from `#anchors` to the new page URLs.
4. Add `sitemap.xml`, `robots.txt`, a meta description and an Open Graph image for each page.

## Product pages

| Page | URL | Headline idea | What it shows |
| --- | --- | --- | --- |
| Chat | `/product/chat/` | Ask anything. Every app answers. | Question across CRM, inbox and Stripe; answer with sources; "build this as a flow" button |
| MCP server | `/product/mcp/` | Your tools, inside Claude and ChatGPT. | Project MCP URL, tool list, setup steps for Claude, ChatGPT and Cursor |
| AI agents | `/product/agents/` | Hand off the job, not the steps. | Agent run timeline, approval card, tool picker, run log |
| Workflows | `/product/workflows/` | Set it once. It keeps running. | Builder canvas, triggers, branches, retries, code step |
| Tables | `/product/tables/` | Shared records without a database. | Table view, a flow writing rows, an agent reading them |
| Integrations | `/integrations/` | 600+ apps, ready to plug in. | Search and filter grid by category, plus "call any API" |

## Solutions pages

One template, nine pages. Each page has: the team's top 3 pains, 4 to 6 ready flows or agents with app logos, a short mock run, and a FAQ.

| Page | URL | Headline idea | First jobs to show |
| --- | --- | --- | --- |
| Marketing | `/solutions/marketing/` | Launch campaigns without waiting on eng. | Content reuse, lead capture to CRM, weekly channel report |
| Sales | `/solutions/sales/` | Every lead followed up the same day. | Lead routing, deal research, quiet-deal alerts |
| Customer support | `/solutions/support/` | Faster replies with the full story. | Ticket triage, draft replies, refund approvals |
| Operations | `/solutions/operations/` | Weekly busywork off your plate. | Monday report, vendor follow-ups, data sync |
| Finance | `/solutions/finance/` | Approvals out of the spreadsheet. | Invoice intake, spend approvals, month-end pulls |
| HR | `/solutions/hr/` | Onboarding that runs itself. | New-hire setup, check-in scheduling, offboarding |
| Engineering | `/solutions/engineering/` | No more glue code to babysit. | Bug intake, release notes, alert routing |
| IT | `/solutions/it/` | Access granted and removed on time. | Account setup, access reviews, device requests |
| Internal tools | `/solutions/internal-tools/` | Ship the tool without a team. | Request forms, approval queues, small admin apps on Tables |

## Enterprise pages

| Page | URL | What it shows |
| --- | --- | --- |
| Enterprise overview | `/enterprise/` | Projects, roles, run history, AI keys, usage, rollout help |
| Security | `/enterprise/security/` | Encrypted keys, team isolation, access roles, audit of runs |
| Hosting | `/enterprise/hosting/` | Managed cloud and private instance. No self-host or open-source wording |

## Other pages

| Page | URL | What it shows |
| --- | --- | --- |
| Pricing | `/pricing/` | Free, Team, Enterprise; full feature table; FAQ |
| Contact sales | `/contact/` | Short form that emails hello@virtuosobuild.com, plus a demo booking link |
| Docs | `/docs/` | Link out to the docs site once it exists; for now a getting-started page |
| Legal | `/terms/`, `/privacy/` | Needed before paid plans go live |

## Rules

- No "open source", "MIT", "GitHub" or "self-host" wording on any page. Third-party app logos stay.
- Keep the homepage tone: short sentences, plain words, 9th-grade reading level.
- Every product claim must match what the app does today.
- Each page gets one hero art slot in `assets/art/`; the painted fallback shows until art is added.

## Order of work

1. Shared template script and page blocks.
2. Product pages (6).
3. Solutions template, then the 9 team pages.
4. Pricing and contact.
5. Enterprise pages (3).
6. Legal pages, sitemap, robots, Open Graph images.
7. Check each page on desktop and phone, then push.
