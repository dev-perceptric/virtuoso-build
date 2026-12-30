---
id: VB-A002
title: "Create Jira issues from urgent Zendesk tickets"
description: "Create a Jira issue and a Slack alert for each new urgent Zendesk ticket. Includes a ready-made flow and the Zendesk webhook settings to copy."
url: /automations/urgent-zendesk-ticket-to-jira-and-slack/
updated: 2026-12-30
status: draft
schema: TechArticle
template: auto-zendesk-urgent-ticket-jira-slack
group: Support
cta: "Start free"
---

# Create Jira issues from urgent Zendesk tickets

Bring urgent support tickets to your technical team as soon as they're created. This flow checks the priority of each new Zendesk ticket. When a ticket is urgent, it creates a Jira issue and sends the ticket link to Slack, so support and engineering work from the same information. All other tickets continue through Zendesk as usual.

{{flow}}

## What you'll need

- **Zendesk administrator access**, because part of the setup takes place in Admin Center. You'll also need your organization name, which is the first part of your Zendesk web address. Depending on the connection method, Zendesk may ask for your email address and an API token, which is a secure key that lets one app access another.
- **A Jira Cloud account**, including your site address, email address and an API token. Decide which project should receive these issues.
- **A Slack channel** that your on-call team monitors.

Zendesk needs its own rule before it can send tickets to the flow. This part takes a little longer than the rest, and the steps below guide you through it.

## Set up the flow

1. Open the flow, choose **Use Template** and connect Zendesk in the **New Ticket** step. Leave **Organization** blank to include all customers.
2. Choose **Use Mock Data** to load a sample ticket. This makes its details available in the steps that follow.
3. Review the **Ticket priority** step. It's already configured to continue when the priority is urgent, so no changes are needed.
4. In **Create Issue**, connect Jira, then select a **Project** and **Issue Type**. Jira displays the fields for that project. Add the ticket's `subject` to Summary and its `url` to Description, so the assignee can open the original request.
5. In the Slack step, connect your workspace and select a **Channel**. Private channels appear after the app has been invited to them.
6. Choose **Publish**. This registers a webhook in Zendesk, which is a web address that receives ticket details automatically.

## Configure the Zendesk trigger

1. In Zendesk, open **Admin Center**, then go to **Objects and rules**, **Business rules** and **Triggers**.
2. Create a trigger that runs when a ticket is created.
3. For the action, choose to notify an active webhook and select the one whose name begins with **Activepieces New Ticket Webhook**. VirtuosoBuild is built on Activepieces, an open-source project, which is why this name appears.
4. Enter the following JSON body. Zendesk replaces each value in double braces with details from the ticket.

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

Save the trigger, then create a test ticket with its priority set to Urgent. It helps to let your team know beforehand, so the alert isn't mistaken for a real incident.

## Field reference

The examples below are sample data.

| Zendesk field | Example | Where it's used |
|---|---|---|
| `id` | 4182 | Slack message |
| `subject` | Checkout page won't load | Jira Summary, Slack message |
| `priority` | Urgent | Ticket priority check |
| `url` | yourcompany.zendesk.com/agent/tickets/4182 | Jira Description, Slack message |

## Troubleshooting

- **New tickets don't start the flow.** Confirm that the Zendesk trigger is active and uses the correct webhook. Turning the flow off and on creates a new webhook, which you'll need to select in the trigger again.
- **Some urgent tickets are missed.** Tickets often arrive without a priority and are marked urgent later. The option below covers these cases.
- **An individual ticket fails.** Quotation marks in a subject can sometimes make the JSON invalid. Test with a subject that contains quotation marks. If it fails, remove the subject from the JSON body and use the ticket link instead.

## Optional: include tickets marked urgent later

Create a second Zendesk trigger that runs when a ticket is updated and its priority changes to Urgent. Use the same webhook and JSON body. The existing flow processes both types of ticket, so you won't need a second one.

## Next step

Connect Jira and Slack first, then complete the Zendesk trigger and send one test ticket. When the issue and the alert both appear, your team is ready to respond to urgent requests from one place.
