---
id: VB-A001
title: "HubSpot closed deal to Google Sheets and Slack: ready-made flow"
description: "Log each closed HubSpot deal in Google Sheets and share the news in Slack. Open the ready-made flow, connect your three accounts and test it first."
url: /automations/hubspot-closed-deal-to-google-sheets-and-slack/
updated: 2026-12-30
status: draft
schema: TechArticle
template: auto-hubspot-closed-deal-sheets-slack
group: Sales
cta: "Start free"
---

# Send closed HubSpot deals to Google Sheets and Slack

When a deal reaches your closed stage in HubSpot, this flow adds it to a Google Sheet and then posts the news in Slack. You get a running list of wins that's easy to total up, and your team hears about each one without anyone typing it out.

{{flow}}

## What you'll need

- **A HubSpot account** that can see your deals. Think about which stage means "won" for your team, because you'll pick it during setup.
- **A Google Sheet** with these headings in row 1: Deal, Amount, Close date, HubSpot ID. The flow reads that first row, so it helps to add the headings before you connect anything.
- **A Slack channel** for the good news.
- **A VirtuosoBuild account.** You can create one when you open the flow.

## Set it up

1. Open the flow above and choose **Use Template**, so you have your own copy to edit.
2. Open the first step, **Updated Deal Stage**, and connect HubSpot. Pick your **Deal Pipeline** first, since the **Deal Stage** list depends on it. In most HubSpot accounts the stage you want is called Closed Won.
3. Choose **Test Trigger** to load a recent deal. Working with a real deal makes the next steps easier to check.
4. In **Add Row**, connect Google Sheets, then choose your **Spreadsheet** and **Worksheet**. Your four headings appear as boxes. Fill each one from the table below.
5. In **Send Message To A Channel**, connect Slack and pick your **Channel**. If you can't see it, type `/invite` in that Slack channel and add the app, because the list only shows channels it belongs to.
6. Choose **Test Flow**, look at the new row and message, and then **Publish** when you're happy with both.

## What goes in each box

The example values here are made up, so you can see the shape of the data.

| Sheet heading | HubSpot detail to pick | Example |
|---|---|---|
| Deal | `dealname` | Northside Dental, yearly plan |
| Amount | `amount` | 4800 |
| Close date | `closedate` | 2026-11-20T15:04:00Z |
| HubSpot ID | `hs_object_id` | 18011922225 |

The Slack message already uses the name, amount and close date. You can reword it in the **Message** box.

## If something looks off

- **The amount is empty.** HubSpot lets people close a deal without an amount. If that happens often, you could make the amount required for that stage in HubSpot, so your totals stay useful.
- **The message takes a few minutes.** This trigger checks HubSpot on a schedule, usually about every five minutes, so a short wait is normal.
- **The same deal appears twice.** A deal that leaves the closed stage and comes back counts as a new arrival. The HubSpot ID column makes repeats easy to spot.

## A version for bigger deals only

If your channel gets busy, try adding a **Router** between the sheet and Slack. A router is a step that sends the flow down different paths. Set it to continue when `amount` is above a number you choose. Every deal still lands in your sheet, and Slack hears about the larger ones.

## Your next step

Add the four headings to a blank sheet, then open the flow and test it with one deal you closed recently. Once that row looks right, you're most of the way there. Enjoy watching the list grow.
