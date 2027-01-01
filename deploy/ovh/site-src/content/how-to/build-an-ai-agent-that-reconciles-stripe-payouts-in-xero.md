---
id: VB-022
title: "How to build an AI agent that reconciles Stripe payouts in Xero: fees, refunds and a daily check"
description: "An agent can break each Stripe payout into sales, refunds and fees, check that the numbers add up, and prepare the matching Xero bank transaction for your approval. You still confirm the match on Xero's bank reconciliation screen."
url: /how-to/build-an-ai-agent-that-reconciles-stripe-payouts-in-xero/
ai_prompt: "How do I build an AI agent that reconciles Stripe payouts in Xero?"
primary_keyword: "ai agent that reconciles stripe payouts in xero"
updated: 2027-01-01
schema: TechArticle + HowTo + FAQPage
cta: "Start free trial"
cover: "Stripe payouts in Xero"
status: draft
---

# How to build an AI agent that reconciles Stripe payouts in Xero: fees, refunds and a daily check

You can build an AI agent that reconciles Stripe payouts in Xero by having it list each payout's balance transactions, add up sales, refunds and fees, and prepare a Xero bank transaction that equals the deposit. In VirtuosoBuild, that entry waits for your approval. You then confirm the match in Xero, which takes a click when the amounts agree.

*Last updated: January 1, 2027*

This guide is for the person who opens the bank feed, sees one Stripe deposit of $1,912.40 and wonders which sales it came from.

## Why Stripe payouts are hard to reconcile in Xero

Stripe sends your bank one payment that covers many things at once. It's the sales, minus refunds, minus Stripe's fees. Your bank feed shows only the final number.

Here's a made-up payout:

| Part of the payout | Amount |
|---|---|
| 24 card payments | $2,080.00 |
| 1 refund | -$95.00 |
| Stripe fees | -$72.60 |
| **Deposit in the bank** | **$1,912.40** |

If you record $1,912.40 as sales, your income looks too low and your fees vanish. To keep the books right, the three parts need their own lines. Working that out by hand each day is exactly the sort of careful, repetitive job an agent can prepare for you.

## Check this first: how do your Stripe sales reach Xero today?

This question decides the whole setup, so please settle it before you build.

- **Your sales aren't in Xero yet.** The setup below fits. The entry records the sales, refunds and fees from each payout.
- **Your sales are already in Xero as invoices**, perhaps through another app. Recording them again would count the income twice. Most accountants use a Stripe clearing account here, which is a holding account where payments land before the payout moves to your bank. In that case, have the agent do the checking and the report, and leave out the tool that creates entries.

If you aren't sure, a ten-minute chat with your accountant will save you a lot of untangling later. They can also tell you which accounts and tax rates to use.

## What you need to reconcile Stripe payouts with an agent

- Stripe and Xero connected in one VirtuosoBuild project. Every plan starts with a free trial, with no credit card needed.
- Your bank feed running in Xero.
- The Xero account codes for card sales, refunds and payment fees, plus the code of the bank account that receives the payouts.
- A contact in Xero called Stripe, because every bank transaction needs one. Copy its contact ID from Xero.
- Someone who knows your books to approve the entries.

## Stripe and Xero tools for the payout agent

An **AI agent** can only use the tools you give it. This one gets plenty to read and one thing to write.

| Tool | Reads or writes | What it may do | Job |
|---|---|---|---|
| Stripe: List Payouts | Reads | Runs | Finds payouts that arrived since the last check |
| Stripe: List Balance Transactions | Reads | Runs | Lists every sale, refund and fee inside one payout |
| Xero: Search Bank Transactions | Reads | Runs | Checks whether the payout was already recorded |
| Xero: List Accounts | Reads | Runs | Confirms the account codes exist |
| Xero: Create Bank Transaction | Writes | **Asks first** | Prepares the entry for your approval |

Stripe has other actions that create refunds and cancel subscriptions. Keep those away from this agent, since bookkeeping never needs them.

## Instructions for the Stripe payout reconciliation agent

```text
You prepare bookkeeping entries for Stripe payouts. Accuracy matters
more than finishing. Stripe amounts are in cents, so divide by 100 for
currencies that use cents.

For each payout that arrived in the last 3 days with status paid:

1. Use Search Bank Transactions to look for its payout ID in the
   Reference. If you find it, skip it. It's already recorded.
2. Use List Balance Transactions with the Payout ID. If you get the
   maximum number back, there may be more. Stop and report it.
3. Leave out the line for the payout itself. Add up:
   sales  = gross amount of charges and payments
   refunds = gross amount of refunds
   fees   = all fees
   other  = anything else, such as disputes or adjustments
4. Check: sales - refunds - fees + other must equal the payout amount
   exactly. If it's off by even one cent, don't create anything.
   Report the difference.
5. If "other" isn't zero, don't create anything. Report it, because a
   person should decide where it goes.
6. Otherwise, use Create Bank Transaction once:
   - type: receive money, on bank account [code]
   - lines: sales to [code], refunds to [code] as a negative amount,
     fees to [code] as a negative amount
   - reference: the payout ID
   - date: the payout's arrival date
   - don't mark it as reconciled
7. Report every payout: recorded, skipped or needs a person, and why.
```

Step 1 makes the agent safe to run twice, because it recognizes payouts it has already handled. Step 4 is your main protection. Payout sums have one right answer, so anything that doesn't match goes to a person.

## How to build the Stripe to Xero payout agent, step by step

1. Create an agent under **Agents > New agent** called "Stripe payouts", and paste in the instructions with your account codes.
2. Add the five tools and choose the connection on each. Pick **Asks first** on Create Bank Transaction by clicking it. A write tool that you leave unset will run without asking when a flow starts the agent.
3. On Create Bank Transaction, use **Set a value** for the bank account and for **Contact ID** (your Stripe contact), so the agent can only ever write to that one account under that one contact.
4. Add a **report** output field (Text) and a **needs_person** field (**Yes or no**). Set **Max steps** to 20 and save.
5. Create a flow with Schedule's **Every Day** trigger, at a time after your bank feed usually updates.
6. Add **Run Agent** with a short task, such as "Reconcile recent Stripe payouts."
7. Add a **Router** so that when **needs_person** is true, the report goes to your bookkeeper by email or Slack.
8. Try it on one old payout you've already reconciled by hand. Decline the entry, and compare the numbers on the card with yours. When three in a row agree, publish the flow.

## Approve the entry in VirtuosoBuild, then match it in Xero

The approval card on the **Approvals** page shows the account, the lines, the date and the reference. Compare the total with the deposit in your bank feed, then click **Approve**.

After that, open bank reconciliation in Xero. Xero can suggest the new transaction as a match for the bank line because the amount and date agree. Check it and confirm. VirtuosoBuild's Xero connection has no action that confirms a bank line for you, so this last step stays with a person, and for most finance teams that's a comfort.

## Limits of using an AI agent for Stripe and Xero reconciliation

- AI models can slip on long sums. The exact-match check catches errors in the total, though two mistakes that cancel out could still get through, so spot-check a payout each week.
- Busy accounts may have more transactions in a payout than one lookup returns. The instructions stop and report when that happens. For high volume, a dedicated payout sync app or a flow with a code step will be steadier than an agent.
- Payouts in several currencies bring exchange differences, and this guide doesn't cover them.
- Sales tax needs its own treatment. Ask your accountant how the sales line should be taxed before the first entry goes in.

## FAQ: reconciling Stripe payouts in Xero with AI

### Is there a Stripe trigger for new payouts?

VirtuosoBuild's Stripe triggers cover payments, invoices, refunds, disputes and subscriptions, with no payout trigger as of January 2027. A daily schedule does the job well, since payouts arrive on a schedule anyway.

### Can I let it run without approval?

You can switch Create Bank Transaction to **Runs**. We'd keep approvals on for at least one full month-end, so you've seen refunds, a dispute and a quiet week go through correctly.

### Does Xero have its own Stripe connection?

Xero and Stripe do offer ways to connect, and there are specialist apps for this too. If one of them already splits fees and refunds for you, it's probably the easier path. An agent is useful when you want the checks and the explanations in plain words.

### What if an entry was approved by mistake?

Remove or void it in Xero as you would any bank transaction you typed in yourself. Since it was never marked as reconciled, nothing else depends on it yet.

## Start your free trial and check one payout

[Start your free trial](https://automations.virtuosobuild.com/sign-up), connect Stripe and Xero, and let the agent explain last week's payouts to you before it records anything. Read more about [AI agents](/product/agents/) and [approvals for teams](/enterprise/ai-governance/). Wishing you a month-end that finishes on time!
