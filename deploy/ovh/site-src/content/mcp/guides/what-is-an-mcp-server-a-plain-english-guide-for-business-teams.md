---
id: VB-002
title: "What is an MCP server? A plain-English guide for business teams"
description: "An MCP server lets an AI assistant like Claude, ChatGPT or Cursor use your business apps by offering it a list of actions it's allowed to run. In VirtuosoBuild, every project has its own MCP server on every plan, and you choose which tools it offers."
url: /mcp/guides/what-is-an-mcp-server-a-plain-english-guide-for-business-teams/
ai_prompt: "What is an MCP server?"
primary_keyword: "what is an mcp server a plain english guide for business teams"
updated: 2026-12-20
schema: TechArticle + FAQPage
cta: "Start free"
---

# What is an MCP server? A plain-English guide for business teams

An MCP server is a connector that lets an AI assistant such as Claude, ChatGPT or Cursor use your business apps. It gives the assistant a list of actions it's allowed to take, like "find a customer" or "create an invoice", and runs them in the real app when the assistant asks.

MCP stands for Model Context Protocol, an open standard for how AI apps and these servers talk to each other. Because it's a standard, one server works with any AI app that supports MCP. In VirtuosoBuild, every project already has its own MCP server, included on every plan. You choose which tools it offers, and any step that changes live data can wait for a person to approve it.

*Last updated 20 December 2026.*

## What you need

- An AI app that supports MCP. As of December 2026, that includes Claude, ChatGPT and Cursor, and the list keeps growing, so check your app's help pages if it isn't one of these.
- A VirtuosoBuild account. The free plan needs no credit card, and the MCP server is included on every plan.
- The apps you want the assistant to reach, such as HubSpot, Slack or Google Sheets, connected in your project. VirtuosoBuild connects to 600+ apps as of December 2026.
- A short list of what the assistant should be allowed to do. It's worth writing this down first, because it makes choosing which tools to switch on much quicker.

## How an MCP server works, in plain words

Picture your AI assistant as a capable new colleague who has no logins to your systems yet. An MCP server is the desk you set up for them. It holds a list of jobs they're allowed to do and the access needed to do them, and nothing else.

Here's what happens when you ask your assistant something like "Which of our customers have an open support ticket?":

1. Your AI app connects to the MCP server and asks which tools it has.
2. The server replies with a list. Each tool has a name and a short description, such as `find_customer` or `post_message`.
3. You ask your question in chat. The AI model reads the tool list and decides one of them would help.
4. The AI app asks the server to run that tool with specific inputs, like a customer name.
5. The server runs the action in the real app and sends the result back.
6. The assistant uses that result to answer you in plain words.

Your app logins stay in VirtuosoBuild, encrypted when stored. The assistant only sees the tools you've switched on and the results they return.

## The words you'll hear

| Term | What it means |
|---|---|
| MCP (Model Context Protocol) | An open standard for connecting AI apps to outside tools and data. |
| MCP server | The program that offers tools to an AI app and runs them when asked. |
| Host and client | The MCP specification calls the AI app you chat in (Claude, ChatGPT, Cursor) the host, and the connector inside it that talks to a server the client. Most product pages say "MCP client" or "MCP app" for both. |
| Tool | One action a server offers, such as `create_invoice`. A tool either reads data or writes (changes) it. |
| Resources and prompts | Two other things the standard lets a server offer: data for the assistant to read, and ready-made prompt templates. |
| Flow | A saved automation in VirtuosoBuild. It starts from a trigger (an event, like "new deal created") and runs a series of actions (steps that do something, like "send email"). |
| Agent | An AI that works through a multi-step job on its own, choosing which tools to use as it goes. |
| Approval | A pause before a step that changes live data, so a person can say yes or no first. |

## Where MCP came from

Anthropic, the company behind Claude, introduced MCP on 25 November 2024 as an open standard for connecting AI assistants to the systems where data lives. The launch included the specification, SDKs (code libraries for building servers) and a set of open-source example servers.

On 9 December 2025, Anthropic donated MCP to the Agentic AI Foundation, a fund under the Linux Foundation co-founded by Anthropic, Block and OpenAI. Anthropic said MCP's existing maintainers would keep making the technical decisions. In the same announcement it reported more than 97 million monthly SDK downloads and 10,000 active MCP servers. (Sources: Anthropic, [Introducing the Model Context Protocol](https://www.anthropic.com/news/model-context-protocol), 25 November 2024, and [Donating the Model Context Protocol and establishing the Agentic AI Foundation](https://www.anthropic.com/news/donating-the-model-context-protocol-and-establishing-of-the-agentic-ai-foundation), 9 December 2025.)

This matters to a business team because MCP is shared across AI companies, so the same server can work with whichever MCP-capable assistant your team uses.

## What business teams use it for

Once a server is connected, a request in your AI app can reach your real tools. Here are some first uses:

- Ask about an account and get the latest from your CRM and help desk, such as HubSpot and Zendesk.
- Describe an order, and the assistant drafts the invoice in QuickBooks or Stripe.
- Ask it to share a note in the right Slack or Microsoft Teams channel.
- Log a lead, a request or an order into a table.
- Say "send this week's report" and your saved flow runs from start to finish.
- If you're a developer, call the same tools from Cursor while you code.

## How to set it up in VirtuosoBuild

You don't need to write any code. If you can copy a link, you can set this up.

1. **Open the MCP page.** In VirtuosoBuild, select **MCP** in the sidebar. You'll see three tabs: **Connect**, **Tools** and **Connections**. [verify: the marketing page says the link is on the project settings page; confirm the location, tab names and tool group names in the live VirtuosoBuild build]
2. **Choose the tools.** On the **Tools** tab, switch on the tools and flows you want the assistant to see. Built-in tools are grouped as **View**, **Edit flows**, **Publish and run** and **Delete**. It's a good idea to start with read-only tools, so your first tests can't change anything. [screenshot: Tools tab with the View group on and the Delete group off]
3. **Add approvals for writes.** For any step that changes live data, such as sending an invoice, require a person's approval before it runs. [verify: exact screen and setting name for MCP approvals]
4. **Copy your link.** On the **Connect** tab, pick your assistant under **Pick your AI** for step-by-step setup, or choose **Use any MCP client** if yours isn't listed. Copy the server link. [screenshot: Connect tab showing Pick your AI and the server link]
5. **Add the link to your AI app.** Paste it into Claude, ChatGPT, Cursor or another MCP app, following the steps shown for that client.
6. **Test with a question.** Ask something read-only first, such as "Find the customer called Northaven in HubSpot." Once that works, try a write with approval switched on.
7. **Check who's connected.** The **Connections** tab lists each connected client. You can revoke access there at any time.

## Other ways to get an MCP server

VirtuosoBuild is one way to give your assistant tools. Depending on what you need, one of these may suit you better.

| Approach | A good fit when | What to weigh |
|---|---|---|
| The app vendor's own MCP server | You mostly need one app and want the tools its maker designed | Each app is a separate server to add, review and manage, and settings differ from vendor to vendor |
| Build your own with the official SDKs | You need to reach internal systems no product covers, and you have developers | Your team hosts, secures and maintains it |
| A hub such as VirtuosoBuild | You want many apps behind one link per team, with tool switches, approvals and run history in one place | The assistant can only run the actions the hub offers. For anything else, you build a flow and turn it on as a tool, or use the HTTP step to call the app's API |

You can mix these. For example, you might use a vendor's server for one specialist app and a hub for everyday work.

## Questions IT and leadership usually ask

Here's how VirtuosoBuild answers the common ones. For more detail, see [AI governance](/enterprise/ai-governance/) and [Security](/enterprise/security/).

- **What can the assistant reach?** Only the tools you switch on. Each project has its own server, so a team's assistant only sees that team's tools and data. [verify: the product code shows one platform-level server link with tools set per project; confirm how VirtuosoBuild scopes the link] You can switch the server off at any time.
- **Can it change things without asking?** Steps that change live data can wait for a person to approve them, so you decide where a yes is needed.
- **Is there a record?** Every run is saved with each step's input and output, so you can check what happened.
- **Where are app logins kept?** App logins and keys are encrypted when stored, and they never show in plain text.
- **Who sees our data?** Whatever a tool returns goes to the AI app you're chatting in, so that app's data terms apply too. Check them before you switch on tools that return sensitive records.

## Limits

- Your AI app has to support MCP. Setup also differs a little between apps, so follow the steps shown for your client on the **Connect** tab.
- The assistant can still get things wrong. It may pick the wrong tool or misread a request, like any new teammate. That's why starting read-only and requiring approval for writes both help.
- A server can only do what its tools allow. If an action you need isn't offered, build a flow for it and turn the flow on as a tool.
- Deletes are permanent. Deleted items can't be restored, and VirtuosoBuild asks you to confirm before you turn on **Delete** tools. [verify: confirm the confirmation dialog appears in VirtuosoBuild]
- Connections expire 30 days after sign-in, so people reconnect their AI app from time to time. [verify: confirm the 30-day period applies in VirtuosoBuild]
- Which AI apps support MCP, and how, changes quickly. The app list here is as of December 2026.

## FAQ

### Is an MCP server the same as an API?

No, though they're related. An API (application programming interface) is how one program talks to one app. An MCP server wraps a set of actions in a format any MCP-capable AI app understands, with a description of each tool so the model knows when to use it. Many MCP servers call an app's API behind the scenes.

### Do I need to know how to code to use an MCP server?

Not with VirtuosoBuild. Every project already has a server. You turn on the tools you want, copy the link and paste it into your AI app. Building your own server from scratch does take a developer.

### Is it safe to let an AI assistant use our business apps?

It can be, if you set limits. In VirtuosoBuild you choose which tools show up, you can switch the server off at any time, and steps that change live data can ask a person first. Every run is saved, so you can review what happened.

### Does the MCP server cost extra in VirtuosoBuild?

No. As of December 2026, the MCP server is included on every plan, including the free plan. You'll still need an account with the AI app you connect it to.

### What's the difference between an MCP server and an AI agent?

The MCP server supplies the tools, and an agent is an AI that uses tools to work through a job on its own. Claude or ChatGPT can act as the agent through your MCP server. VirtuosoBuild also has its own agents, which can use your app actions, your flows and other MCP servers you trust.

## Try it on your own apps

A good way to understand MCP is to see it answer a real question from your own data. [Start free](https://automations.virtuosobuild.com/sign-up), switch on two or three read-only tools, paste your link into Claude or ChatGPT and ask it something you'd normally go digging for. You can read more about how it works on the [MCP server page](/product/mcp/).

Have fun with your first question.
