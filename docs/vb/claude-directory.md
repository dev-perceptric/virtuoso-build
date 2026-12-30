# Claude directory listing

What to enter at https://claude.ai/directory/manage. Choose **Submit new**, then **MCP connector**. You need a paid Claude plan.

The rules were read on 2026-12-30: https://claude.com/docs/connectors/building/submission and https://claude.com/docs/connectors/building/review-criteria.

## Before you submit

- [ ] The privacy policy is live on virtuosobuild.com. The form needs its address.
- [ ] Company spaces are on, so a new sign-up gets their own company (see the runbook).
- [ ] Someone has added the connector in Claude and called every tool once. The form asks you to confirm this.
- [ ] `hello@virtuosobuild.com` is read regularly.

## 1. Connection

Server address: `https://automations.virtuosobuild.com/mcp/connect`

## 2. Tools

The form reads these by itself. There are 25: 15 look things up and 10 make changes. Every tool has a title and the right labels.

## 3. Listing

- **Name:** VirtuosoBuild
- **One-liner:** Describe a job in your own words and get an automation draft you can review and publish.
- **Description:**

  VirtuosoBuild helps teams automate everyday work across the apps they already use. Tell Claude what you'd like to happen, and it builds the automation for you as a draft.

  With this connector, you can ask Claude to:

  - build a new automation, or change the draft of one you have
  - check a draft for missing settings
  - list your automations and explain why a run failed
  - turn an automation off
  - create tables, and find, add, change or delete their records

  You stay in charge of what runs. Claude can't publish or run an automation, and it can't send messages or change anything in your connected apps through this connector. You test and publish each draft in VirtuosoBuild.

  You'll need a VirtuosoBuild account, which is free to start. When you connect, you choose the one project Claude can use.

- **Categories:** Productivity, plus an automation or business category if the form has one
- **Documentation:** https://virtuosobuild.com/mcp/guides/use-virtuosobuild-in-claude/
- **Privacy policy:** add the address once the page is live
- **Support contact:** hello@virtuosobuild.com
- **Icon:** `packages/web/public/logo-192.png`
- **Page address (slug):** `virtuosobuild`. It can't be changed after publishing.

## 4. Use cases

- Build an automation: "When someone fills in our contact form, save it to a table and tell sales in Slack."
- Find out what went wrong: "Which of my automations failed this week, and why?"
- Work with tables: "Create a table for customer feedback and add these five comments."

Needed before connecting: a VirtuosoBuild account. Reads or writes: both.

## 5. Company

The legal company name, https://virtuosobuild.com, and a contact person. Fill these in yourself.

## 6. Authentication

Sign-in is required. The method is OAuth 2.0, and Claude registers itself, so there is no client ID or secret to enter.

## 7. Data handling

- The API is our own.
- The option lookups (`list_field_options`, `list_linked_field_options` and `get_app_fields`) read choices, such as channel names, from apps the user has connected with their own login.
- Not made for personal health data. No sponsored content.

## 8. Test and launch

Try each of these in Claude. Together they use all 25 tools.

1. "List my automations, my connected apps, my tables and the AI models I can use."
2. "Find the Slack and Schedule apps and show me the fields for posting a channel message. Which channels can I pick?"
3. "Which spreadsheets, sheets and columns can I use for adding a Google Sheets row?"
4. "How do I connect Gmail?"
5. "Build an automation that posts 'Good morning' in Slack every Monday. Then check it."
6. "Show me its steps, and the full settings of the Slack step."
7. "Change the trigger to Tuesday, change the message, add a second step, then delete that second step."
8. Publish it in VirtuosoBuild and test it once. Then: "Show my latest runs and the details of the last one. Now turn that automation off."
9. "Create a table called Test with a name field. Add two records, find them, change one, and delete both."

## 9. Compliance

Read all seven statements yourself before you agree. What the connector does today:

- It can't move money or make images, video or audio.
- It only calls our own API.
- It doesn't ask for chat history or Claude's memory.
- The guide above is public.

## How it is built

`packages/server/api/src/app/vb/mcp`. `connect-tools.ts` holds the list of tools and their wording, and `connect-server.ts` serves them. A sign-in for `/mcp/connect` only works there, so it never opens the full server at `/mcp`. Before adding a tool, check the review rules: no tool that both reads and writes, and nothing that acts in an outside app.
