---
id: VB-002
title: "What is an MCP server? A plain-English guide for business teams, with examples"
description: "An MCP server lets an AI assistant like Claude, ChatGPT or Cursor use your business apps by offering it a list of actions it's allowed to run. VirtuosoBuild has one MCP server address for the whole platform, included on every plan, and you choose which tool groups each project offers."
url: /mcp/guides/what-is-an-mcp-server-a-plain-english-guide-for-business-teams/
ai_prompt: "What is an MCP server?"
primary_keyword: "what is an mcp server a plain english guide for business teams"
updated: 2026-12-20
schema: TechArticle + FAQPage
cta: "Start free trial"
cover: "What is an MCP server?"
---

# What is an MCP server? A plain-English guide for business teams, with examples

An MCP server is a connector that lets an AI assistant such as Claude, ChatGPT or Cursor use your business apps. It gives the assistant a list of actions it's allowed to take, like "find a customer" or "create an invoice", and runs them in the real app when the assistant asks.

MCP stands for Model Context Protocol, an open standard for how AI apps and these servers talk to each other. Because it's a standard, one server works with any AI app that supports MCP. VirtuosoBuild has one MCP server address for the whole platform, `https://automations.virtuosobuild.com/mcp/platform`, included on every plan. You choose which tool groups each project offers, and anything that needs a person's sign-off can go through a flow with an approval step.

*Last updated 20 December 2026.*

## What you need to start using an MCP server

- An AI app that supports MCP. As of December 2026, VirtuosoBuild shows step-by-step setup for 14 of them, including Claude, ChatGPT, Cursor, VS Code and Claude Code. Any other MCP client can connect with the server address or a config file, so check your app's help pages if it isn't on the list.
- A VirtuosoBuild account. The free trial needs no credit card, and the MCP server is included on every plan.
- The apps you want the assistant to reach, such as HubSpot, Slack or Google Sheets, connected in your project. VirtuosoBuild connects to 750+ apps as of December 2026.
- A short list of what the assistant should be allowed to do. It's worth writing this down first, because it makes choosing which tool groups to switch on much quicker.

## How does an MCP server work? A plain-English explanation

Picture your AI assistant as a capable new colleague who has no logins to your systems yet. An MCP server is the desk you set up for them. It holds a list of jobs they're allowed to do and the access needed to do them, and nothing else.

Here's what happens when you ask your assistant something like "Which of our customers have an open support ticket?":

1. Your AI app connects to the MCP server and asks which tools it has.
2. The server replies with a list. Each tool has a name and a short description, such as `find_customer` or `post_message`.
3. You ask your question in chat. The AI model reads the tool list and decides one of them would help.
4. The AI app asks the server to run that tool with specific inputs, like a customer name.
5. The server runs the action in the real app and sends the result back.
6. The assistant uses that result to answer you in plain words.

Your app logins stay in VirtuosoBuild, encrypted when stored. You sign your AI app in through your browser, so the assistant never sees a password or API key. It only sees the tools you've switched on and the results they return.

## MCP terms explained in plain English

| Term | What it means |
|---|---|
| MCP (Model Context Protocol) | An open standard for connecting AI apps to outside tools and data. |
| MCP server | The program that offers tools to an AI app and runs them when asked. |
| Host and client | The MCP specification calls the AI app you chat in (Claude, ChatGPT, Cursor) the host, and the connector inside it that talks to a server the client. Most product pages say "MCP client" or "MCP app" for both. |
| Tool | One action a server offers, such as `create_invoice`. A tool either reads data or writes (changes) it. |
| Resources and prompts | Two other things the standard lets a server offer: data for the assistant to read, and ready-made prompt templates. |
| Flow | A saved automation in VirtuosoBuild. It starts from a trigger (an event, like "new deal created") and runs a series of actions (steps that do something, like "send email"). |
| Agent | An AI that works through a multi-step job on its own, choosing which tools to use as it goes. |
| Approval step | A step in a flow that pauses it until a person says yes or no, such as Slack's **Request Approval in a Channel** or Gmail's **Request Approval in Email**. |

## Where MCP came from: the Model Context Protocol, explained

Anthropic, the company behind Claude, introduced MCP on 25 November 2024 as an open standard for connecting AI assistants to the systems where data lives. The launch included the specification, SDKs (code libraries for building servers) and a set of open-source example servers.

On 9 December 2025, Anthropic donated MCP to the Agentic AI Foundation, a fund under the Linux Foundation co-founded by Anthropic, Block and OpenAI. Anthropic said MCP's existing maintainers would keep making the technical decisions. In the same announcement it reported more than 97 million monthly SDK downloads and 10,000 active MCP servers. (Sources: Anthropic, [Introducing the Model Context Protocol](https://www.anthropic.com/news/model-context-protocol), 25 November 2024, and [Donating the Model Context Protocol and establishing the Agentic AI Foundation](https://www.anthropic.com/news/donating-the-model-context-protocol-and-establishing-of-the-agentic-ai-foundation), 9 December 2025.)

This matters to a business team because MCP is shared across AI companies, so the same server can work with whichever MCP-capable assistant your team uses.

## What business teams use an MCP server for

Once a server is connected, a request in your AI app can reach your real tools. Here are some first uses:

- Ask about an account and get the latest from your CRM and help desk, such as HubSpot and Zendesk.
- Describe an order, and the assistant drafts the invoice in QuickBooks or Stripe.
- Ask it to share a note in the right Slack or Microsoft Teams channel.
- Log a lead, a request or an order into a table.
- Say "send this week's report" and your saved flow runs from start to finish.
- If you're a developer, call the same tools from Cursor while you code.

## How to set up an MCP server in VirtuosoBuild

You don't need to write any code. If you can copy a link, you can set this up.

1. Open the MCP page. In VirtuosoBuild, select **MCP** in the sidebar. You'll see three tabs: **Connect**, **Tools** and **Connections**. The server address is the same for everyone on the platform: `https://automations.virtuosobuild.com/mcp/platform`.

   ![The Connect tab on the VirtuosoBuild MCP page, with the headline "Give your AI access to 750+ apps, plus your flows and tables, with granular access control"](/assets/img/guides/mcp-connect-tab.webp)

2. Choose the tools. On the **Tools** tab, pick the project with the **Project** picker. **View** is always on and lets a client see flows, runs, tables, connections and pieces. **Edit flows**, **Publish and run** and **Delete** each have a switch. It's a good idea to leave those three off at first, so your first tests can't change your flows or tables. App actions, such as a HubSpot or Slack action, are listed separately under **Pieces**, with a count of how many of each app's actions are destructive.

   ![The Tools tab with the Project picker and the built-in tool groups View, Edit flows, Publish and run, and Delete](/assets/img/guides/mcp-tools-built-in.webp)

3. Plan for changes that need a yes. The MCP page has no approval switch. If a change such as sending an invoice needs a person's sign-off, build it as a flow with an approval step, such as Slack's **Request Approval in a Channel**. The flow then waits for an answer before it goes on.
4. Pick your AI app. On the **Connect** tab, choose your assistant from the 14 clients with step-by-step setup, or choose **Any MCP client** if yours isn't listed.

   ![The Connect tab listing the 14 clients with guided setup, grouped into chat apps, terminal tools and editors](/assets/img/guides/mcp-all-clients.webp)

5. Add the address to your AI app. Follow the steps shown for that client. In Claude, for example, you add a custom connector and paste the server URL.
6. Sign in. Your browser opens, and you select **Authorize**. This is OAuth, a standard way to sign in through your browser, so your AI app never sees a password or API key.
7. Check it works. Ask "What VirtuosoBuild tools do you have?", then try something read-only, such as "Find the customer called Northaven in HubSpot." Turn on more groups only when you need them.
8. Check who's connected. The **Connections** tab lists each client that has signed in, with what it can reach.

## Other ways to get an MCP server for your business apps

VirtuosoBuild is one way to give your assistant tools. Depending on what you need, one of these may suit you better.

| Approach | A good fit when | What to weigh |
|---|---|---|
| The app vendor's own MCP server | You mostly need one app and want the tools its maker designed | Each app is a separate server to add, review and manage, and settings differ from vendor to vendor |
| Build your own with the official SDKs | You need to reach internal systems no product covers, and you have developers | Your team hosts, secures and maintains it |
| A hub such as VirtuosoBuild | You want many apps behind one address, with tool groups set per project, approval steps in flows and run history in one place | The assistant can only run the actions the hub offers. For anything else, you build a flow for the assistant to run, or use the HTTP step to call the app's API |

You can mix these. For example, you might use a vendor's server for one specialist app and a hub for everyday work.

## MCP server security, access and cost: what IT and leadership ask

Here's how VirtuosoBuild answers the common ones. For more detail, see [AI governance](/enterprise/ai-governance/) and [Security](/enterprise/security/).

- **What can the assistant reach?** What each project allows. There's one server address for the platform, and the **Tools** tab sets what a connected client can call in each project. **View** is always on, and **Edit flows**, **Publish and run** and **Delete** are switches. Choosing which apps (pieces) a client can reach is part of the Enterprise plan.
- **Can it change things without asking?** With only **View** on, it can't edit, run or delete your flows and tables. App actions can change data in the apps themselves, and the **Pieces** view marks which ones are destructive. For any change that needs a yes, put it in a flow with an approval step.
- **Is there a record?** Every run is saved with each step's input and output, so you can check what happened.
- **Where are app logins kept?** App logins and keys are encrypted when stored, and they never show in plain text.
- **Who sees our data?** Whatever a tool returns goes to the AI app you're chatting in, so that app's data terms apply too. Check them before you switch on tools that return sensitive records.

## Limits of MCP servers for business teams

- Your AI app has to support MCP. Setup also differs a little between apps, so follow the steps shown for your client on the **Connect** tab.
- The assistant can still get things wrong. It may pick the wrong tool or misread a request, like any new teammate. That's why it helps to start with only **View** on and to route important changes through a flow with an approval step.
- A server can only do what its tools allow. If an action you need isn't offered, build a flow for it, and with **Publish and run** on, the assistant can run that flow.
- Deletes are permanent. The **Delete** group can permanently delete flows, tables, fields and records, so it's worth leaving it off until you have a clear need.
- Which AI apps support MCP, and how, changes quickly. The app list here is as of December 2026.

## MCP server FAQ for business teams

### Is an MCP server the same as an API?

No, though they're related. An API (application programming interface) is how one program talks to one app. An MCP server wraps a set of actions in a format any MCP-capable AI app understands, with a description of each tool so the model knows when to use it. Many MCP servers call an app's API behind the scenes.

### Do I need to know how to code to use an MCP server?

Not with VirtuosoBuild. The server is already running at one address for the platform. You pick the tool groups for each project, add the address to your AI app and sign in through your browser. Building your own server from scratch does take a developer.

### Is it safe to let an AI assistant use our business apps?

It can be, if you set limits. In VirtuosoBuild you choose which tool groups each project offers, sign-in happens in your browser so the assistant never sees a password, and changes that need a person's yes can go through a flow with an approval step. Every run is saved, so you can review what happened.

### Does the MCP server cost extra in VirtuosoBuild?

No. As of December 2026, the MCP server is included on every plan, including the free trial. You'll still need an account with the AI app you connect it to.

### What's the difference between an MCP server and an AI agent?

The MCP server supplies the tools, and an agent is an AI that uses tools to work through a job on its own. Claude or ChatGPT can act as the agent through your MCP server. VirtuosoBuild also has its own agents. When you create one under **Agents**, you pick the apps and the actions it may use.

## Try an MCP server on your own business apps for free

A good way to understand MCP is to see it answer a real question from your own data. [Start free trial](https://automations.virtuosobuild.com/sign-up), leave only **View** on, add the server address to Claude or ChatGPT and ask it something you'd normally go digging for. You can read more about how it works on the [MCP server page](/product/mcp/).

Have fun with your first question.
