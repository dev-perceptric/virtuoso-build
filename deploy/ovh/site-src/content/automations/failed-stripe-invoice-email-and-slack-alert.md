---
id: VB-A003
title: "Follow up on failed Stripe payments with Gmail and Slack"
description: "Prepare a customer email in Gmail and alert your team in Slack when a Stripe invoice payment fails. You review each email before it's sent."
url: /automations/failed-stripe-invoice-email-and-slack-alert/
updated: 2026-12-30
status: draft
schema: TechArticle
template: auto-stripe-failed-invoice-gmail-slack
group: Payments
cta: "Start free"
---

# Follow up on failed Stripe payments with Gmail and Slack

Respond to failed payments promptly while keeping control of what your customers receive. When an invoice payment fails in Stripe, this flow prepares an email to the customer as a Gmail draft and alerts your team in Slack. The email is sent only after you've reviewed it.

{{flow}}

## What you'll need

- **A Stripe API key.** In the Stripe Dashboard, open **Developers**, then **API keys**. We recommend starting with a test key, because it doesn't involve real payments or customers. If you use a restricted key, which limits what a connection can do, grant read access to Customers and Invoices and write access to Webhook Endpoints.
- **A Gmail account** that your customers will recognize.
- **A private Slack channel**, because each alert includes a customer's email address and invoice link.

## Set up the flow

1. Choose **Use Template** to add the flow to your project.
2. Open **Invoice Payment Failed** and add your Stripe key as a new connection. Leave **Customer ID** blank to include all customers.
3. Choose **Test Trigger** to load open invoices from Stripe, so you can preview the email with real details.
4. Open **Send Email** and connect Gmail. Review the **Subject** and **Body**, and adjust the wording to match your company's style. **Save as Draft** is on by default, and we suggest leaving it on so each message can be checked.
5. In the Slack step, connect your workspace and select a channel. If the channel is private, invite the app first so it has permission to post.
6. Choose **Test Flow** and review the draft in Gmail. When you're satisfied with it, choose **Publish**.

## Field reference

The examples below are sample data.

| Stripe field | Description | Example |
|---|---|---|
| `customer_email` | The recipient of the draft | sam@example.com |
| `hosted_invoice_url` | The page where the customer can view and pay the invoice | invoice.stripe.com/i/... |
| `attempt_count` | The number of payment attempts so far | 1 |
| `amount_due` | The amount due in the currency's smallest unit, so 1500 in US dollars is $15.00 | 1500 |

The default messages leave out the amount, because a value such as 1500 could be misread as $1,500. The linked invoice shows the correct total.

## Troubleshooting

- **Customers receive two emails.** Stripe can also email customers when a card payment fails. Review [Stripe's customer email settings](https://docs.stripe.com/billing/revenue-recovery/customer-emails) and decide which message you'd like customers to receive.
- **One invoice creates several drafts.** Stripe may retry a failed payment, and each unsuccessful attempt starts the flow again. The Slack alert includes the attempt number for reference.
- **A draft has no recipient.** The customer's Stripe record usually has no email address in this case. Add the address to the draft, and update Stripe so that future drafts are complete.

## Optional: create one draft per invoice

To prevent repeat drafts, add a **Router** after the Stripe step. A router directs a flow along different paths based on conditions. Set the path that contains Gmail and Slack to continue only when `attempt_count` equals 1. You'll receive one draft after the first failed attempt, and Stripe can continue its own retries.

## Next step

Connect a Stripe test key and refine the email until it reflects your company's voice. When you're confident in the wording, switch to your live key. A clear and considerate message helps customers resolve the issue and protects the relationship.
