---
id: VB-005
title: "How to give Claude access to your business apps safely: a 12-step MCP setup"
description: "Add one MCP server to Claude as a custom connector, sign in with OAuth so Claude never sees a password, and start with view-only tools. In VirtuosoBuild you switch tool groups on per project, keep Delete off, and put an approval step inside any flow that changes live data."
url: /mcp/guides/give-claude-access-to-your-business-apps-safely/
ai_prompt: "How do I give Claude access to my business apps safely?"
primary_keyword: "how to give claude access to your business apps safely"
updated: 2026-12-20
schema: TechArticle + HowTo + FAQPage
cta: "Start free trial"
cover: "Connect Claude safely"
---

# How to give Claude access to your business apps safely: a 12-step MCP setup

The safest way to give Claude access to your business apps is through one MCP server you control, where you start Claude on view-only tools, connect only the apps you want it to reach, and keep anything that changes live data behind a person's approval. With VirtuosoBuild, you add one server address to Claude as a custom connector, sign in through your browser so Claude never sees a password, and choose which groups of tools Claude can use in each project.

This guide walks through both sides of the setup and notes which controls need the Enterprise plan.

*Last updated 20 December 2026. VirtuosoBuild screens were checked in the live app on that date, and the Claude steps follow Anthropic's help pages as we read them the same day.*

## MCP, connectors and tools: the words you'll see

- **MCP (Model Context Protocol)** is an open standard that lets an AI assistant use outside tools. An **MCP server** offers the assistant a list of tools it may call.
- A **tool** is one thing the assistant can do, like "list my flows" or "run an action". Some tools only read data. Others write, which means they create, change or delete something.
- A **connector** is what Claude calls an MCP server once you've added it. A **custom connector** is one you add yourself by pasting a server address.
- A **piece** is one app integration in VirtuosoBuild, such as Gmail or HubSpot. A **connection** is your saved sign-in to that app inside a project.
- A **flow** is an automation you build in VirtuosoBuild. It starts with a **trigger** (the event that starts it) and then runs **actions** (the steps that do the work) in your apps.
- An **approval step** is an action that pauses a flow until a person says yes or no.

## What you need to connect Claude to your business apps

- A Claude plan that supports custom connectors. As of December 2026, Anthropic lists Free, Pro, Max, Ultra, Team and Enterprise, with Free limited to one custom connector ([Anthropic help center](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), read 20 December 2026).
- On Claude Team or Enterprise, an Owner to add the connector for your organization. Members then connect with their own accounts.
- A VirtuosoBuild account. The free trial needs no credit card, and the [MCP server](/product/mcp/) is included on every plan as of December 2026.
- A short list of the jobs you want Claude to do, split into "reads" and "writes". It only takes a few minutes, and it tells you which tool groups to switch on later.

## Why giving Claude access to your business apps needs a safety plan

Claude works from what it reads, and text it reads through a tool, like a customer email or a support ticket, can contain instructions. This is called prompt injection. Anthropic's help page warns that malicious servers can hide instructions meant to make Claude act in ways you didn't intend, and asks you to review tool inputs and outputs. So along with "who can use Claude?", it's worth asking "what's the worst a single tool call could do?"

Each step below makes that worst case smaller. You start with tools that only read, limit which app sign-ins Claude can use, put a person in front of risky writes, and keep app passwords out of Claude.

## Other ways to connect Claude to your business apps, and what each does well

| Approach | What it does well | What to watch |
|---|---|---|
| The app maker's own connector, from Claude's connector directory | Often built by the company that makes the app, and quick to add when you need one app | Each app is a separate connector with its own sign-in and tool settings, so a team using ten apps manages ten sets of permissions |
| A local MCP server on your own computer | Good for developers testing tools, or working with files on their machine | Each person sets it up on their own computer. Anthropic notes local servers aren't available in claude.ai, and Advanced research can't call their tools |
| One MCP server from an automation platform, such as VirtuosoBuild | One address reaches 750+ apps plus your flows and tables (as of December 2026), with tool groups you switch on per project | It's one more tool to set up, and because it reaches so much, you'll want to start with as little switched on as you can |

If Claude only needs one app and that app has a well-made connector, the maker's connector is a fine choice. The rest of this guide covers the third option, where you want one place to decide what Claude can do across many apps.

## How to give Claude access to your business apps safely, step by step

1. **Pick the project Claude will work in.** There's one MCP server address for the whole platform, and the tools Claude can use are set per project. A new account starts with **Personal Project**, which is fine for a first test. For team use, it helps to keep a separate project just for Claude, so its tool settings and app sign-ins don't mix with the flows your team already runs. VirtuosoBuild checks the signed-in person's access to the project on every tool call, so Claude can't reach a project that person doesn't belong to.

2. **Connect only the apps you want Claude to reach.** Inside the project, open **Connections** and select **New Connection** to sign in to an app, such as HubSpot or Gmail. When Claude runs an app action, it uses one of that project's connections, so an app you haven't connected there is out of Claude's reach for anything that needs a sign-in. App logins are encrypted when stored and never shown in plain text.

   ![Project Connections page with the New Connection list of apps open](/assets/img/guides/connections-new-connection.webp)

3. **Choose the tool groups.** Select **MCP** in the sidebar, open the **Tools** tab, pick your project with the **Project** picker and stay on the **Built-in** view. VirtuosoBuild sorts its 46 built-in tools into four groups (counts as of December 2026):

   | Group | What it lets Claude do | Tools | Suggested start |
   |---|---|---|---|
   | View | View flows, runs, tables, connections and pieces | 18 | Always on, and it can't be switched off |
   | Edit flows | Create, rename and duplicate flows, and edit drafts | 14 | Off until Claude is helping you build |
   | Publish and run | Publish, test and run flows and actions, and change tables | 10 | Off until you need Claude to act |
   | Delete | Permanently delete flows, tables, fields and records | 4 | Off |

   With only View on, and no flows published as tools yet (step 5), Claude can look things up but can't change anything in VirtuosoBuild or run an action in your apps, which makes a calm first week.

   ![MCP page, Tools tab, Built-in view with the View, Edit flows, Publish and run, and Delete groups](/assets/img/guides/mcp-tools-built-in.webp)

4. **Know how app choice works on your plan.** Switch to the **Pieces** view to see every app Claude could reach (752 as of December 2026). Each one shows its action count and how many of those actions are destructive, for example Google Sheets with 34 actions (5 destructive) and HubSpot with 53 (2). Choosing which pieces connected clients can reach is locked to the Enterprise plan, and the screen links to **Talk to sales**. On other plans, the practical setup is the one above: keep Delete off, keep Publish and run off until you need it, and connect only the apps you want in that project's Connections.

   ![MCP page, Tools tab, Pieces view showing action and destructive counts, with piece selection locked to Enterprise](/assets/img/guides/mcp-tools-pieces.webp)

5. **Give Claude specific jobs as flows.** When you'd rather Claude do one job than have a whole app open, build a flow that starts with the **MCP Tool** trigger. Its name and description are what Claude sees when it picks the tool. Turn on **Wait for Response** and end with a **Reply to MCP Client** step so Claude gets the result back. Once the flow is published, it shows up as a tool for connected clients in that project.

6. **Put an approval step before every risky write.** Approval for risky actions comes from approval steps inside a flow. There's no approval switch on the MCP server itself. In a flow that sends a refund, emails a customer or changes a record, add an approval action before the write, such as Slack's **Request Approval in a Channel**, Gmail's **Request Approval in Email** or Microsoft Teams' **Request Approval in Channel**. The flow pauses until someone answers, so Claude can prepare the work and a person decides whether it happens.

7. **Open the Claude setup.** On the MCP page, open the **Connect** tab and select **Claude**. The server address is `https://automations.virtuosobuild.com/mcp/platform`, the same for every project and every client. The Claude setup shows three steps, and its first step, "Add a custom connector", has an **Add to Claude** button next to the address.

   ![MCP page, Connect tab, with the list of AI clients](/assets/img/guides/mcp-connect-tab.webp)

   ![Claude setup on the Connect tab with the Add to Claude button and the server URL](/assets/img/guides/mcp-claude-setup.webp)

8. **Add the custom connector in Claude.** These steps come from Anthropic's help center as of December 2026:
   - **Pro or Max:** open the connectors page, select **+ Add**, then **Add custom connector**. Paste the server URL, select **Continue**, check the name Claude fills in, choose OAuth under **Sign-in method** and select **Add**.
   - **Team or Enterprise:** an Owner opens **Organization settings > Connectors**, selects **Add**, hovers over **Custom** and selects **Web**, then follows the same steps. Members find the connector, usually labelled "Custom", on their connectors page and select **Connect**.

9. **Sign in and authorize.** VirtuosoBuild's second step reads "Sign in and select Authorize when your browser opens". Claude opens VirtuosoBuild in your browser, you sign in with your own account and select **Authorize**. Sign-in uses OAuth, so Claude never sees your password or an API key. It's worth having each person sign in as themselves: Anthropic notes that on Team and Enterprise plans, a shared API key gives every user the same access.

10. **Set Claude's own tool permissions.** On Team and Enterprise, an Owner can open **Organization settings > Connectors**, select the connector and open its **Tools** tab. Each tool or group can be **Always allow**, **Always ask** (previously called "Needs approval") or **Blocked**, and the settings apply to everyone in the organization ([Anthropic help center](https://support.claude.com/en/articles/11176164), read 20 December 2026). Setting write and delete tools to **Always ask** or **Blocked** gives you a second check on top of VirtuosoBuild's groups. On a personal plan, Anthropic suggests choosing **Allow always** only for tools you trust to run unsupervised, so a good rule is to save it for read tools.

11. **Check that it works.** In Claude, ask: "What VirtuosoBuild tools do you have?" If it lists the tools you expect, you're set. If it lists more than you expected, go back to step 3 and switch a group off.

12. **Keep an eye on who has connected.** The **Connections** tab on the MCP page lists the clients that have signed in and what each can reach. Before anyone connects, it reads "Nothing has connected yet." For flows Claude starts, each project's **Runs** page keeps the run history, so you can see what ran and when.

The same server address and the same three steps work with 14 clients that have guided setup on the Connect tab as of December 2026, including ChatGPT, Claude Code and Cursor, plus any other MCP client.

![Connect tab listing the 14 AI clients with step-by-step setup](/assets/img/guides/mcp-all-clients.webp)

## Limits of connecting Claude to your apps through an MCP server

- **Choosing apps is Enterprise-only.** On other plans, the project's connections and the Publish and run switch are your main limits on app actions.
- **View is always on.** Claude can always view the project's flows, runs, tables, connections and pieces once someone signs in. If a project holds something Claude shouldn't see, keep that work in a different project.
- **Tool groups switch as a whole.** You turn Edit flows, Publish and run or Delete on or off as a group, so you can't allow one tool in a group and block its neighbour from VirtuosoBuild. On Claude Team and Enterprise, Claude's per-tool settings can narrow it further.
- **Approvals live in flows.** There's no approval switch on MCP. A risky action is only held for a person if it runs inside a flow with an approval step.
- **Deletes are permanent.** Delete tools remove flows, tables, fields and records for good, so it's worth leaving that group off.
- **Claude needs to reach the server.** Claude connects to custom connectors from Anthropic's cloud, so the server must be reachable over the public internet on port 443. For servers on a private network, Anthropic describes allowlisting its IP addresses, or an MCP tunnel on Enterprise plans.
- **Research mode can skip the ask.** Anthropic notes that during research, Claude can call connector tools without asking first, and suggests disabling tools that write to outside apps.
- **Prompt injection is still possible.** Settings limit what a tool can do, but they can't stop Claude from reading a misleading instruction inside an email or ticket. Approval steps on writes are the backstop.

## FAQ: giving Claude access to your business apps

### Is it safe to connect Claude to our CRM or accounting app?

It can be, if you limit what Claude can do. Start with only View switched on, connect only the apps you need in that project, give Claude specific jobs as flows, and put an approval step before anything that changes records or moves money.

### Can Claude see our passwords or API keys?

No. You sign in to VirtuosoBuild through your browser with OAuth, so Claude never sees a password or API key. App logins are stored encrypted in the project's connections and never shown in plain text.

### Can I limit Claude to certain apps?

Choosing which pieces connected clients can reach is part of the Enterprise plan, as of December 2026. On other plans, Claude can only run app actions through the connections in the project, so connect only the apps you want there and keep Publish and run off until you need it.

### What's the difference between Claude's "Always ask" and a VirtuosoBuild approval step?

Claude's **Always ask** makes Claude check with the person in the chat before it calls a tool. A VirtuosoBuild approval step pauses a flow and asks a chosen approver, such as a manager in a Slack channel, before the write happens. For money and customer-facing changes, it's worth using both.

### How do I cut back Claude's access quickly?

On the MCP page, open the **Tools** tab, pick the project and switch off Edit flows, Publish and run and Delete. That leaves Claude with view-only tools. On Claude Team or Enterprise, an Owner can also set the connector's tools to **Blocked** for the whole organization.

### Does the MCP server cost extra?

No. As of December 2026, the MCP server is included on every VirtuosoBuild plan.

## Start small: connect Claude to one project first

[Start free trial](https://automations.virtuosobuild.com/sign-up), connect the one or two apps you want Claude to see, and add the connector with only View switched on. Once you're comfortable with what Claude looks up, build your first flow with an approval step. For more on approvals and model keys, see [AI governance](/enterprise/ai-governance/) and [Security](/enterprise/security/).

Have fun setting it up. Starting small usually brings the first win sooner, and it gives everyone time to trust the setup.
