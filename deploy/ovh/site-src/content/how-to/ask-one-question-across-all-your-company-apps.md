---
id: VB-001
title: "How to ask one question across all your company apps and get one answer with AI"
description: "Connect each app once in VirtuosoBuild, open Chat and ask your question in plain words. Chat looks the facts up in every connected app and gives you one answer. A platform admin has to add an AI model before Chat can reply."
url: /how-to/ask-one-question-across-all-your-company-apps/
ai_prompt: "How do I ask one question across all my company apps?"
primary_keyword: "ask one question across all your company apps"
updated: 2026-12-20
schema: TechArticle + HowTo + FAQPage
cta: "Start free trial"
cover: "One question, every app"
---

# How to ask one question across all your company apps and get one answer with AI

To ask one question across all your company apps, connect each app once in VirtuosoBuild, then open **Chat** and type the question the way you'd ask a coworker. Chat looks the facts up in each connected app and puts them together into one answer, as long as a platform admin has added an AI model for it to run on.

*Last updated: 20 December 2026.*

![The VirtuosoBuild Chat home screen with the question "What can I help with?", a New chat button and suggested prompts](/assets/img/guides/chat-home.webp)

## Chat, connections, actions and flows: key terms

- **Chat** is the AI assistant inside VirtuosoBuild. Its home screen says it "looks things up and gets work done in the apps your team has connected."
- **A connection** is your saved sign-in to an app, such as HubSpot or Gmail. You make it once, and everything in that project can use it.
- **An action** is one thing an app can do, such as Find Deal in HubSpot. Read actions look things up. Write actions change data.
- **A flow** is an automation that runs the same steps every time. It starts from a **trigger**, the event or schedule that kicks it off.

## What you need to ask one question across all your company apps

- A VirtuosoBuild account. You'll find **Chat** in the left sidebar, next to **MCP**, **Agents** and **Explore**.
- An AI model set up by a platform admin. Chat can't answer anything until one is added. If it's missing, Chat replies "No AI model is set up yet. A platform admin can add one under Platform Admin, then AI." If you aren't an admin yourself, send that message to whoever runs your VirtuosoBuild account, since they're the only one who can add it.
- A login for each app you want to ask about, with permission to see the data. Chat can only read what your login can read.
- Access to the project that holds those connections. Chat only sees the apps connected in your projects and follows the access set for each one, so each team sees its own data.

## How to ask one question across all your company apps, step by step

1. Connect your apps. Open your project, go to **Connections** and click **New Connection**. A searchable list of every app opens, so type the app's name, pick it and sign in. Repeat this for each app the question touches. The Connections page then lists each one with its status and owner, which makes it easy to spot a missing app before you ask.

   ![The Connections page in a VirtuosoBuild project with the New Connection button and columns for Name, Status, Connected At, Flows and Owner](/assets/img/guides/connections-new-connection.webp)

2. Click **Chat** in the left sidebar, then **New chat**. A fresh conversation keeps an older one from steering the answer.
3. Type the question in plain words, with the apps and a time range if you know them. "Which deals over $10k went quiet this month? Check Salesforce and my Gmail" gets a sharper answer than "How are deals going?", because Chat knows where to look and what counts as recent. If you're not sure what's connected, try the suggested prompt "Which apps are connected to this project?" first.
4. If you have more than one account for an app, Chat shows a card with your accounts. Click **Use this account** on the right one. If it asks **Which project?**, click **Use this project** next to the project that holds the data.
5. Read the answer, and check it for anything you'll act on. While it's only looking things up, Chat uses read actions, so nothing changes in your apps. For a number that matters, open the record in the app itself and compare.
6. Ask follow-ups in the same thread, such as "Only the ones in EMEA" or "Who owns each of those?". Chat keeps the earlier answer in the conversation, so you don't have to repeat yourself.
7. Take care before you ask Chat to act on the answer, such as "Email each owner a reminder." That uses write actions, which change live data. When a change needs someone's sign-off, it helps to put it in a flow with an approval step, such as Slack's **Request Approval in a Channel** or Gmail's **Request Approval in Email**. That way the flow waits until a person says yes.
8. If you'll ask again, say so: "Send me this every Monday at 9:00." Chat builds a flow and shows it on a card. Click **Open in builder** to check each step, then **Turn on** when you're happy. Chat doesn't turn a flow on by itself, so nothing starts running until you say yes.

## Example questions to ask across your CRM, inbox, help desk and accounting apps

Chat picks the actions for each question as it goes. This table shows real read actions from each app's integration that fit a few questions teams ask on day one.

| Question | Apps | Read actions Chat can use |
|---|---|---|
| "Which deals over $10k went quiet this month?" | Salesforce, Gmail | Salesforce: Find Records by Query. Gmail: Find Email |
| "Which customers opened a ticket and renew this month?" | Zendesk, HubSpot | Zendesk: Search. HubSpot: Find Company, Find Deal |
| "How much did we pay for software tools last quarter?" | QuickBooks, Google Sheets | QuickBooks: Find Vendor, Find Payment. Google Sheets: Find Rows |
| "Which sign-ups this week came from our newsletter?" | Mailchimp, HubSpot | Mailchimp: Search Members, Find Campaign. HubSpot: Find Contact |

There are 750+ apps ready to connect (as of December 2026). If yours isn't one of them, the HTTP step in a flow can reach almost any app that has an API.

## How to share the answer with your team or get it every week

A Chat conversation is private to you. When other people need the same answer, or you need it every week, there are three ways to set that up:

- A scheduled flow. Use [Workflows](/product/workflows/) to run the same lookup every week and post the result in Slack or send it by email. Every run shows up on the project's **Runs** page, so you can see what each one found.
- A table. Have the flow write each result to a [table](/product/tables/), so the whole project works from one list that your flows and agents can read and update.
- A chat page. Publish a flow with a [chat page](/product/chat/) and share the link. People type their question, the flow runs, and the answer comes back in the same thread. Anyone with the link can open it, so treat the link like a key.

## When asking AI across your company apps isn't the right tool

Chat works best for questions you ask once or now and then. It's a weaker fit in a few cases:

- You need the same answer on a schedule. Asking by hand every Monday is easy to forget, so build a flow once and let it run.
- The number goes into a board report, an invoice or a payment. AI answers can be wrong. Use Chat to find the records, then confirm the figure in the source app before you rely on it.
- The data isn't in an app you can connect. If a spreadsheet on someone's laptop holds the truth, Chat can't see it. Add it to the message with **Attach files**, or move the list into a table first.
- You'd have to paste passwords or keys into the message. Chat itself reminds you to avoid pasting API keys in chat. Add the app as a connection instead, since connection keys are stored encrypted.

## Limits of asking one question across your company apps

- Chat needs an AI model. Until a platform admin adds one under Platform Admin, then AI, Chat won't answer any question.
- Chat sees only what's connected. An app you haven't connected, or data your login can't open, won't be in the answer.
- Each app's integration decides what can be looked up. Chat can only use the read actions it offers, so a field that no action returns stays out of reach.
- Answers reflect the moment you ask. Chat looks things up when you send the message, so for live updates use a flow with a trigger.
- Model costs follow the AI provider your admin set up, and longer questions and answers usually cost more.
- Broad questions make Chat pull long lists, which takes longer. "Everything about Acme" is slower than one customer, one time range and the few fields you need.

## FAQ: asking AI questions across your company apps

### Can Chat see everything in our apps?

No. Chat only sees the apps you've connected, and it follows the access you set for each project. That way each team sees its own data.

### Will asking a question change anything in my apps?

Looking things up uses read actions, so a question on its own doesn't change data. If you ask Chat to do something, such as send an email or update a record, it uses write actions that do change data. For changes that need a person's sign-off, use a flow with an approval step.

### Which AI model does Chat use?

Chat uses the AI model a platform admin adds under Platform Admin, then AI. Until one is added, Chat replies that no AI model is set up yet.

### Can I ask the same question from Claude or ChatGPT instead?

Yes. VirtuosoBuild has an [MCP server](/product/mcp/) at one address for the whole platform, `https://automations.virtuosobuild.com/mcp/platform`. MCP is a shared standard that lets AI assistants use outside tools. The **MCP** page walks you through setup for 14 clients, including Claude, ChatGPT and Cursor, and any other MCP client can use the address too. You sign in through your browser, choose the tools for each project on the **Tools** tab, and ask there.

### Is Chat free?

You can sign up for the free trial without a credit card (as of December 2026), and Chat is in the sidebar. Chat still needs a platform admin to add an AI model before it answers, and that model's costs come from its provider. See [pricing](/pricing/) for what each plan includes.

## Try it free with two of your company apps

[Start free trial](https://automations.virtuosobuild.com/sign-up), connect the two apps you switch between most, and once your admin has added an AI model, ask Chat something you'd normally open both of them to answer. Happy asking!
