# VirtuosoBuild automation pages: design

Status: approved on December 30, 2026. Nothing here has been built yet.

## What this is for

People search for one specific automation, such as "add closed HubSpot deals to Google Sheets." We want them to land on a page that explains it and opens the flow, almost ready to run, in VirtuosoBuild. The main result we want is sign-ups that start from these pages. The goal is my reading of the request, so please correct it if it's off.

## What we're making

- A new `/automations/` section on virtuosobuild.com, with 100 pages.
- One ready-made flow (template) per page.
- An automatic check that blocks broken or near-copy pages.

| Group | Pages |
|---|---|
| Sales and leads | 30 |
| Support | 20 |
| Payments and stores | 20 |
| Projects and operations | 20 |
| Marketing | 10 |

**Out of scope for now:** a page for each of the 781 apps, translations, and any copying of MorningTelos text.

**This has failed if** pages promise flows that don't work, or Google sees the section as copies of one page.

## What must be true before launch

1. **Each sign-up needs a private company.** The live app has company spaces turned off. The runbook says everyone who signs up today shares one company. Sending search visitors there isn't safe yet. The runbook already has the steps: back up, move existing users, then turn the setting on. This is a change to the live database, so it needs its own go-ahead.
2. **App logins need a real test.** App logins currently go through Activepieces' shared login apps. For each app in the first five pages, we need to connect a test account and see which name appears on the permission screen.

Building the sample pages can start before these are done. Publishing them can't.

## What a visitor sees

1. They open a page, for example `/automations/hubspot-closed-deal-to-google-sheets-and-slack/`.
2. They read a two-sentence answer and see a picture of the flow.
3. They press **Use this flow**.
4. If they're new, a **Create your account** form opens, with a line naming the flow they picked.
5. After sign-up they return to that flow, choose a project, and it's added switched off.
6. They connect their own accounts, fill in the marked details, test it, and turn it on.

Today, signed-out visitors get a "Welcome back" sign-in form with no mention of the flow. The web address does keep their choice when they switch to sign-up. So step 4 needs a small app change. Returning after sign-up, including after confirming an email, looks supported in the code but hasn't been tested with a new account.

## What's on each page

- The answer first, then the flow picture and the button
- What you need, including the account access for each app
- Setup steps using the exact names shown in VirtuosoBuild
- A table showing which detail goes where, with sample data
- Two or three problems specific to these apps, and how to fix them
- One useful variation, such as adding an approval step
- Links to related automations, plus the solution page for that team

Pages follow the voice rules in this repo's CLAUDE.md. Sample names are labelled as made up.

## The first five pages

All five triggers were confirmed in the live app on December 30, 2026. Every action still goes through the automatic check.

| Group | Starts when | Then |
|---|---|---|
| Sales | HubSpot: Updated Deal Stage | Only closed deals: add a Google Sheets row, post in Slack |
| Support | Zendesk: New Ticket | Only urgent tickets: create a Jira issue, post in Slack |
| Payments | Stripe: Invoice Payment Failed | Draft or send a Gmail message, tell Slack |
| Operations | Trello: Card Moved to List | Add a Google Sheets row, post in Slack |
| Marketing | Facebook Leads: New Lead | Add to Mailchimp, post in Slack |

## Choosing the other 95

- Each needs a trigger, at least two apps, and a reason someone would want it.
- Search demand decides the order. We'll check it with keyword data and Google's own results. Many of these searches are small, so a clear job with low volume can still qualify.
- Changing one app name doesn't make a new page. The steps, details and problems must differ too.
- Topics that match a MorningTelos how-to page are skipped.

## Approaches considered

| Approach | Trade-off |
|---|---|
| **Pages with ready-made flows (chosen)** | More work and more to maintain, but each page gives people something they can use |
| Written guides only | Faster, but thinner and easier to see as copies |
| A page for every app pair | Thousands of pages quickly, with the highest risk of near-copies |

## How it fits the current code

These are my calls, open to change. All work is on top of `vb-automations-fork`.

- **Pages:** Markdown files in `deploy/ovh/site-src/content/automations/`, with a new `/automations/` entry in `HUBS` in `articles.py`. The current builder already handles the sitemap, dates and Markdown copies.
- **Flows:** JSON files in `vb/templates/`. The app loads these at start-up. Each template's web address comes from its file name, so file names must not change after launch.
- **One source:** each page names its template file. The builder makes the button link and flow picture from that file, so the page and flow always match.
- **Release order:** all 100 flows go live in the app before their pages do. Pages are released by `publish_date`, about four a day over 25 days. The hourly publisher already exists.
- **In-app gallery:** it grows from 10 templates to 110, so the five groups become its categories.
- **Counting sign-ups:** the button adds a page label to the link, and the app saves it with the new account. Telemetry is off in production, so this needs a small addition.

## Automatic checks

The build stops if any of these fail:

- The app, trigger, action or field doesn't exist in the live app's list.
- A template uses an app version the live app can't load.
- A page has no template, or a template used by a page is missing.
- More than 40% of a page's text matches another page. Shared menus, buttons and footers don't count. 40% is a starting point, and we'll adjust it after the first five.
- A link, picture or app logo is missing.

These checks can't prove a flow works with real accounts. For the first five, we run each flow for real. For the other 95, we run at least one real flow for each app used, and list any that couldn't be tested.

## Steps

1. Turn on private companies (separate go-ahead).
2. Build the checks, the page layout and the sign-up change.
3. Make the five sample pages and flows, test them, and get them reviewed.
4. Choose the other 95 topics and share the list for approval.
5. Write and check them in groups of about 20.
6. Release about four a day.
7. Four weeks after the last page, review the results.

## When to add more

Add more pages only if at least 60% are indexed, search views are growing, and some visitors are adding flows. If fewer than 30% are indexed, stop, then merge or improve the weak pages. Anything in between means improving what's there first. These numbers are my starting points; Google does not publish any.

## Needed from the owner

- Approval of this design
- A go-ahead for turning on private companies
- Google Search Console access for virtuosobuild.com
- Test accounts for HubSpot, Google, Slack, Zendesk, Jira, Stripe, Trello, Facebook Leads and Mailchimp
