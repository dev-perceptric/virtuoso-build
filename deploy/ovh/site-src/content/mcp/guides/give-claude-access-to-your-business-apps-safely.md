---
id: VB-005
title: "How to give Claude access to your business apps safely"
description: "Connect Claude to your apps through one MCP server you control: start with view-only tools, give each team its own project, put writes behind an approval step, keep app logins out of Claude, and check the activity log. In VirtuosoBuild, each person signs in with their own account and Claude can only do what their role allows."
url: /mcp/guides/give-claude-access-to-your-business-apps-safely/
ai_prompt: "How do I give Claude access to my business apps safely?"
primary_keyword: "how to give claude access to your business apps safely"
updated: 2026-12-20
schema: TechArticle + FAQPage
cta: "Start free"
---

# How to give Claude access to your business apps safely

The safest way to give Claude access to your business apps is through one MCP server you control, where you choose each tool Claude can use, start with view-only access, and make anything that changes live data wait for a person's approval. Keep app logins out of Claude itself, give each team its own set of tools, and read the activity log for the first few weeks so you can see what Claude really does.

This guide shows how to set that up with Claude's custom connectors and a VirtuosoBuild MCP server, and what other approaches do well.

*Last updated 20 December 2026. Claude's settings can change, so the Claude steps below are dated to Anthropic's help pages as we read them in December 2026.*

## The words you'll see

- **MCP (Model Context Protocol)** is an open standard that lets an AI assistant use outside tools. An **MCP server** offers the assistant a list of tools it may call.
- A **tool** is one thing the assistant can do, like "find a customer" or "create an invoice". Some tools only read data. Others write, which means they create, change or delete something.
- A **connector** is what Claude calls an MCP server once you've added it. A **custom connector** is one you add yourself by pasting a server link.
- A **flow** is an automation you build in VirtuosoBuild. It starts with a **trigger** (the event that starts it) and then runs **actions** (the steps that do the work) in your apps.
- An **approval step** pauses a flow until a person says yes or no.

## What you need

- A Claude plan that supports custom connectors. As of December 2026, Anthropic lists Free, Pro, Max, Ultra, Team and Enterprise, with Free limited to one custom connector ([Anthropic help center](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), read 20 December 2026).
- On Claude Team or Enterprise, an Owner to add the connector for your organization. Members then connect with their own accounts.
- A VirtuosoBuild account. The free plan needs no credit card, and the [MCP server](/product/mcp/) is included on every plan as of December 2026.
- A short list of the jobs you want Claude to do, split into "reads" and "writes". It's quick to write, and it makes every later choice easier, because you'll know which tools to switch on.

## Why "safely" needs a plan

Claude works from what it reads, and text it reads through a tool, like a customer email or a support ticket, can contain instructions. This is called prompt injection. Anthropic's help page warns that malicious servers can use it and asks you to review tool inputs and outputs. So along with "who can use Claude?", it's worth asking "what's the worst a single tool call could do?"

Every step below makes that worst case smaller: view-only tools to start, one project per team, approvals before writes, app logins that stay out of Claude, and a record you can check.

## Other ways to connect Claude, and what they do well

| Approach | What it does well | What to watch |
|---|---|---|
| The app maker's own connector, from Claude's connector directory | Often built by the company that makes the app, and quick to add when you need one app | Each app is a separate connector with its own sign-in and tool settings, so a team using ten apps manages ten sets of permissions |
| A local MCP server on your own computer | Good for developers testing tools, or working with files on their machine | Each person sets it up on their own computer. Anthropic notes that Claude's Research mode doesn't support local MCP servers |
| One MCP server from an automation platform, such as VirtuosoBuild | One link reaches many apps, with roles, approvals and an activity log in one place | It's one more tool to set up, and you'll want to choose its tools with care since it reaches so much |

If Claude only needs one app and that app has a well-made connector, the maker's connector is a fine choice. The rest of this guide covers the third option, where you want one place to decide what Claude can do across many apps.

## Step by step: connect Claude to VirtuosoBuild safely

1. Give each team its own project. In VirtuosoBuild, each team works in its own project, and one team can't see another team's flows or data. People only see the projects they belong to, and Claude, signed in as that person, can only reach those projects. So if you add each person only to their team's project, their Claude stays inside that team's apps. `[verify: exact screen and button name for creating a project]`

2. Connect the apps inside that project. Sign in to each app once, such as HubSpot or Stripe. App logins and keys are encrypted when stored and never show in plain text. When a tool runs, it names the connection and the key is used inside the step, so Claude never sees it. `[screenshot: Connections list showing masked keys]`

3. Open the MCP page and pick the project. Select **MCP** in the sidebar, then the **Tools** tab, and pick your project. The tools are grouped by what they can do. `[screenshot: MCP page, Tools tab, with the tool groups listed]`

   | Group | What it lets Claude do | Suggested start |
   |---|---|---|
   | View | View flows, runs, tables, connections and pieces | Always on, since other tools need it |
   | Edit flows | Create, rename and duplicate flows, and edit drafts | Off |
   | Publish and run | Publish, test and run flows and actions, and change tables | Off at first |
   | Delete | Permanently delete flows, tables, fields and records | Off |
   | Platform admin | Read and change platform settings (platform admins only) | Leave changing settings off |

   Open a group to switch single tools on or off. Turning a tool off stops MCP clients from calling it. If you turn on Delete tools, VirtuosoBuild asks you to confirm, since deleted items can't be restored.

4. Check which apps the project can reach. Under **Tools**, switch to **Pieces** (a piece is one app integration). Each app shows how many actions it has, and a badge marks actions that can delete or overwrite data. These app actions run through one tool called **Run action** in the Publish and run group, so while that's off, Claude can see the list but every call fails. That's a sensible first week.

5. Give Claude specific jobs as flows. Instead of opening up a whole app, build a flow that does one job and start it with the **MCP Tool** trigger. Its **Name** and description are what Claude sees, and turning on **Wait for Response** makes Claude wait until a **Reply to MCP Client** step sends back the result. Flows with this trigger show up as tools under **Your Flows**. This is how you grant one action instead of a whole app. `[verify: whether flows with the MCP Tool trigger still run when the Publish and run group is off]`

6. Put an approval step before every write. Inside a flow that refunds, emails a customer or changes a record, add an approval action before the write, such as Slack's **Request Approval in a Channel**, Gmail's **Request Approval in Email** or Microsoft Teams' **Request Approval in Channel**. The flow pauses until someone answers, so Claude can prepare the work and a person decides whether it happens.

7. Copy the server link. On the MCP page, open the **Connect** tab and copy the **Server URL**. If you pick Claude there, an **Add to Claude** button opens Claude's custom connector form with the link filled in. `[screenshot: Connect tab with Claude selected and the Add to Claude button]`

8. Add the connector in Claude. Steps from Anthropic's help center as of December 2026:
   - **Pro or Max:** open the connectors page, select **+ Add**, then **Add custom connector**. Paste the URL, select **Continue**, check the name, confirm the **Sign-in method** and select **Add**.
   - **Team or Enterprise:** an Owner opens **Organization settings > Connectors**, selects **Add**, hovers over **Custom** and selects **Web**, then follows the same steps. Members find the connector, usually labelled "Custom", on their connectors page and select **Connect**.

9. Sign in with your own account. Claude opens VirtuosoBuild in your browser. Sign in and select **Authorize**. Each person signs in as themselves, and Claude acts with that person's permissions. Avoid a shared API key in Claude's request headers: Anthropic notes that on Team and Enterprise plans a shared key gives every user the same access.

10. Set Claude's own tool permissions. On Team and Enterprise, an Owner can open **Organization settings > Connectors**, select the connector and open its **Tools** tab. Each tool can be **Always allow**, **Always ask** (previously called "Needs approval") or **Blocked**, and the restrictions apply to everyone in the organization ([Anthropic help center](https://support.claude.com/en/articles/11176164), read 20 December 2026). Set write and delete tools to **Always ask** or **Blocked**. On a personal plan, Claude shows you a tool approval request, and Anthropic suggests choosing **Allow always** only for servers you trust. It's worth saving that for read tools, so every write still asks you first.

11. Check that it works. In Claude, ask: "What VirtuosoBuild tools do you have?" If it lists your tools, you're set. If it lists more than you expected, go back to step 3.

12. Review the record every week at first. Platform admins can open **MCP Server > Activity**, which lists app actions run by MCP clients like Claude, with when it ran, which client, which member, what ran, the project and whether it succeeded, plus the input and output. Flow runs keep each step's input and output in run history. On the MCP page, the **Connections** tab shows every signed-in client, and **Revoke access** ends one right away. `[screenshot: MCP Activity table with Client, Member, Ran and Result columns]`

## Who can do what

Claude doesn't get more access than the person who signed in. VirtuosoBuild checks that person's role in each project on every tool call. As of December 2026 the built-in roles are:

| Role | In the project | Through Claude |
|---|---|---|
| Admin | Everything, including billing | Can use the tools you've switched on |
| Editor | Build and publish flows | Can use the tools you've switched on |
| Viewer | Read only | Can view, but can't run app actions |

So a simple way to start read-only is to have people connect Claude with a Viewer role, then move them to Editor once the team is comfortable. `[verify: whether project roles are available on every plan]`

Anthropic describes the same rule on Claude's side: its connector restrictions only narrow access, and a person still needs permission in the app itself to make a change.

## Limits

- **The activity log covers app actions only.** MCP Activity lists app actions run by MCP clients. Other tool calls, such as viewing a flow, aren't logged there.
- **Approvals wait indefinitely.** An approval step has no built-in timeout. If nobody answers, the flow stays paused, so pick an approver who checks that channel.
- **Deletes are permanent.** Delete tools can't be undone, which is why they start off and ask you to confirm.
- **Sign-ins expire.** Connections expire 30 days after sign-in, and people will need to sign in again. That's handy for safety, though it can surprise users.
- **Claude needs to reach your server.** Claude connects to custom connectors from Anthropic's cloud, so the server link must be reachable from the internet. `[verify: how this works for a private instance]`
- **Prompt injection is still possible.** Settings limit what a tool can do, but they can't stop Claude from reading a misleading instruction inside an email or ticket. Approvals on writes are the backstop.
- **Claude's own controls vary by plan.** The organization-wide **Always allow / Always ask / Blocked** settings are for Team and Enterprise Owners, as of December 2026.

## FAQ

### Is it safe to connect Claude to our CRM or accounting app?

It can be, if you limit what Claude can do. Start with view-only tools, give it specific jobs as flows instead of the whole app, and put an approval step before anything that changes records or moves money. Then review the activity log for the first few weeks.

### Can Claude see our passwords or API keys?

Not through VirtuosoBuild. App logins are encrypted, and a tool uses the key inside the step without ever showing it. Each person signs in to the MCP server with their own account, so no key needs to be pasted into Claude.

### What's the difference between Claude's "Always ask" and a VirtuosoBuild approval step?

Claude's **Always ask** makes Claude check with the person in the chat before it calls a tool. A VirtuosoBuild approval step pauses the flow and asks a chosen approver, such as a manager in a Slack channel, before the write happens. For money and customer-facing changes, it's worth using both.

### How do I cut off Claude's access quickly?

On the MCP page, open **Connections** and select **Revoke access** for that client, or switch the tools off on the **Tools** tab. You can also switch the server off at any time. `[verify: exact control for switching the whole server off]` In Claude, you can remove the connector.

### Does the MCP server cost extra?

No. As of December 2026, the MCP server is included on every VirtuosoBuild plan.

## Start with one team

[Start free](https://automations.virtuosobuild.com/sign-up), make a project for one team, and connect Claude with view-only tools. Once you've read a week of activity, add your first flow with an approval step. For more on roles, approvals and model keys, see [AI governance](/enterprise/ai-governance/) and [Security](/enterprise/security/).

Have fun setting it up. Starting small usually brings the first win sooner, and it gives everyone time to trust the setup.
