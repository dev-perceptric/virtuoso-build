---
id: VB-008
title: "How to give ChatGPT access to your company tools safely: an 11-step MCP setup"
description: "Add one MCP server to ChatGPT as a custom plugin, sign in with OAuth so ChatGPT never sees a password, and start with view-only tools. As of December 2026, OpenAI lists custom MCP servers for ChatGPT Business and Enterprise/Edu on the web, and in VirtuosoBuild you choose tool groups per project and put approval steps in flows that change live data."
url: /mcp/guides/give-chatgpt-access-to-your-company-tools/
ai_prompt: "How do I give ChatGPT access to my company tools?"
primary_keyword: "how to give chatgpt access to your company tools"
updated: 2026-12-20
schema: TechArticle + FAQPage
cta: "Start free trial"
cover: "Connect ChatGPT to your apps"
publish_date: 2026-12-23
---

# How to give ChatGPT access to your company tools safely: an 11-step MCP setup

You give ChatGPT access to your company tools by adding an MCP server to ChatGPT as a custom plugin, signing in once, and choosing which tools it may use. With VirtuosoBuild, one server address reaches 750+ apps plus your flows and tables (as of December 2026), and you decide per project whether ChatGPT can only look things up or can also change things.

This guide covers both sides, so your team can ask ChatGPT about real company data while a person still signs off on anything risky.

*Last updated 20 December 2026. VirtuosoBuild screens were checked in the live app on that date. The ChatGPT steps follow OpenAI's help center as we read it the same day.*

## MCP, plugins and tools: the words you'll see when you connect ChatGPT

- **MCP (Model Context Protocol)** is an open standard that lets an AI assistant use outside tools. An **MCP server** offers the assistant a list of tools it can call.
- A **tool** is one thing the assistant can do, like "list my flows" or "run an action". Read tools only look. Write tools create, change or delete something.
- In ChatGPT, a **plugin** packages apps and skills together, and an **app** is the part that connects ChatGPT to an outside service. When you add a custom MCP server, ChatGPT turns it into a plugin for you.
- In VirtuosoBuild, a **piece** is one app integration, such as Gmail or HubSpot, and a **connection** is your saved sign-in to that app inside a project.
- A **flow** is an automation. It starts with a **trigger** (the event that starts it) and runs **actions** (the steps that do the work). An **approval step** is an action that pauses a flow until a person says yes or no.

## What you need to give ChatGPT access to your company tools

- **A ChatGPT plan that allows custom MCP servers.** As of December 2026, OpenAI lists custom MCP server connections for ChatGPT Business and Enterprise/Edu, on ChatGPT web ([OpenAI help center](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt), read 20 December 2026). The same page says you can't connect one from mobile. It doesn't cover personal plans such as Plus or Pro, so if you're on one of those, check OpenAI's help center for your plan first.
- **The right ChatGPT role.** On Business, only admins and owners can create and publish plugins for custom MCP servers. On Enterprise/Edu, admins and owners can, and admins can give selected members the **Create plugins with MCPs** permission through role-based access control (RBAC).
- **A VirtuosoBuild account.** The free trial needs no credit card, and the [MCP server](/product/mcp/) is included on every plan as of December 2026.
- **A short list of jobs for ChatGPT, split into reads and writes.** It takes a few minutes, and it tells you which tool groups to switch on later.

## Why giving ChatGPT access to company tools needs a safety plan

ChatGPT acts on what it reads, and a customer email or support ticket it reads through a tool can contain instructions meant to steer it. This is called prompt injection, and OpenAI's own page warns that connecting unsafe or untrusted MCP servers can raise that risk. OpenAI also says you're responsible for checking that a custom app is safe and suitable before you publish it to your workspace.

So it helps to ask a second question beside "who can use this?": what's the worst one tool call could do? Every step below makes that worst case smaller. You start ChatGPT on tools that only read, connect only the apps it needs, and put a person in front of risky writes.

## Ways to give ChatGPT access to your company tools, and what each does well

| Approach | What it does well | What to watch |
|---|---|---|
| ChatGPT's own apps, such as Google Drive, Slack, SharePoint, Microsoft Teams, Outlook, GitHub, Box and Notion | Built for ChatGPT and quick to connect. Admins manage access and, for many apps, which actions are allowed. Google Drive and Microsoft Teams add content limits on Enterprise | Each app is connected and managed on its own, and you're limited to the apps OpenAI offers |
| An app maker's own MCP server | Often built by the company that makes the app. OpenAI says admins can connect vendor-built and open-source servers | Each server has its own sign-in and tool list to review and publish |
| Zapier MCP | Reaches 10,000+ apps, keeps your app logins with Zapier and out of the model, and can build Zaps that keep running after the chat ends ([zapier.com/mcp](https://zapier.com/mcp), read 20 December 2026) | Runs on your Zapier account and plan, so check its task usage |
| Building your own server with OpenAI's Apps SDK | The most control, including your own interface inside ChatGPT. OpenAI's Secure MCP Tunnel can reach servers on a private network | Needs developers, and you maintain it. The Apps SDK is in preview as of December 2026 |
| One MCP server from an automation platform, such as VirtuosoBuild | One address reaches 750+ apps plus your flows and tables, with tool groups you switch on per project | One more tool to set up. Because it reaches so much, start with as little switched on as you can |

If ChatGPT only needs Google Drive or Slack, ChatGPT's own app is a fine choice and the quickest start. The rest of this guide covers the last option, where you want one place to decide what ChatGPT can do across many apps and your own flows.

## How to give ChatGPT access to your company tools safely, step by step

### Set up the VirtuosoBuild side first: project, apps and tool groups

1. **Pick the project ChatGPT will work in.** VirtuosoBuild has one MCP server address for the whole platform, and the tools a client can use are set per project. A new account starts with **Personal Project**, which is fine for a test. For team use, try a separate project just for ChatGPT, so its tool settings and app sign-ins stay apart from the flows your team already runs.

2. **Connect only the apps ChatGPT should reach.** In the project, open **Connections** and select **New Connection** to sign in to an app such as HubSpot or Gmail. App actions run through the project's connections, so an app you haven't connected there stays out of reach for anything that needs a sign-in. App logins are encrypted when stored and never shown in plain text.

   ![Project Connections page with the New Connection list of apps open](/assets/img/guides/connections-new-connection.webp)

3. **Choose the tool groups.** Select **MCP** in the sidebar, open the **Tools** tab, pick your project with the **Project** picker and stay on the **Built-in** view. The 46 built-in tools sit in four groups (counts as of December 2026):

   | Group | What it lets ChatGPT do | Tools | Good starting setting |
   |---|---|---|---|
   | View | View flows, runs, tables, connections and pieces | 18 | Always on, can't be switched off |
   | Edit flows | Create, rename and duplicate flows, and edit drafts | 14 | Off until ChatGPT helps you build |
   | Publish and run | Publish, test and run flows and actions, and change tables | 10 | Off until you need ChatGPT to act |
   | Delete | Permanently delete flows, tables, fields and records | 4 | Off |

   With only View on, ChatGPT can answer questions about your setup but can't change anything, which gives your team a low-stakes first week.

   ![MCP page, Tools tab, Built-in view with the View, Edit flows, Publish and run, and Delete groups](/assets/img/guides/mcp-tools-built-in.webp)

4. **Check how app choice works on your plan.** Switch to the **Pieces** view to see every app a client could reach (752 as of December 2026), each with its action count and how many actions are destructive. HubSpot, for example, shows 53 actions with 2 destructive. Choosing which pieces connected clients can reach is locked to the Enterprise plan, and the screen offers **Talk to sales**. On other plans, your limits are the project's connections plus the Publish and run and Delete switches.

   ![MCP page, Tools tab, Pieces view showing action and destructive counts, with piece selection locked to Enterprise](/assets/img/guides/mcp-tools-pieces.webp)

5. **Wrap risky jobs in a flow with an approval step.** There's no approval switch on the MCP server itself, so approvals come from steps inside a flow. Build a flow that starts with the **MCP Tool** trigger, whose name and description are what ChatGPT reads when it picks a tool. Turn on **Wait for Response**. Before any step that sends a refund, emails a customer or changes a record, add an approval action such as Slack's **Request Approval in a Channel**, Gmail's **Request Approval in Email** or Microsoft Teams' **Request Approval in Channel**, and end with **Reply to MCP Client**. Once published, the flow shows up as one tool, so ChatGPT can do that one job while a person decides whether it goes ahead.

### Add VirtuosoBuild to ChatGPT as a custom MCP server

6. **Open the ChatGPT setup in VirtuosoBuild.** On the MCP page, open the **Connect** tab and select **ChatGPT**. Step 1, "Add it as a plugin", reads: "Select +, then Add custom MCP server. Paste this URL and select Create as a plugin." Next to it are an **Open Plugins** button and the server URL, `https://automations.virtuosobuild.com/mcp/platform`. The address is the same for every project and every client.

   ![VirtuosoBuild ChatGPT setup on the Connect tab, with the Open Plugins button and the server URL](/assets/img/guides/mcp-chatgpt-setup.webp)

7. **Add the custom MCP server in ChatGPT.** Select **Open Plugins**, or go to **Plugins** in ChatGPT on the web. These steps come from OpenAI's help center as of December 2026:
   - Select the plus button, then **Add custom MCP server**.
   - Enter a name, such as "VirtuosoBuild", and a description if you like.
   - Under **Connection**, paste the server URL.
   - Set up authentication with OAuth, since VirtuosoBuild signs you in through your browser.
   - Read the risk warning and tick **I understand and want to continue**.
   - Select **Create as a plugin**, then look over the tools ChatGPT found. If the list is longer than you expected, go back to step 3 and switch a group off.

   OpenAI notes that in the current Plugins experience you don't need to turn on Developer Mode first.

8. **Sign in, authorize and check that it works.** VirtuosoBuild's step 2 reads "Sign in and select Authorize when your browser opens". You sign in with your own VirtuosoBuild account and select **Authorize**. Sign-in uses OAuth, so ChatGPT never sees your password or an API key. Then install the plugin, start a new conversation, type **@** and select it. Ask: "What VirtuosoBuild tools do you have?" If it lists the tools you expect, you're set.

9. **Publish it for your workspace.** Only admins and owners can publish. In the workflow OpenAI describes as of December 2026, go to **Admin Console**, choose your ChatGPT workspace, open **Plugins** and select **Manage Legacy Apps**, then **Drafts** and **Publish**, and read the safety warnings for write actions. On Enterprise/Edu, **Configure tools** lets you choose which tools the app can use, and **Configure access** chooses which groups can use it. Members then find it under **Settings > Plugins**. It helps to have each person sign in to VirtuosoBuild with their own account, so ChatGPT works with that person's access.

10. **Set when ChatGPT asks before acting.** ChatGPT's app permissions decide when it checks with the person in the chat. The options are **Always ask**, **Allow read actions**, **Allow low-risk actions** and, for some apps, **Allow all actions** (some screens say "tools" instead of "actions"). Admins set a workspace default under **Workspace settings > General > Plugin permissions**, and can set a different one per app from the plugin in **Admin Console**. **Allow read actions** is a good match for VirtuosoBuild's View group, because ChatGPT can look things up freely and still asks before a change. These settings only change when ChatGPT asks. They never give an app new access.

11. **Keep an eye on access and refresh after changes.** In VirtuosoBuild, the **Connections** tab on the MCP page lists the clients that have signed in and what each can reach, and each project's **Runs** page keeps the history of flows ChatGPT started. In ChatGPT, OpenAI notes that unless **Use dynamic tools** is on, a published app uses a saved snapshot of the tools until an admin refreshes it. So if you switch a VirtuosoBuild tool group on or off later, ask an admin to refresh the tool list in ChatGPT's workspace app settings, so tool calls don't fail on an out-of-date list.

The same server address and the same three VirtuosoBuild steps work in 14 clients with guided setup as of December 2026, including Claude, Claude Code and Cursor. For Claude, see [how to give Claude access to your business apps safely](/mcp/guides/give-claude-access-to-your-business-apps-safely/). If MCP is new to you, [what is an MCP server?](/mcp/guides/what-is-an-mcp-server-a-plain-english-guide-for-business-teams/) explains it from the start.

## Limits of giving ChatGPT access to your company tools through MCP

- **Choosing apps in VirtuosoBuild is Enterprise-only.** On other plans, the project's connections and the Publish and run switch are your main limits on app actions.
- **View is always on.** Anyone who signs in can have ChatGPT view the project's flows, runs, tables, connections and pieces. If a project holds something ChatGPT shouldn't see, keep that work in another project.
- **Tool groups switch as a whole.** You can't allow one tool in a group and block its neighbour from VirtuosoBuild. On Enterprise/Edu, ChatGPT's **Configure tools** can narrow it further.
- **Approvals live in flows.** A risky action only waits for a person if it runs inside a flow with an approval step. ChatGPT's own confirmation prompts are a second check, and OpenAI says some risky actions may be blocked instead.
- **Deep research only reads.** OpenAI says deep research can use custom apps for read and fetch actions, never for writes.
- **The server must be reachable from OpenAI.** ChatGPT connects to remote MCP servers. VirtuosoBuild's cloud address is public, and for a server on a private network OpenAI offers Secure MCP Tunnel.
- **Prompt injection is still possible.** Settings limit what a tool can do, but they can't stop ChatGPT from reading a misleading instruction inside an email or ticket. Approval steps on writes are your backstop.

## FAQ: giving ChatGPT access to your company tools

### Which ChatGPT plans can connect a custom MCP server?

As of December 2026, OpenAI's help center lists ChatGPT Business and Enterprise/Edu, on ChatGPT web. On Business, admins and owners add and publish custom MCP servers. On Enterprise/Edu, admins can also let selected members create them through role-based access control.

### Can ChatGPT see our passwords or API keys?

No. You sign in to VirtuosoBuild through your browser with OAuth, so ChatGPT never sees a password or API key. App logins are stored encrypted in the project's connections and never shown in plain text.

### Can I limit ChatGPT to certain apps?

Yes, in two places. In VirtuosoBuild, choosing which pieces connected clients can reach is part of the Enterprise plan as of December 2026. On other plans, ChatGPT can only run app actions through the connections in the project, so connect only the apps you want there. In ChatGPT Enterprise/Edu, admins can also use **Configure tools** to choose which tools the published app can use.

### What's the difference between ChatGPT's "Always ask" and a VirtuosoBuild approval step?

**Always ask** makes ChatGPT check with the person in the chat before it reads or changes anything through the app. A VirtuosoBuild approval step pauses a flow and asks a chosen approver, such as a manager in a Slack channel, before the write happens. For money and customer-facing changes, it's worth using both.

### Does OpenAI train its models on data ChatGPT reads from our apps?

For ChatGPT Business, Enterprise and Edu, OpenAI says it doesn't use information accessed through apps to train its models by default, as of December 2026. For Free, Plus, Go and Pro, OpenAI says it may, if the "Improve the model for everyone" setting is on.

## Start small: connect ChatGPT to one VirtuosoBuild project first

[Start free trial](https://automations.virtuosobuild.com/sign-up), connect the one or two apps you want ChatGPT to see, and add the plugin with only View switched on. Once your team is comfortable with what ChatGPT looks up, build your first flow with an approval step. For more on approvals and model keys, see [AI governance](/enterprise/ai-governance/) and [Security](/enterprise/security/).

Enjoy the first answers. A small, view-only start usually earns trust fastest, and it's easy to widen from there.
