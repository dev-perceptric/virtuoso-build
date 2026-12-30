---
id: VB-A003
title: "Failed Stripe invoice: email draft and Slack alert, ready-made"
description: "When a Stripe invoice payment fails, get a polite email draft in Gmail and an alert in Slack. You read every email before it goes to a customer."
url: /automations/failed-stripe-invoice-email-and-slack-alert/
updated: 2026-12-30
status: draft
schema: TechArticle
template: auto-stripe-failed-invoice-gmail-slack
group: Payments
cta: "Start free"
---

# Follow up on failed Stripe invoices with an email draft and a Slack alert

A failed payment is often an expired card, and a friendly note can sort it out. This flow writes that note for you. When an invoice payment fails in Stripe, it saves an email to the customer in your Gmail drafts and lets your team know in Slack. Nothing reaches the customer until you've read it and pressed send.

{{flow}}

## What to have ready

- **A Stripe key.** In the Stripe Dashboard, open **Developers**, then **API keys**. A test key is a good place to start, since no real money or customers are involved. If you prefer a restricted key, which can only do what you allow, give it read access to Customers and Invoices and write access to Webhook Endpoints.
- **The Gmail account** your customers would expect to hear from.
- **A private Slack channel**, because the alert includes a customer's email address and invoice link.

## Setting up the three steps

1. Choose **Use Template** to add the flow to your project.
2. Open **Invoice Payment Failed** and add your Stripe key as a new connection. Leave **Customer ID** empty to watch every customer.
3. Choose **Test Trigger**. It loads a few open invoices from Stripe, so you'll have real details to preview.
4. Open **Send Email** and connect Gmail. Read the **Subject** and **Body** out loud and change anything that doesn't sound like you. **Save as Draft** is already on, and it's worth keeping it that way while you learn how the flow behaves.
5. Open the Slack step, connect it and choose the channel. For a private channel, invite the app there first, so it can post.
6. Run **Test Flow**, check your Gmail drafts, and choose **Publish** once the email reads well.

## The details Stripe sends

Here's what the flow uses, with made-up values.

| Stripe field | What it means | Example |
|---|---|---|
| `customer_email` | Who the draft is addressed to | sam@example.com |
| `hosted_invoice_url` | The page where they can see and pay the invoice | invoice.stripe.com/i/... |
| `attempt_count` | How many times Stripe has tried | 1 |
| `amount_due` | The amount in the smallest unit, so 1500 in US dollars is $15.00 | 1500 |

The amount isn't in the ready-made messages because it's easy to misread 1500 as fifteen hundred dollars. The invoice page shows it properly.

## Things to watch for

- **Customers may hear from you twice.** Stripe can send its own emails when a card payment fails. Look at [Stripe's customer email settings](https://docs.stripe.com/billing/revenue-recovery/customer-emails) and decide which message you'd like people to get.
- **You see several drafts for one invoice.** Stripe can retry a failed payment, and each failed try starts the flow again. The attempt number in Slack tells you which one you're looking at.
- **A draft has nobody in the To line.** This usually means the Stripe customer has no email address saved. You can type one into the draft, and it helps to add it in Stripe too, so the next draft is ready to send.

## Write one draft per invoice

To skip the repeats, add a **Router** after the Stripe step. It splits a flow into paths. Let the path with Gmail and Slack continue only when `attempt_count` equals 1. You'll get one draft for the first failed try, and Stripe can carry on with its retries in the background.

## Your next step

Start with a Stripe test key and spend a few minutes on the wording, since that's the part your customer will see. When the draft sounds like something you'd write yourself, switch to your live key. A kind note at the right time goes a long way.
