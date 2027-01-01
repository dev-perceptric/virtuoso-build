---
id: VB-011
title: "How to use VirtuosoBuild in Claude: setup, examples and limits"
description: "Add VirtuosoBuild to Claude, sign in once, and describe the job you want off your plate. Claude builds the automation as a draft, and you test and publish it in VirtuosoBuild."
url: /mcp/guides/use-virtuosobuild-in-claude/
ai_prompt: "How do I use VirtuosoBuild in Claude?"
primary_keyword: "use virtuosobuild in claude"
updated: 2026-12-30
schema: TechArticle
cta: "Start free trial"
cover: "VirtuosoBuild in Claude"
---

# How to use VirtuosoBuild in Claude: setup, examples and limits

Once VirtuosoBuild is connected to Claude, you can describe a job in your own words and get a working draft of the automation back. You can also ask what's running, find out why something failed, and look things up in your tables. Setup usually takes a few minutes.

*Last updated 30 December 2026.*

## What you need first

- **A VirtuosoBuild account.** You can [start a free trial](https://automations.virtuosobuild.com/sign-up).
- **A Claude account.** Custom connectors work on every Claude plan, and the Free plan allows one. On Team and Enterprise plans, an Owner adds the connector first, and then each person signs in with their own account.
- **At least one connected app, if your automation needs one.** You can do this later, but it helps to connect it now so Claude can offer your real channels, sheets and folders. In VirtuosoBuild, open **Connections** and choose **New Connection**.

A **connector** is what Claude calls a service it can use. An **automation** is a job that runs by itself: something starts it, and then it works through its steps.

## Connect VirtuosoBuild to Claude

1. In Claude, open **Settings**, then **Connectors**, and choose **Add custom connector**. On a Team or Enterprise plan, an Owner does this under **Organization settings**, then **Connectors**.
2. Paste this address and add the connector:

   `https://automations.virtuosobuild.com/mcp/connect`

3. Choose **Connect**. VirtuosoBuild opens in your browser so you can sign in there, which means Claude never sees your password.
4. Pick the project Claude can use, then select **Authorize**. Claude only sees that one project, so a separate test project is a nice way to start.

To check that it worked, ask Claude: "Use VirtuosoBuild to list my automations." A new project has none yet, so an empty list is a good sign too.

## Things to ask Claude

- "Build an automation that saves every new contact form entry to a table and posts it in our sales channel in Slack."
- "Which of my automations failed this week, and why?"
- "Create a table for customer feedback with a name, a date and a comment."
- "Add a step to my Monday report that emails it to the team."

When Claude builds something, it gives you a link to the draft. Open it, press **Test Flow** to try it with real data, and publish it once you're happy. It can take a couple of rounds to get the details right, and you can ask Claude to change the draft as often as you like.

## What Claude can and can't do here

| Claude can | You do this in VirtuosoBuild |
|---|---|
| Look up automations, runs, connected apps and tables | Connect apps and sign in to them |
| Build new automations as drafts, and edit drafts | Test and publish automations |
| Turn an automation off | Turn it back on |
| Create tables, and add, change or delete their records | Delete tables and automations |

Claude can't send messages, make payments or change anything in your other apps through this connector. A person reviews each draft before it runs, so you get a chance to catch a wrong channel or a missing step.

Deleted table records can't be brought back, so it's worth letting Claude ask you before it deletes. You can set that per tool in Claude's connector settings.

## Your data

When you ask Claude something, the answer from VirtuosoBuild goes to Claude so it can reply. That can include automation settings, run results and table records from the project you picked. Passwords and keys saved for your connected apps aren't included.

To limit what Claude can use, open **MCP** in VirtuosoBuild, then **Tools**, and switch off the groups you don't need.

## Disconnect at any time

In Claude, open the connector and choose to disconnect it. You can also end the access from the other side: in VirtuosoBuild, open **MCP**, then **Connections**, and choose **Revoke** next to Claude.

## If something doesn't work

- **You can't see your project when you sign in.** You may not have access to it yet. Ask a project admin to add you.
- **Claude says it doesn't have permission.** Your role in that project may be view-only. An admin can change it.
- **Claude can't list your channels or sheets.** The app may need to be connected again. Open **Connections** in VirtuosoBuild and check it there.
- **The connection stopped working.** Disconnect it in Claude and connect it again, which gives you a fresh sign-in.

Still stuck? Write to [hello@virtuosobuild.com](mailto:hello@virtuosobuild.com) and tell us what you asked Claude and what came back. We're glad to help.

## Want Claude to run things too?

There's a second address with more tools, including testing, publishing and running actions in your apps. It suits people who are comfortable giving Claude more reach. Our guide to [giving Claude access to your business apps safely](/mcp/guides/give-claude-access-to-your-business-apps-safely/) walks through it step by step.

A good first try is one small job you do every week. Describe it to Claude, open the draft, and see how close it gets. Enjoy getting that time back!
