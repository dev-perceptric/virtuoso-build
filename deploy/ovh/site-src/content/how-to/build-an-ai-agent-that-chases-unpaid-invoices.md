---
id: VB-019
title: "How to build an AI agent that chases unpaid invoices: polite reminders from QuickBooks and Gmail"
description: "Run an agent every week that reads the QuickBooks aging report, checks for recent payments and writes a reminder that fits how late each invoice is. Gmail's Send Email asks first, so a person approves every message."
url: /how-to/build-an-ai-agent-that-chases-unpaid-invoices/
ai_prompt: "How do I build an AI agent that chases unpaid invoices?"
primary_keyword: "ai agent that chases unpaid invoices"
updated: 2027-01-01
schema: TechArticle + HowTo + FAQPage
cta: "Start free trial"
cover: "Chase unpaid invoices"
status: draft
---

# How to build an AI agent that chases unpaid invoices: polite reminders from QuickBooks and Gmail

An AI agent that chases unpaid invoices needs three things: a list of who's late, a check for payments that just arrived, and a polite email that matches how late the invoice is. In VirtuosoBuild, you can give an agent QuickBooks' **Get Aging Report** and Gmail's **Send Email**, run it every week, and approve each reminder before it goes out.

*Last updated: January 1, 2027*

Chasing money is awkward, so it often gets put off. A weekly agent does the looking up and the first draft, and you keep the part that needs judgment.

## Decide how to chase before you build the agent

An **AI agent** is software that follows your written instructions and uses the tools you allow. It'll be as patient or as firm as you tell it to be, so it helps to agree on the tone first. Here's a schedule you can adapt:

| Days past due | Tone | What the email says |
|---|---|---|
| 1 to 14 | Friendly | It may have slipped by. Here's the invoice number and the amount. |
| 15 to 30 | Direct | The invoice is now overdue. Could you tell us when to expect payment? |
| 31 to 60 | Firm and kind | Two reminders have gone out. Is something wrong with the invoice? |
| Over 60 | A person calls | No email. The agent adds the customer to a call list. |

The last row is there because an invoice that's two months late usually has a story behind it, and a phone call finds it faster than a fourth email.

## What you need for the unpaid invoice agent

- QuickBooks with up-to-date payments. If payments are recorded late, the agent will chase people who have already paid, and that's the one mistake customers remember.
- A Gmail account that customers recognize, such as your billing address.
- Both connected in a VirtuosoBuild project. Every plan starts with a free trial, and you don't need a credit card.
- A short "do not chase" list: customers with a dispute, a payment plan or a special agreement.

## Instructions for an AI agent that chases unpaid invoices

```text
You help us collect overdue invoices politely. Work through at most
5 customers in each run, starting with the largest overdue amount.

1. Use Get Aging Report for accounts receivable to see who is overdue.
2. Skip anyone on this list: [names]. Skip amounts under $50.
3. For each customer:
   a. Use Find Customer to get their ID and email address.
   b. Use Find Payment to look for payments in the last 7 days. If
      there is one that could cover the invoice, skip the customer
      and mention it in the report.
   c. Use Find Email to see whether they wrote to us about this
      invoice in the last 30 days. If they raised a problem or gave a
      payment date that hasn't passed, skip them and mention it.
   d. Choose the tone for the days past due:
      [paste your schedule here]
   e. Use Send Email. Include the invoice number, amount and due date.
      Keep it under 100 words and ask one clear question.
4. Never threaten legal action, add fees, offer discounts or agree to
   a payment plan.
5. If a detail is missing or two numbers disagree, don't send. Put it
   in the report.
6. Finish with a report: who was emailed, who was skipped and why, and
   who needs a phone call.
```

Steps 3b and 3c do the quiet work of keeping relationships intact. They stop the agent from nagging someone who paid on Tuesday or who told you about a wrong purchase order last week.

## QuickBooks and Gmail tools for the invoice agent

| Tool | Reads or writes | What it may do |
|---|---|---|
| QuickBooks: Get Aging Report | Reads | Runs |
| QuickBooks: Find Customer | Reads | Runs |
| QuickBooks: Find Invoice | Reads | Runs |
| QuickBooks: Find Payment | Reads | Runs |
| Gmail: Find Email | Reads | Runs |
| Gmail: Send Email | Writes | **Asks first** |

QuickBooks also has actions that create bills, expenses and payments. Leave those out, because this agent has no reason to change your books.

For Send Email, click **Asks first** yourself. When a flow starts an agent, a write tool you haven't set will run without asking. To keep the sign-off the same on every reminder, put your exact closing lines in the instructions.

## How to build the invoice chasing agent, step by step

1. Choose **Agents > New agent**, name it "Invoice reminders" and paste in your instructions.
2. Add the six tools with their connections, and set Send Email to **Asks first**.
3. On Get Aging Report, use **Set a value** for the report type and for **Minimum Days Past Due**, so the agent always starts from the same list.
4. Add a **report** output field of type Text. Set **Max steps** to 25, the highest allowed, since each customer takes several lookups.
5. Build a flow that starts with Schedule's **Every Week** trigger. Tuesday morning is a sensible choice, as Monday's payments have usually been recorded by then.
6. Add **Run Agent** and pick "Invoice reminders". The **Task** can be one sentence, such as "Chase this week's overdue invoices."
7. Add Slack's **Send Message To A Channel** or another Gmail step to deliver the **report** to whoever looks after cash flow.
8. For a safe first test, temporarily set the **To** field on Send Email to your own address with **Set a value**. Approve a few, read them as a customer would, then hand **To** back to the agent and publish.

## How approvals work when the agent sends a reminder

The agent pauses at each email. On the **Approvals** page you'll see the recipient, the subject and the full message. **Approve** sends it after a five-second window in which you can still press **Undo**. **Decline** skips it, and the agent moves to the next customer.

Because it waits at each one, a run with five reminders takes five quick decisions. An approval nobody answers expires after 24 hours and that email isn't sent.

## Sample report from the invoice agent

This example uses made-up customers.

| Customer | Overdue | Days | What the agent did |
|---|---|---|---|
| Northaven | $4,200 | 22 | Direct reminder, sent after approval |
| Wren Labs | $1,850 | 9 | Friendly reminder, sent after approval |
| Halcyon Press | $1,400 | 35 | Skipped: they asked about the purchase order number last week |
| Piera | $900 | 71 | Added to the call list |

## Limits of an AI agent that chases unpaid invoices

- It handles a few customers per run because of the 25-step limit. With a long list, run it on more days and keep the cap at five.
- It sees emails in the connected mailbox only. A promise made by phone or to a colleague won't show up unless someone adds it to the skip list.
- It can't tell whether a late customer is in trouble. Read the larger ones slowly before you approve.
- Rules on collecting debts vary by country and state, especially when you're contacting consumers. Check yours before you make the wording any firmer.

## Do QuickBooks or Xero already send reminders?

Yes, accounting tools have reminder features of their own, and they're a good choice when every customer can get the same message on the same schedule. An agent is worth the setup when you want it to notice a recent payment, read an earlier reply or change its tone. You can also use both: automatic reminders for small invoices and the agent for the ones that matter most.

## FAQ: chasing unpaid invoices with an AI agent

### Can the agent work with Xero?

Yes. Xero has **Search Invoices** and **Get Aged Receivables for Contact** among its actions in VirtuosoBuild. Swap those in for the QuickBooks tools and keep the rest.

### Can it attach the invoice PDF?

The QuickBooks actions in this guide don't include a PDF download, so the email gives the invoice number and amount. If you store invoice PDFs somewhere else, you could add a tool that fetches the file.

### Could it read replies and answer them?

A separate flow could, starting with Gmail's **New Email** trigger. We'd have a person answer at first. Replies to payment reminders often contain a dispute or a request, and those deserve a human.

### How do I stop it chasing one customer?

Add their name to the skip list in the instructions and save. The change applies from the next run.

## Start your free trial and send your first reminder

[Start your free trial](https://automations.virtuosobuild.com/sign-up), connect QuickBooks and Gmail, and send the first round to yourself. You'll find more ideas on the [AI agents](/product/agents/) page and more about approvals under [AI governance](/enterprise/ai-governance/). We hope the next invoice gets paid before you have to ask.
