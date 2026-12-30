---
id: VB-A001
title: "Log closed HubSpot deals in Google Sheets and Slack"
description: "Record every closed HubSpot deal in Google Sheets and notify your team in Slack. Includes a ready-made flow, setup steps and field details."
url: /automations/hubspot-closed-deal-to-google-sheets-and-slack/
updated: 2026-12-30
status: draft
schema: TechArticle
template: auto-hubspot-closed-deal-sheets-slack
group: Sales
cta: "Start free"
---

# Log closed HubSpot deals in Google Sheets and Slack

Keep an accurate record of closed deals without updating it by hand. When a deal reaches your closed stage in HubSpot, this flow adds it to a Google Sheet and notifies your team in Slack. That way, your sales log stays current and everyone sees the result at the same time.

{{flow}}

## What you'll need

- **A HubSpot account** with access to your deals. Confirm which deal stage your team uses for closed deals, because you'll select it during setup.
- **A Google Sheet** with these column headings in row 1: Deal, Amount, Close date, HubSpot ID. The flow reads its columns from that row, so add them before you begin.
- **A Slack channel** for deal notifications.
- **A VirtuosoBuild account.** You can create one when you open the flow.

## Set up the flow

1. Open the flow and choose **Use Template** to add an editable copy to your project.
2. Open the **Updated Deal Stage** step and connect HubSpot. Select the **Deal Pipeline** first, because it determines which options appear under **Deal Stage**. In most HubSpot accounts, the closed stage is called Closed Won.
3. Choose **Test Trigger** to load a recent deal. Real data makes the remaining steps easier to check.
4. In **Add Row**, connect Google Sheets and select your **Spreadsheet** and **Worksheet**. Your column headings appear as fields, which you can complete using the table below.
5. In **Send Message To A Channel**, connect Slack and select a **Channel**. The list only includes channels the app has joined. If yours is missing, type `/invite` in that channel to add the app.
6. Choose **Test Flow** and review the new row and message. When both are correct, choose **Publish**.

## Field reference

The examples below are sample data.

| Sheet column | HubSpot field | Example |
|---|---|---|
| Deal | `dealname` | Northside Dental, annual plan |
| Amount | `amount` | 4800 |
| Close date | `closedate` | 2026-11-20T15:04:00Z |
| HubSpot ID | `hs_object_id` | 18011922225 |

The Slack message includes the deal name, amount and close date by default. You can edit it in the **Message** field.

## Troubleshooting

- **The amount is blank.** HubSpot allows deals to close without an amount. If your reporting depends on this figure, consider making it a required field for the closed stage.
- **The notification is delayed.** The flow checks HubSpot on a schedule, usually every five minutes, so a short delay is expected.
- **A deal is listed twice.** A deal that leaves the closed stage and returns to it is recorded again. The HubSpot ID column helps you identify duplicates.

## Optional: notify the team about larger deals only

If your channel is busy, you can limit notifications by deal size. Add a **Router** between the Google Sheets and Slack steps. A router sends a flow down different paths based on conditions you set. Configure it to continue when `amount` is above your chosen value. Every deal is still recorded in the sheet, while Slack shows only the larger ones.

## Next step

Prepare your sheet, open the flow and test it with a recently closed deal. Once that first row is correct, your sales log is ready to maintain itself.
