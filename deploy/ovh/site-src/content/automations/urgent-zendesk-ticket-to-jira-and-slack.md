---
id: VB-A002
title: "Urgent Zendesk ticket to Jira and Slack: ready-made flow"
description: "Turn new urgent Zendesk tickets into Jira issues and alert your team in Slack. Includes the Zendesk webhook text to copy and a flow you can open."
url: /automations/urgent-zendesk-ticket-to-jira-and-slack/
updated: 2026-12-30
status: draft
schema: TechArticle
template: auto-zendesk-urgent-ticket-jira-slack
group: Support
cta: "Start free"
---

# Turn urgent Zendesk tickets into Jira issues and Slack alerts

This flow looks at every new Zendesk ticket and picks out the urgent ones. For those, it creates a Jira issue and posts the ticket link in Slack, so support and engineering can start from the same place. Other tickets stay in Zendesk as usual.

{{flow}}

## Before you start

You'll need a few things from each tool:

- **Zendesk:** an admin login, because part of the setup happens in Admin Center. The connection asks for your organization name, which is the first part of your Zendesk web address. Depending on how you connect, it may also ask for your email and an API token (a long password made for apps).
- **Jira Cloud:** your site address, your email and an API token, plus a project where these issues should go.
- **Slack:** the channel your on-call people watch.

Plan a little extra time for this one. Zendesk needs its own rule before it will send tickets out, and that's the part people tend to find fiddly.

## Set up the flow

1. Open the flow and choose **Use Template**. Connect Zendesk in the **New Ticket** step. You can leave **Organization** empty to include all customers. Then choose **Use Mock Data**, which loads a sample ticket, so the later steps have ticket details to pick from.
2. Look at the step called **Is it urgent?** It's already set to continue when the ticket's priority is urgent, so there's nothing to change here yet.
3. In **Create Issue**, connect Jira and choose a **Project** and **Issue Type**. Jira then shows the fields your project uses. Put the ticket's `subject` in Summary and its `url` in Description, so whoever picks it up can jump back to the customer.
4. In the Slack step, connect your workspace and select a **Channel**. Private channels show up once the app has been invited to them.
5. Choose **Publish**. This creates a webhook in Zendesk, which is an address Zendesk can send ticket details to.

## Tell Zendesk what to send

1. In Zendesk, open **Admin Center**, then **Objects and rules**, **Business rules** and **Triggers**.
2. Add a trigger that runs when a ticket is created.
3. For its action, choose to notify an active webhook, and pick the one whose name starts with **Activepieces New Ticket Webhook**. Activepieces is the open-source project VirtuosoBuild is built on, which is why you'll see that name.
4. Paste this into the JSON body. Zendesk replaces each part in double braces with the real ticket details.

```
{
  "ticket": {
    "id": "{{ticket.id}}",
    "subject": "{{ticket.title}}",
    "priority": "{{ticket.priority}}",
    "url": "{{ticket.link}}"
  }
}
```

Save it, then create a test ticket with the priority set to Urgent. It's kind to warn your Slack channel first.

## Where each ticket detail ends up

These values are invented for the example.

| Ticket detail | Example | Used in |
|---|---|---|
| `id` | 4182 | Slack message |
| `subject` | Checkout page won't load | Jira Summary and Slack message |
| `priority` | Urgent | The "Is it urgent?" check |
| `url` | yourcompany.zendesk.com/agent/tickets/4182 | Jira Description and Slack message |

## Common snags

- **Nothing happens when a ticket arrives.** The most likely cause is the Zendesk trigger. Check that it's active and points to the right webhook. If you turn the flow off and on again, a fresh webhook is made, so you'll need to choose it in the trigger again.
- **Urgent tickets are skipped.** Customers usually can't set a priority themselves, so many tickets start with none and get marked urgent later. The variation below covers those.
- **One ticket fails while others work.** Quotation marks in a subject can sometimes break the JSON text. Try a test ticket with quotes in its subject. If it fails, take the subject line out of the JSON body and rely on the link.

## Catch tickets that become urgent later

Add a second Zendesk trigger that runs when a ticket is updated and its priority changes to Urgent. Use the same webhook and the same JSON body. The flow handles both kinds in the same way, so you don't have to build another one.

## Your next step

Get the Jira and Slack steps connected first, then set aside ten quiet minutes for the Zendesk part. One successful test ticket tells you the whole chain works, and your team will be glad to have it the next time something breaks.
