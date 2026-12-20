---
id: VB-001
title: "How to ask one question across all your company apps"
description: "Connect each app once in VirtuosoBuild, open Chat and ask your question in plain words. Chat looks the facts up in every connected app with read actions and gives you one answer, and it can turn that answer into a flow if you need it again."
url: /how-to/ask-one-question-across-all-your-company-apps/
ai_prompt: "How do I ask one question across all my company apps?"
primary_keyword: "ask one question across all your company apps"
updated: 2026-12-20
schema: TechArticle + HowTo + FAQPage
cta: "Start free"
---

# How to ask one question across all your company apps

To ask one question across all your company apps, connect each app once in VirtuosoBuild, then open **Chat** and type the question the way you'd ask a coworker. Chat looks the facts up in each connected app, puts them together into one answer, and can turn that answer into a flow if you'll need it again.

*Last updated: 20 December 2026.*

[screenshot: Chat with a question that pulls from two apps, such as "Which customers opened a ticket and renew this month?", and the answer below it]

## A few terms first

- **Chat** is the AI assistant inside VirtuosoBuild. You type in plain words, and it works with the apps, flows and tables in your project.
- **A connection** is your saved sign-in to an app, such as HubSpot or Gmail. You make it once, and everything in that project can use it.
- **An action** is one thing an app can do, such as Find Deal in HubSpot. Read actions look things up. Write actions change data.
- **A flow** is an automation that runs the same steps every time. It starts from a **trigger**, the event or schedule that kicks it off.

## What you need

- A VirtuosoBuild account. The free plan includes Chat and needs no credit card (as of December 2026).
- An AI provider. Chat runs on a model you choose, using your own key for OpenAI, Anthropic or another provider. If none is set up yet, Chat shows "Chat needs an AI provider", and an admin adds one under **AI providers** [verify: exact path, likely Platform Admin > AI providers].
- A login for each app you want to ask about, with permission to see the data. Chat can only read what your login can read.
- Access to the project that holds those connections. Chat only sees the apps connected in your projects and follows the access set for each one, so each team sees its own data.

## Steps

1. Connect your apps. Open your project, go to the **Connections** tab and click **New Connection**. Pick the app and sign in, then repeat for each app the question touches. You can also start in Chat: when it needs an app you haven't connected, it shows a card where you can connect one [verify: button label on that card, "Connect" or "Connect another account"]. [screenshot: the New Connection dialog with an app selected]
2. Click **Chat** in the left sidebar, then **New chat**. A fresh conversation keeps an older one from steering the answer.
3. Type the question in plain words, with the apps and a time range if you know them. "Which deals over $10k went quiet this month? Check Salesforce and my Gmail" gets a sharper answer than "How are deals going?", because Chat knows where to look and what counts as recent.
4. If you have more than one account for an app, Chat shows a card with your accounts. Click **Use this account** on the right one. If it asks **Which project?**, click **Use this project** next to the project that holds the data.
5. Read the answer, and check it for anything you'll act on. While it's only looking things up, Chat uses read actions, so nothing changes in your apps. [verify: whether the "Sources" list under a reply names the apps Chat read from, or only web pages] For a number that matters, open the record in the app itself and compare.
6. Ask follow-ups in the same thread, such as "Only the ones in EMEA" or "Who owns each of those?". Chat keeps the earlier answer in the conversation, so you don't have to repeat yourself.
7. If you ask Chat to act on the answer, such as "Email each owner a reminder", steps that change live data can stop and show you a card first. Click **Run** to go ahead or **Cancel** to stop. [screenshot: the approval card with Run and Cancel]
8. If you'll ask again, say so: "Send me this every Monday at 9:00." Chat builds a flow and shows it on a card. Click **Open in builder** to check each step, then **Turn on** when you're happy. Chat doesn't turn a flow on by itself, so nothing starts running until you say yes.

## What Chat looks up for common questions

Chat picks the actions for each question as it goes. This table shows real read actions from each app's integration that fit a few questions teams ask on day one.

| Question | Apps | Read actions Chat can use |
|---|---|---|
| "Which deals over $10k went quiet this month?" | Salesforce, Gmail | Salesforce: Find Records by Query. Gmail: Find Email |
| "Which customers opened a ticket and renew this month?" | Zendesk, HubSpot | Zendesk: Search. HubSpot: Find Company, Find Deal |
| "How much did we pay for software tools last quarter?" | QuickBooks, Google Sheets | QuickBooks: Find Vendor, Find Payment. Google Sheets: Find Rows |
| "Which sign-ups this week came from our newsletter?" | Mailchimp, HubSpot | Mailchimp: Search Members, Find Campaign. HubSpot: Find Contact |

There are 600+ apps ready to connect (as of December 2026). If yours isn't one of them, the HTTP step in a flow can reach almost any app that has an API.

## Share the answer or keep it fresh

A Chat conversation is private to you. When other people need the same answer, or you need it every week, there are three ways to set that up:

- A scheduled flow. Use [Workflows](/product/workflows/) to run the same lookup every week and post the result in Slack or send it by email. Every run is kept, so you can see what each one found.
- A table. Have the flow write each result to a [table](/product/tables/), so the whole project works from one list that your flows and agents can read and update.
- A chat page. Publish a flow with a [chat page](/product/chat/) and share the link. People type their question, the flow runs, and the answer comes back in the same thread. Anyone with the link can open it, so treat the link like a key.

## When not to do this

Chat works best for questions you ask once or now and then. It's a weaker fit in a few cases:

- You need the same answer on a schedule. Asking by hand every Monday is easy to forget, so build a flow once and let it run.
- The number goes into a board report, an invoice or a payment. AI answers can be wrong. Use Chat to find the records, then confirm the figure in the source app before you rely on it.
- The data isn't in an app you can connect. If a spreadsheet on someone's laptop holds the truth, Chat can't see it. Add it to the message with **Attach files**, or move the list into a table first.
- You'd have to paste passwords or keys into the message. Chat itself reminds you to avoid pasting API keys in chat. Add the app as a connection instead, since connection keys are stored encrypted.

## Limits

- Chat sees only what's connected. An app you haven't connected, or data your login can't open, won't be in the answer.
- Each app's integration decides what can be looked up. Chat can only use the read actions it offers, so a field that no action returns stays out of reach.
- Answers reflect the moment you ask. Chat looks things up when you send the message, so for live updates use a flow with a trigger.
- Model costs go to your AI provider through your own key, and longer questions and answers can cost more.
- Broad questions make Chat pull long lists, which takes longer. "Everything about Acme" is slower than one customer, one time range and the few fields you need.

## FAQ

### Can Chat see everything in our apps?

No. Chat only sees the apps you've connected, and it follows the access you set for each project. That way each team sees its own data.

### Will asking a question change anything in my apps?

Looking things up uses read actions, so a question on its own doesn't change data. If you ask Chat to do something, such as send an email or update a record, steps that change live data can ask for your approval first.

### Which AI model does Chat use?

You choose. Add your own key for OpenAI, Anthropic or another provider and pick the model that fits your budget.

### Can I ask the same question from Claude or ChatGPT instead?

Yes. Every VirtuosoBuild project has its own [MCP server](/product/mcp/). MCP is a shared standard that lets AI assistants use outside tools. Connect it to Claude, ChatGPT or Cursor, turn on the tools you want, and ask there.

### Is Chat free?

The free plan lets you build flows and agents and use Chat without a credit card (as of December 2026). See [pricing](/pricing/) for what each plan includes.

## Try it with two apps

[Start free](https://automations.virtuosobuild.com/sign-up), connect the two apps you switch between most, and ask Chat something you'd normally open both of them to answer. Happy asking!
