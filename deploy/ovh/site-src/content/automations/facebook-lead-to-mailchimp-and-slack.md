---
id: VB-A005
title: "Send Facebook leads to Mailchimp and Slack"
description: "Add new Facebook leads to Mailchimp, request email confirmation and notify your team in Slack. Includes a ready-made flow and setup steps."
url: /automations/facebook-lead-to-mailchimp-and-slack/
updated: 2026-12-30
status: draft
schema: TechArticle
template: auto-facebook-lead-mailchimp-slack
group: Marketing
cta: "Start free"
---

# Send Facebook leads to Mailchimp and Slack

Follow up with new leads while their interest is still high. When someone submits your Facebook lead form, this flow adds them to your Mailchimp audience and sends their details to your team in Slack. New contacts are asked to confirm their email address first, which helps you maintain a list of people who want to hear from you.

{{flow}}

## What you'll need

- **Access to your Facebook Page**, including permission to view its leads.
- **A lead form that collects email addresses**, because Mailchimp requires one for each contact.
- **A Mailchimp audience.** This is Mailchimp's term for a contact list.
- **A Slack channel** with limited membership. Lead details are personal information, so we suggest sharing them only with the people who follow up.

## Set up the flow

1. Choose **Use Template**, then connect Facebook in the **New Lead** step.
2. Select your **Page**. Under **Form**, choose a specific form or **All Forms**. We recommend starting with one, because the questions can differ between forms.
3. Choose **Test Trigger** to load recent leads. If you don't have any yet, you can create one with Meta's [lead ads testing tool](https://developers.facebook.com/docs/marketing-api/guides/lead-ads/testing-troubleshooting/). Use your own email address for the test lead, because Mailchimp may reject an invalid one.
4. In **Add or Update Subscriber**, connect Mailchimp and select an **Audience**. The email address field is already completed.
5. In the Slack step, connect your workspace and select a channel. The app needs to be a member of the channel before it appears in the list.
6. Choose **Test Flow**. You should receive a Slack notification and a confirmation email from Mailchimp. When both arrive, choose **Publish**.

## Email confirmation and consent

**Status if New** is set to **Pending**, so Mailchimp asks each new contact to confirm their subscription. A person who requests a quote may not expect marketing emails, and this step lets them make that choice.

If your form already collects marketing consent, **Subscribed** may be more suitable. Requirements vary by country, so please check the rules that apply to your business.

## Field reference

The examples below are sample data.

| Lead field | Example | Where it's used |
|---|---|---|
| `email` | jo@example.com | Mailchimp, Slack |
| `full_name` | Jo Martin | Slack |
| `campaign_name` | Spring open day | Slack |
| `phone_number` | +1 555 555 0100 | Available to add if needed |

## Troubleshooting

- **The lead has no email address.** Confirm that your form includes an email question. Without an address, the flow stops at the Mailchimp step and no Slack notification is sent.
- **Mailchimp reports a required field.** Your audience may require more information, such as a first name. Provide it under **Merge Fields**, or turn on **Skip Merge Validation** to save the contact without it.
- **The name or campaign is blank in Slack.** Some forms collect first and last names separately, and test leads aren't linked to a campaign. For separate names, use `first_name` and `last_name` in the Slack **Message** field.
- **A contact isn't listed as subscribed.** They may not have confirmed their email address yet. Contacts who were already in your audience keep their existing status.

## Optional: tag contacts by campaign

In the Mailchimp step, add `campaign_name` to **Tags**. Each contact is then labelled with the campaign that generated the lead, so you can send more relevant follow-up emails. This works best for forms used only in ads, because other leads don't include a campaign name.

## Next step

Submit a test lead with your own email address to see the process as a new contact would. It's a practical way to check that your first impression is clear and welcoming before real leads arrive.
