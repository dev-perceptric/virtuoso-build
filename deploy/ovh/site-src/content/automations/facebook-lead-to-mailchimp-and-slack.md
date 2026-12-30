---
id: VB-A005
title: "Facebook lead to Mailchimp and Slack: ready-made flow"
description: "Add new Facebook leads to Mailchimp with an email confirmation step, and tell your team in Slack. Open the ready-made flow and test it with one lead."
url: /automations/facebook-lead-to-mailchimp-and-slack/
updated: 2026-12-30
status: draft
schema: TechArticle
template: auto-facebook-lead-mailchimp-slack
group: Marketing
cta: "Start free"
---

# Add Facebook leads to Mailchimp and alert your team in Slack

People who fill in a lead form are usually most interested right then. This flow helps you answer while you're still fresh in their mind. Each new lead from Facebook goes into your Mailchimp audience, and a Slack message gives your team the person's name, email and campaign.

{{flow}}

## What this flow needs from you

- **Access to the Facebook Page** that runs your lead ads, with permission to see its leads.
- **A lead form that asks for an email address.** Mailchimp can't add someone without one.
- **A Mailchimp audience**, which is Mailchimp's name for a contact list.
- **Somewhere in Slack to post.** Leads contain personal details, so a channel limited to the people who follow up is a good choice.

## Get it running

1. Select **Use Template** to make the flow yours, then sign in to Facebook from the **New Lead** step.
2. Choose your **Page**. Under **Form**, you can stay with one form or pick **All Forms**. One form is easier to begin with, because every form can ask different questions.
3. Select **Test Trigger** to fetch recent leads. If you don't have any, Meta has a [lead ads testing tool](https://developers.facebook.com/docs/marketing-api/guides/lead-ads/testing-troubleshooting/) that makes a practice one. Change its email to your own address, since Mailchimp may turn away an invented one.
4. In **Add or Update Subscriber**, sign in to Mailchimp and choose the **Audience**. The email address is filled in for you.
5. In the Slack step, sign in and choose where the alert should go. The app has to be a member of that channel before you can select it.
6. Select **Test Flow**. You should get a Slack alert and a confirmation email from Mailchimp. If both arrive, select **Publish**.

## Why new contacts start as Pending

**Status if New** is set to **Pending**. That means Mailchimp emails the person and asks them to confirm before they join your list. Filling in a form for a quote doesn't always mean someone wants your newsletter, so this gives them a clear choice.

If your form already asks for permission to send marketing emails, you may prefer **Subscribed**. The rules differ from country to country, so it's worth checking the ones that apply to you.

## Which lead details go where

This lead is made up.

| Lead detail | Sample | Goes to |
|---|---|---|
| `email` | jo@example.com | Mailchimp and Slack |
| `full_name` | Jo Martin | Slack |
| `campaign_name` | Spring open day | Slack |
| `phone_number` | +1 555 555 0100 | Not used yet, ready if you want it |

## When a lead doesn't come through

- **The email is missing.** Check that the form has an email question, then test again. Without an address, the flow stops at Mailchimp and the Slack alert isn't sent.
- **Mailchimp says a field is required.** Your audience may ask for extra details, such as a first name. You can fill them in under **Merge Fields**, or turn on **Skip Merge Validation** to save the contact without them.
- **The Slack alert has a blank name or campaign.** Some forms ask for first and last name separately, and practice leads don't belong to a campaign. If your form does that, pick `first_name` and `last_name` in the Slack **Message** box instead.
- **You can't find the person among your subscribers.** They may not have confirmed yet. Someone who was already in the audience also keeps the status they had before.

## Tag people by campaign

In the Mailchimp step, add `campaign_name` to **Tags**. Every contact then carries the name of the campaign that brought them in. It's best for forms you only use in ads, because a lead that didn't come from an ad has no campaign name to add. Later on, you can send the open day crowd something different from the people who asked for a price.

## Your next step

Choose your busiest lead form and send one practice lead through it, using your own email. You'll see exactly what a new contact sees, which is a lovely way to check your welcome feels right. Good luck with the campaign.
