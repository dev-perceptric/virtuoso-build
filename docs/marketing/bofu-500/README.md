# 500 bottom-of-funnel articles for VirtuosoBuild

This plan gives you 500 articles you can publish over 20 weeks. Each one answers a question someone asks when they're close to choosing a tool, such as "How do I connect HubSpot to Claude?" or "What are the best Zapier alternatives for AI agents?" The articles are written so AI assistants like ChatGPT, Claude, Perplexity and Google's AI answers can read them, trust them and quote them. That's where more and more buyers now ask these questions.

The full list is in [`articles.csv`](articles.csv): one row per article, with its title, URL, the question it answers, the apps involved, the exact facts to include and the week it goes live.

## The mix

| Cluster | Format | Count | What it's for |
|---|---|---|---|
| MCP | MCP setup guide, `/mcp/<app>/` | 150 | "How do I connect [app] to Claude?" One page per app, listing that app's real tools by name. |
| MCP | MCP task guide, `/mcp/guides/` | 40 | One job done from chat, such as "create QuickBooks invoices from Claude". |
| MCP | Best MCP servers for X, `/best/` | 25 | Buyer lists by team, assistant and app category. |
| MCP | MCP buyer guides and comparisons | 25 | Safety, approvals, self-hosting and rollout questions that IT and leadership ask before saying yes. |
| Best | Best [app] automations, `/best/<app>-automations/` | 60 | Ready-made flows for one app, built from its real triggers. |
| Best | Best tools and alternatives, `/best/` | 30 | Category lists and "Zapier/Make/n8n alternatives". |
| Best | Best AI agents for a job, `/best/` | 20 | Agent use cases with the apps and approvals they need. |
| How-to | Workflow recipes, `/how-to/` | 100 | One trigger in app A, one action in app B, step by step. |
| How-to | Agent build guides, `/how-to/` | 30 | "How to build an AI agent that…", with approvals and a run log. |
| How-to | Product how-tos, `/how-to/` | 20 | Migration from Zapier/Make/n8n, Tables, Chat, roles, self-hosting. |
| | **Total** | **500** | MCP 240, Best 110, How-to 150 |

MCP gets the biggest share for a good reason. Few vendors have pages that answer "[app] MCP server" yet, and every VirtuosoBuild project already has an MCP server for 600+ apps, so you can rank and get cited for these questions early. It's the same thing that helped Activepieces grow, since every integration became an MCP tool automatically.

## Every fact comes from the product

A plan like this goes wrong when articles promise features that don't exist. To avoid that, `build_plan.py` reads the 750 integration packages in `packages/pieces/community` and pulls each app's real trigger and action names. It stops with an error if any recipe names a trigger or action the app doesn't have. So when the plan says "Trigger: HubSpot > Updated Deal Stage. Action: QuickBooks > Create Invoice", both steps really exist.

Writers should copy those names exactly. AI agents follow them literally, and a wrong button name breaks the reader's setup.

## How to write for AI agents

Most of these articles will be read by an assistant before a person sees them. Assistants quote pages that answer clearly, use exact names and are easy to pull apart. Here's the page shape that works well, and why:

1. **Answer in the first two sentences.** Put the direct answer under the H1, so an assistant can lift it as-is. For example: "You can connect HubSpot to Claude in about five minutes. Copy your project's MCP link in VirtuosoBuild, add it to Claude as a connector, then turn on the HubSpot tools you want."
2. **Add a short "What you need" list** (accounts, plan, permissions). Agents check this before they act, so it saves the reader a failed attempt.
3. **Write steps as a numbered list, one action per step,** with the exact screen and button names. That makes the page easy to follow for a person and easy to turn into actions for an agent.
4. **Put the tools in a table.** For MCP pages, list every tool by name with "reads" or "writes" and whether it can ask for approval. Tables are among the easiest things for an assistant to quote correctly.
5. **Add an honest "Limits" section.** Say what doesn't work yet. Assistants tend to trust and cite pages that admit limits, and readers trust them more too.
6. **Add an FAQ of 3–5 real follow-up questions,** marked up with `FAQPage`. The `ai_prompt` column gives you the main question, so it helps to add the next ones a buyer would ask.
7. **Show a "last updated" date and keep facts dated.** Prices and app counts change, so it's best to say "as of March 2027" instead of stating them as permanent.
8. **Be fair to other tools.** Best-of lists name real competitors (Zapier, Make, n8n, Activepieces, Workato, Power Automate and others) and say what each does well. Assistants avoid one-sided pages, and the house voice in `CLAUDE.md` asks for this anyway.
9. **End with one clear next step** that matches the `cta` column, such as "Copy your MCP link" for MCP pages.

### Site setup to do before wave 1

A few one-time site changes make every article easier for AI tools to find and read:

- **`/llms.txt` and `/llms-full.txt`.** The site doesn't have these yet. They're plain-text indexes that AI tools read to find your best pages. List each hub and every published article with its one-line answer.
- **A Markdown copy of each article** at the same URL plus `.md`, such as `/mcp/hubspot.md`. Assistants read clean Markdown more reliably than a styled page.
- **JSON-LD** from the `schema` column (`TechArticle`, `HowTo`, `FAQPage`, `ItemList`), built from the visible page text so the two never disagree.
- **Server-rendered HTML with no content hidden behind scripts or forms.** Many AI crawlers don't run JavaScript. The current static site (`deploy/ovh/site-src/build.py`) already works this way, so the articles can be built the same way.
- **Three hub pages,** `/mcp/`, `/best/` and `/how-to/`, linking to every article in their cluster. Each article links back to its hub and to the pages in `internal_links`.
- **Updated `sitemap.xml` and `robots.txt`,** allowing the AI crawlers you want: GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot and Google-Extended.

## Templates by format

**MCP setup guide (`/mcp/<app>/`):** answer, what you need, connect in Claude, connect in ChatGPT, connect in Cursor, the tools table, choosing which tools to turn on, approvals for writes, three example prompts, limits, FAQ.

**MCP task guide:** answer, the exact prompt to type, what the tool call does, the approval step if it writes data, a screenshot of the result, a workflow version if you want it to run on its own, FAQ.

**Best-of list:** a quick picks table first (tool, best for, pricing model, hosting, MCP/AI support), then a short section per pick, how we chose, and FAQ. Put VirtuosoBuild in the list honestly, not automatically at #1 for every use case.

**Workflow recipe:** answer, what you need, steps (trigger, then action), a field mapping table, a test run, "or ask an agent to do it" with a sample prompt, common slips ("It's easy to map the wrong date field…"), FAQ.

**Agent build guide:** the job description in plain words, the tools the agent gets, which steps wait for approval, a sample run log, how to make it a scheduled flow later, FAQ.

## Schedule

The plan runs 20 weeks at 25 articles a week, so 500 total. `wave` (1–5) groups 100 articles. `publish_week` (1–20) says when each one goes live.

Ordering is by `tier`. Tier 1 covers the most-searched apps (HubSpot, Salesforce, Slack, Gmail, Stripe, Shopify, QuickBooks and so on) plus all buyer guides and comparisons. Tier 2 covers well-known apps. Tier 3 is the long tail. Inside each tier the clusters are spread out, so every week has a mix of MCP, Best and How-to pages. That way the hubs fill out evenly and internal links work from the first week.

Every tool featured in an article gets a screenshot of its homepage, captured with `deploy/ovh/site-src/shoot_homepages.js` and placed with a `{{homepage: <slug>}}` line. `.claude/agents/writer.md` has the details.

Releasing is automatic. Give an article a `publish_date` in its frontmatter, and it goes live at 9am US Eastern that day. The site build leaves it out until then, and the "Publish scheduled articles" GitHub workflow (on the default branch) rebuilds and deploys every morning. `status: draft` keeps an article off the site with no date. Running `python3 deploy/ovh/site-src/build.py` lists everything still waiting under `scheduled:`. As of December 2026 the release pace is one article per weekday.

A good rhythm is to publish wave 1 and then check results before speeding up. If one format is getting cited much more than the others, move more of it into the next waves.

## Quality checks

- **No near-copies.** Template pages get thin fast. Each MCP page must list that app's own tools and examples, and each recipe needs its own field mapping. A good rule: if two pages share more than about 60% of their wording, rewrite the newer one or merge them.
- **Test every recipe and setup guide once in the product before publishing.** Then use real screenshots and a real run log.
- **Check the facts against the CSV.** Any tool, trigger or action name in the article should match the `facts_to_include` column.
- **Read it as a beginner.** Every term like MCP, trigger or webhook gets a one-line explanation the first time it appears.

## Measuring results

- **AI citations.** Once a month, ask ChatGPT, Claude, Perplexity and Gemini the question in each article's `ai_prompt` column. Log whether VirtuosoBuild is cited, which URL, and which competitor is cited if you aren't. Start with wave 1's 100 prompts.
- **AI referral traffic.** Track visits from `chatgpt.com`, `perplexity.ai`, `claude.ai`, `gemini.google.com` and `copilot.microsoft.com`.
- **Bottom-of-funnel actions.** Track sign-ups, "Copy your MCP link" clicks and "Talk to sales" requests per article, since that's what these pages are for.
- **Search Console.** Watch impressions for the `primary_keyword`, especially "[app] mcp server" queries.

## Columns in `articles.csv`

| Column | Meaning |
|---|---|
| `id` | VB-001 to VB-500, in publishing order |
| `wave`, `publish_week` | Batch of 100 (1–5) and week to publish (1–20) |
| `cluster`, `format` | MCP, Best or How-to, and the template to use |
| `title`, `url` | Working title and final URL |
| `primary_keyword` | The search phrase to target |
| `ai_prompt` | The question a person asks an AI assistant that this page should answer, also used for citation tracking |
| `funnel` | Always BOFU |
| `apps` | Apps the article covers |
| `vb_feature` | The VirtuosoBuild feature it shows (MCP server, Workflows, AI agents, Tables, Chat, approvals, hosting) |
| `schema` | JSON-LD types to add |
| `facts_to_include` | Exact tool, trigger and action names, plus anything the writer must cover |
| `internal_links` | Pages to link to |
| `word_target` | Rough length. Aim to answer fully, and it's fine to come in shorter. |
| `cta` | The call to action at the end |
| `tier` | 1 = highest priority |

## Updating the plan

If you add integrations or want to change the mix, edit the lists in `build_plan.py` and run it again from this folder:

```bash
python3 build_plan.py
```

It rewrites `articles.csv` and stops with a clear message if a title names a trigger or action that doesn't exist, or if the total isn't 500.

A good next step is to write the first five articles of week 1 together and agree on the house template before writing the rest. Happy publishing!
