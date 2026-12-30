# Automation Pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish 100 multi-app automation pages on virtuosobuild.com, each with a ready-made flow that new visitors can sign up and use.

**Architecture:** Pages are Markdown files in the existing Python site builder. Each names one flow file in `vb/templates/`, and the builder makes the button link and flow picture from that file. Offline checks run at build time; a second script compares flows with the live app in CI. Small app changes open the sign-up form with the flow's name and save which page a sign-up came from.

**Tech Stack:** Python 3 standard library (site), React + Vitest (web), Fastify + TypeORM + Vitest (API), GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-30-automation-pages-design.md` on branch `claude/automation-pages-design`

## Global Constraints

- Code branch: `claude/automation-pages`, started from `vb-automations-fork`. Pushing to `vb-automations-fork` deploys the live app, so merge only with the owner's approval.
- No page goes live before company spaces are on and the app logins are tested.
- Every page has `status: draft` until its release date is approved.
- 100 pages: Sales 30, Support 20, Payments 20, Operations 20, Marketing 10. About four a day for 25 days.
- No two pages may share more than 40% of their text.
- Template file names never change after launch, because the web address comes from them.
- App versions in templates match `vb/pieces-allowlist.json`.
- Site scripts use only the Python standard library.
- Copy follows the repo's CLAUDE.md voice rules. Sample names are labelled as made up.
- Commits end with the session's attribution lines.

## Review Focus

- A signed-in visitor presses the button: they go straight to the flow, with no sign-up form (Task 4).
- A new visitor confirms their email in the same browser: they still return to the chosen flow (Task 4).
- The flow in the link was removed: sign-up still works and shows no flow name (Task 4).
- An address in `from` points to another website: no flow lookup happens, and nobody is sent there (Task 4).
- Saving the sign-up source fails: the sign-up still succeeds (Task 5).

## File Map

| File | Job |
|---|---|
| `deploy/ovh/site-src/flows.py` (new) | Read a template; make its ID, link, steps and picture |
| `deploy/ovh/site-src/automation_checks.py` (new) | Offline checks: template pairing, required parts, shared text |
| `deploy/ovh/site-src/check_live_apps.py` (new) | Compare templates with the live app |
| `deploy/ovh/site-src/tests/` (new) | `unittest` tests for the three files above |
| `deploy/ovh/site-src/articles.py`, `build.py` | New section, picture, button, grouped hub |
| `deploy/ovh/site-src/content/automations/*.md` (new) | The pages |
| `vb/templates/auto-*.json` (new) | The flows |
| `packages/web/src/features/authentication/components/auth-landing/` | Sign-up form and flow name |
| `packages/server/api/src/app/vb/sign-up-source/` (new) | Save where a sign-up came from |

---

### Task 1: Read flows for the site

**Files:** Create `flows.py`, `tests/__init__.py`, `tests/test_flows.py` in `deploy/ovh/site-src/`.

**Interfaces — Produces:**
- `template_id(slug: str) -> str`
- `load_template(slug: str) -> dict` (raises `SystemExit` naming the slug if missing)
- `steps(template: dict) -> list[dict]` with keys `app`, `name`, `kind` (`'trigger' | 'action' | 'branch'`), `branch` (branch name or `None`)
- `use_url(slug: str, page_slug: str) -> str`
- `picture(template: dict) -> str` (HTML)

- [ ] **Step 1: Write the failing tests**

```python
class FlowsTest(unittest.TestCase):
    def test_id_matches_the_app(self):
        self.assertEqual(flows.template_id('03-payment-thank-you'), 'vbtplbf6de7aa290c7644')

    def test_steps_keep_order(self):
        s = flows.steps(flows.load_template('03-payment-thank-you'))
        self.assertEqual([(x['app'], x['kind']) for x in s],
                         [('stripe', 'trigger'), ('gmail', 'action'), ('google-sheets', 'action')])

    def test_steps_inside_a_branch_carry_its_name(self):
        s = flows.steps(flows.load_template('08-form-reply-approval'))
        self.assertIn('Approved', [x['branch'] for x in s])

    def test_use_url(self):
        self.assertEqual(flows.use_url('03-payment-thank-you', 'stripe-page'),
            'https://automations.virtuosobuild.com/sign-up?from=%2Ftemplates%2Fvbtplbf6de7aa290c7644'
            '&utm_source=automation-page&utm_content=stripe-page')

    def test_missing_template_names_the_slug(self):
        with self.assertRaisesRegex(SystemExit, 'nope'):
            flows.load_template('nope')

    def test_picture_escapes_names_and_describes_steps(self):
        t = flows.load_template('03-payment-thank-you')
        t['flows'][0]['trigger']['displayName'] = '<b>'
        self.assertNotIn('<b>', flows.picture(t))
        self.assertIn('Add a row to the sheet', flows.picture(t))
```

- [ ] **Step 2:** Run `cd deploy/ovh/site-src && python3 -m unittest discover -s tests -t .`. Expected: import error for `flows`.
- [ ] **Step 3: Implement.** ID is `'vbtpl'` plus the first 16 hex characters of the SHA-256 of the slug, matching `official-templates.ts`. Walk `nextAction` and a router's `children`. The picture is an ordered list with `class="flow-pic"`; app logos have empty `alt` text because the step name follows.
- [ ] **Step 4:** Run the tests again. Expected: 6 pass.
- [ ] **Step 5:** Commit: `Read flow templates for automation pages`

### Task 2: The `/automations/` section

**Files:** Modify `articles.py`, `build.py`, `../site/assets/css/site.css`. Create `tests/test_automation_pages.py`.

**Interfaces — Consumes:** Task 1. **Produces:** front matter keys `template` and `group` (`Sales | Support | Payments | Operations | Marketing`); body marker `{{flow}}`; `articles.expand_flow(a: dict) -> str`; `articles.GROUPS: list[str]`.

- [ ] **Step 1: Write the failing tests**
  - `test_flow_marker_becomes_picture_and_button`: output contains `class="flow-pic"`, the `use_url`, and the text `Use this flow`.
  - `test_markdown_copy_has_a_plain_link`: the `.md` copy contains `[Use this flow](https://automations.virtuosobuild.com/sign-up?` and no `{{flow}}`.
  - `test_hub_groups_pages`: two pages in different groups appear under `Sales` and `Support` headings, in `GROUPS` order.
  - `test_empty_hub_is_not_published`: with only drafts, `/automations/` is absent from the sitemap and `known`.
  - `test_related_prefers_same_group`: a Sales page lists Sales pages first.
- [ ] **Step 2:** Run the tests. Expected: 5 new failures.
- [ ] **Step 3: Implement.** Add this `HUBS` entry:

```python
'/automations/': {
    'title': 'Automations',
    'eye': 'Automations',
    'h1': 'Ready-made automations for the apps you already use.',
    'lede': 'Pick a job, open the flow and connect your own accounts. Each guide shows what goes where, so you can check it before you turn it on.',
    'desc': 'Ready-made automations with step-by-step guides. Open a flow in VirtuosoBuild, connect your apps and test it before you turn it on.',
},
```

  Once the hub has live pages, link it from the integrations page and each matching solution page. Payments links to Finance.
- [ ] **Step 4:** Run the tests, then `python3 build.py`. Expected: tests pass; `git status` shows no changes to existing pages.
- [ ] **Step 5:** Commit: `Add the automations section to the site`

### Task 3: Quality checks

**Files:** Create `automation_checks.py`, `check_live_apps.py`, `tests/test_automation_checks.py`, `tests/test_check_live_apps.py`. Modify `build.py`, `.github/workflows/vb-checks.yml`.

**Interfaces — Produces:**
- `automation_checks.shared_text(a: str, b: str) -> float`
- `automation_checks.problems(pages: list[dict]) -> list[str]` (drafts included)
- `check_live_apps.problems(template: dict, piece: Callable[[str, str], dict | None]) -> list[str]`

- [ ] **Step 1: Write the failing tests**
  - `shared_text` gives `1.0` for equal text, `0.0` for unrelated text, and ignores case and punctuation.
  - `problems` reports: a pair above `0.40`, a missing template, an unknown group, a missing `{{flow}}`, a missing table, two pages using one template, a missing logo.
  - `test_live`: unknown app or version, trigger, action and input name each give one problem naming the template and step.
  - `test_live_sample_data`: `{{trigger['nope']}}` is a problem when the trigger has sample data without `nope`, and is a printed warning when it has none.
- [ ] **Step 2:** Run the tests. Expected: failures for missing modules.
- [ ] **Step 3: Implement.** Shared text is the number of common 5-word runs divided by the smaller page's count, after removing `{{flow}}` and Markdown marks. `build.py` stops on any offline problem. The live script reads `https://automations.virtuosobuild.com/api/v1/pieces/<name>?version=<version>`, tries each request three times, and checks `auto-*` templates.
- [ ] **Step 4:** Add two CI steps after checkout: the unit tests, and `python3 deploy/ovh/site-src/check_live_apps.py`. The hourly publisher does not call the live script, so a network problem can't block a release.
- [ ] **Step 5:** Run everything. Expected: tests pass, and the live script prints `0 problems`.
- [ ] **Step 6:** Commit: `Check automation pages before they publish`

### Task 4: Sign-up that remembers the flow

**Files:** Modify `auth-landing/auth-drawer-body.tsx`, `packages/web/src/lib/navigation-utils.tsx`, `packages/web/src/app/routes/sign-up/index.tsx`. Create `auth-landing/chosen-flow.tsx`, `packages/web/test/vb/chosen-flow.test.tsx`.

**Interfaces — Produces:** `templateIdFromPath(from: string | null): string | null`; `safeRedirectPath(from: string | null): string`; `<ChosenFlow />`; query value `mode=signup`.

- [ ] **Step 1: Write the failing tests**
  - `templateIdFromPath('/templates/vbtplabc')` is `'vbtplabc'`; `null`, `/flows` and `https://evil.test/templates/x` give `null`.
  - `safeRedirectPath` keeps `/templates/x?a=1`, and returns `/` for `null`, `https://evil.test` and `//evil.test`.
  - `/sign-up?from=/templates/x` shows `Create your account` and `You picked: <template name>`.
  - `/sign-in?from=/templates/x` still shows `Welcome back`.
  - A failed template request shows the form with no `You picked` line.
  - A signed-in visitor goes to `/templates/x` without seeing the form.
  - After `pendingRedirect.remember('/templates/x')`, `takeSignInPath()` includes that path.
- [ ] **Step 2:** Run `cd packages/web && npx vitest run test/vb/chosen-flow.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** `/sign-up` forwards to `/sign-in` with its search plus `mode=signup`, and the card opens on sign-up when that is set. `useRedirectAfterLogin` uses `safeRedirectPath`. `ChosenFlow` reads the public `GET /v1/templates/:id`. Mark changes to upstream files with `VB-SEAM`.
- [ ] **Step 4:** Run `npx vitest run test/vb`. Expected: PASS.
- [ ] **Step 5:** Commit: `Keep the chosen flow through sign-up`

### Task 5: Save where sign-ups come from

**Files:** Create `sign-up-source.entity.ts` and `sign-up-source.ts` in `packages/server/api/src/app/vb/sign-up-source/`, the migration `database/migration/postgres/vb/1900000000013-VbSignUpSource.ts`, and `packages/server/api/test/vb/sign-up-source.test.ts`. Modify `authentication.controller.ts`, `database-connection.ts` and `postgres-connection.ts`.

**Interfaces — Produces:** table `vb_sign_up_source` (`id`, `created`, `updated`, `userId` unique with cascade delete, `source`, `page`); `signUpSource.save({ userId, attribution, log }): Promise<void>`.

- [ ] **Step 1: Write the failing tests**
  - Sign-up with `utm_source: 'automation-page'` and `utm_content: 'x'` saves one row with those values.
  - Password sign-in that finishes a sign-up, and `/complete-sign-up`, save it too.
  - No attribution saves no row. Saving twice keeps the first row.
  - When saving throws, sign-up still returns 200.
- [ ] **Step 2:** Run the test file with the env setup from `vb-checks.yml`. Expected: FAIL.
- [ ] **Step 3: Implement.** Follow `vb/approvals/approval.entity.ts` and `1900000000012-VbChatCards.ts`. Call `save` through `rejectedPromiseHandler` in the three places that call `identifySignUp`. Only `utm_source` and `utm_content` are stored.
- [ ] **Step 4:** Run all of `test/vb`. Expected: PASS.
- [ ] **Step 5:** Commit: `Save which page a sign-up came from`

Flows already store `templateId`, so counting added flows needs no new code. Add one query for each number to `docs/vb/runbook.md`.

### Task 6: The five sample flows

**Files:** Create five templates. Modify `packages/server/api/test/vb/templates.test.ts` (10 becomes 15) and the 10 existing templates' categories if needed, so the gallery shows the five groups.

| File in `vb/templates/` | Trigger | Actions |
|---|---|---|
| `auto-hubspot-closed-deal-sheets-slack.json` | `hubspot` `deal-stage-updated` | `google-sheets` `insert_row`; `slack` `send_channel_message` |
| `auto-zendesk-urgent-ticket-jira-slack.json` | `zendesk` `new_ticket` | Router on urgent; `jira-cloud` `create_issue`; `slack` `send_channel_message` |
| `auto-stripe-failed-invoice-gmail-slack.json` | `stripe` `invoice_payment_failed` | `gmail` `send_email` with `draft: true`; `slack` `send_channel_message` |
| `auto-trello-card-moved-sheets-slack.json` | `trello` `card_moved_to_list` | `google-sheets` `insert_row`; `slack` `send_channel_message` |
| `auto-facebook-lead-mailchimp-slack.json` | `facebook-leads` `new_lead` | `mailchimp` `add_member_to_list`; `slack` `send_channel_message` |

- [ ] **Step 1:** Change the count test to 15 and expect categories `Sales`, `Support`, `Payments`, `Operations`, `Marketing`. Run it. Expected: FAIL.
- [ ] **Step 2:** Write the five files, using `03-payment-thank-you.json` and the router in `08-form-reply-approval.json` as patterns. The closed stage is chosen in the HubSpot trigger, so it needs no router. New Mailchimp contacts use `status_if_new: 'pending'`, so people confirm before they get emails.
- [ ] **Step 3:** Run the template tests, `bun test scripts/vb` and `check_live_apps.py`. Expected: PASS and `0 problems`.
- [ ] **Step 4:** Commit: `Add five ready-made automations`

### Task 7: The five sample pages

**Files:** Create five Markdown files in `content/automations/`, and `facebook-leads.png` in the site's logo folder (from the live app's `logoUrl`).

Page addresses:
- `/automations/hubspot-closed-deal-to-google-sheets-and-slack/`
- `/automations/urgent-zendesk-ticket-to-jira-and-slack/`
- `/automations/failed-stripe-invoice-email-and-slack-alert/`
- `/automations/trello-card-moved-to-google-sheets-and-slack/`
- `/automations/facebook-lead-to-mailchimp-and-slack/`

- [ ] **Step 1:** Write each page in the spec's order: answer, `{{flow}}`, what you need, setup, details table, app-specific problems, one variation, next step. Take field names from the live app. Set `status: draft`.
- [ ] **Step 2:** Run the voice pass from CLAUDE.md, with the warm-tone skill last. Recheck every app, step and field name afterwards.
- [ ] **Step 3:** Build a preview copy with the five pages shown. Check them at 390 px and 1280 px wide, by keyboard, and with links clicked. Expected: no sideways scrolling, no broken links, no check problems.
- [ ] **Step 4:** Commit: `Add five sample automation pages`

### Task 8: Real-world test and review

- [ ] **Step 1:** Push the branch. Expected: `VirtuosoBuild checks` passes.
- [ ] **Step 2 (owner approval):** Turn on company spaces with the runbook, including the backup and dry run.
- [ ] **Step 3 (owner approval):** Merge the app changes and flows. Pages stay drafts.
- [ ] **Step 4:** With a new test account, go from a page link through sign-up and email confirmation to the added flow. Confirm the flow is off, and that the account can't see other companies.
- [ ] **Step 5:** Connect the test accounts. Record the name on each permission screen, run each flow once, and compare the result with its page.
- [ ] **Step 6:** Fix what differs, then send the five pages for review. **Stop here until they're approved.**

### Task 9: Choose the other 95

**Files:** Create `docs/marketing/automation-topics.csv` with columns `slug, group, trigger, actions, reason, keyword, monthly_searches, results_checked, publish_date`.

- [ ] **Step 1:** List about 150 ideas from live triggers and actions. Remove any that match a MorningTelos how-to page or differ only by app name.
- [ ] **Step 2:** Add search data and look at Google's results for each. Tell the owner the lookup cost before paid keyword calls.
- [ ] **Step 3:** Keep 95, which fills the groups to 30/20/20/20/10 with the first five. Check names with the live app.
- [ ] **Step 4:** Send the list for approval. **Stop here until it's approved.**

### Task 10: Build in groups of about 20

Repeat for five groups (19 pages each):

- [ ] **Step 1:** Write the flows, update the count test, and run Task 6's checks.
- [ ] **Step 2:** Write the pages with Task 7's steps.
- [ ] **Step 3:** Read each page against its flow. A different reviewer reads at least five per group.
- [ ] **Step 4:** Run each app in at least one real flow. List any app that couldn't be tested; its pages stay drafts until the owner decides.
- [ ] **Step 5:** Commit, push and wait for the checks to pass.

### Task 11: Release and measure

- [ ] **Step 1 (owner approval):** Merge all flows and confirm each template link opens.
- [ ] **Step 2:** Set `publish_date` to four pages a day, with groups mixed, and remove `status: draft`. Merge.
- [ ] **Step 3:** After the first release, check the live pages, hub, sitemap and buttons.
- [ ] **Step 4:** Four weeks after the last page, report indexed pages, search views, sign-ups by page and flows added. Follow the spec's 60% and 30% rules.
