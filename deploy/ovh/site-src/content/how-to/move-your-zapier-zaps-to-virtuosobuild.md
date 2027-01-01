---
id: VB-004
title: "How to move your Zapier zaps to VirtuosoBuild: a 7-step migration guide"
description: "VirtuosoBuild doesn't import Zapier zaps automatically, so you move them by rebuilding each zap as a flow. List your zaps, match each trigger and action to its VirtuosoBuild version, rebuild and test, run both side by side, then turn the zap off."
url: /how-to/move-your-zapier-zaps-to-virtuosobuild/
ai_prompt: "How do I move my Zapier zaps to VirtuosoBuild?"
primary_keyword: "move your zapier zaps to virtuosobuild"
updated: 2026-12-20
schema: TechArticle + HowTo + FAQPage
cta: "Start free trial"
cover: "Move from Zapier"
---

# How to move your Zapier zaps to VirtuosoBuild: a 7-step migration guide

VirtuosoBuild doesn't import Zapier zaps automatically, so you move them by rebuilding each zap as a VirtuosoBuild flow. List your zaps, match each zap's trigger and actions to the same app's trigger and actions in VirtuosoBuild, rebuild and test the flow, run it side by side with the zap for a few days, then turn the zap off.

*Last updated: December 20, 2026*

A few words you'll see below. A **zap** is an automation in Zapier, and a **flow** is the same idea in VirtuosoBuild. A **trigger** is the event that starts it, such as a new form response. An **action** is a step it then takes, such as adding a row to a sheet. A **webhook** is a web address another system calls to start a flow.

{{homepage: zapier}}

## What you need before you move your Zapier zaps

- **A VirtuosoBuild account.** The free trial lets you build and run flows with no credit card, as of December 2026. See [pricing](/pricing/).
- **Access to your Zapier account,** so you can list your zaps and read each step.
- **A login for every app your zaps use.** You'll sign in to each app once in VirtuosoBuild.
- **A test channel, sheet or inbox** for the side-by-side run, so you don't get double messages in the real one.

## Step 1: List the Zapier zaps you want to move

1. In Zapier, save a record of every zap's steps. Zapier's help center explains how to download your zaps on your plan, and the setting's name has changed over time, so it's worth looking it up there. If you can't download them, open each zap and note its steps by hand.
2. Note which app logins each zap uses. That gives you the list of connections you'll set up in Step 3.
3. Write down each zap you want to keep: its name, its trigger, its actions in order, who owns it, and whether it's still on. Skip zaps that are off or no longer needed, since moving them only adds work.

It helps to keep this list in a VirtuosoBuild [table](/product/tables/). On the Automations home, **Create a Table** lets you start from scratch or import one, and a status column (To do, Rebuilt, Testing, Done) shows you where every zap stands.

## Step 2: Map each Zapier trigger and action to VirtuosoBuild

Go through your list and find the VirtuosoBuild trigger and action for each step. Here are a few common zaps, using the names you'll see in VirtuosoBuild:

| What the zap does | VirtuosoBuild trigger | VirtuosoBuild action |
|---|---|---|
| Saves each Typeform entry to a sheet | Typeform: **New Submission** | Google Sheets: **Add Row** |
| Sends new emails to a Slack channel | Gmail: **New Email** | Slack: **Send Message To A Channel** |
| Adds new HubSpot contacts to a Mailchimp list | HubSpot: **New Contact** | Mailchimp: **Add or Update Subscriber** |
| Posts each Stripe payment in Slack | Stripe: **New Payment** | Slack: **Send Message To A Channel** |
| Turns Google Forms answers into CRM contacts | Google Forms: **New Response** | HubSpot: **Create or Update Contact** |

Zapier's built-in tools, such as Filter and Delay, have their own matches:

| Zapier built-in | VirtuosoBuild step |
|---|---|
| Schedule by Zapier | Schedule: **Every Hour**, **Every Day**, **Every Week**, **Every Month** or **Cron Expression** |
| Webhooks by Zapier (receiving data) | Webhook: **Catch Webhook** |
| Filter by Zapier, Paths by Zapier | **Router**, which sends the run down a different path for each case |
| Delay by Zapier | Delay: **Delay For** or **Delay Until** |
| Formatter by Zapier | **Text Helper** (for example **Replace**, **Split**) and **Date Helper** (for example **Format Date**) |
| Code by Zapier | A **Code** step, written in TypeScript |

If a zap repeats a step for every item in a list, use **Loop on Items**. If an app you use isn't among the 750+ apps, the HTTP step can reach most apps that have an API.

## Step 3: Connect the apps your zaps use

1. Open your project and choose **Connections**. It sits next to **Automations**, **Runs** and **Variables**.
2. Click **New Connection**, search for the app and sign in. Repeat for each app on your list. You only do this once per account, and every flow in the project can use it.

![The Connections page in a VirtuosoBuild project, with the New Connection list of apps open](/assets/img/guides/connections-new-connection.webp)

The page shows each connection's status and which flows use it, which helps you spot a login that still needs fixing before you test.

## Step 4: Rebuild each zap as a VirtuosoBuild flow

You can build each flow by hand or ask Chat to draft it.

**In the builder:**

1. Go to **Automations**, choose **Build a Flow**, then **Start from scratch**. (**Use Templates** is there too, which can save time if a template already matches your zap.)
2. Pick the trigger from your mapping, such as Typeform **New Submission**, and choose the connection.
3. Add each action in the same order as the zap.
4. Map the fields. Click into each field and pick the matching value from the trigger's output. Field names can differ from Zapier's, so check each one against your zap instead of going by position.
5. Give the flow the zap's name. That way your list and your flows line up.

![A new Untitled flow in the VirtuosoBuild flow builder, marked Not published, ready for its first trigger](/assets/img/guides/flow-builder-new.webp)

**With Chat:** describe the zap in plain words, such as "When a Typeform entry comes in, add a row to the Leads sheet." Chat builds the flow from the apps already connected in your project. Open it in the builder afterwards to check each field, since you know the details of your zap better than a one-line description does. Chat needs an AI model before it can answer, and a platform admin adds one under **Platform Admin**, then **AI**. If nobody has done that yet, use the builder for now. See [Chat](/product/chat/) for more.

## Step 5: Test the new flow with real data

1. Click **Test Step** on the trigger to pull in a real sample, such as your latest form entry.
2. Click **Test Step** on each action and read its output. The test runs for real, so point actions at your test channel or sheet for now.
3. When every step passes, click **Test Flow** to run the whole thing once.

## Step 6: Run the zap and the flow side by side

1. Click **Publish** to turn the flow on. Publishing locks a version, and editing a live flow later opens a new draft.
2. Leave the zap on. For a few days, both will run on the same events.
3. Compare results. Every run shows up in **Runs**, where you can open a run and see each step's input, output and any error. Check the zap's history in Zapier for the same events.

Keep the new flow pointed at your test destination during this step. If both write to the same sheet or channel, you'll get every row or message twice.

If the zap starts from a webhook, the new flow has its own webhook address. Leave the sending system on the old one until you're ready to switch, because only one of them can receive each call.

## Step 7: Turn off the zap and switch over

1. Change the flow's actions to the real destination and publish again.
2. Turn the zap off in Zapier straight after, so nothing runs twice.
3. For webhook zaps, paste the flow's **Catch Webhook** address into the sending system now.
4. Mark the zap as Done in your list, and check **Runs** over the next day.

Keep the zap switched off for a while before you delete it. If something was missed, you can still read its setup.

## When you shouldn't move your zaps off Zapier yet

- **When an app has no match.** If a zap uses an app that isn't in VirtuosoBuild and has no API the HTTP step can call, keep that zap in Zapier.
- **During a busy period for that process.** A zap that handles payments or orders is best moved when you have time to watch the side-by-side run.
- **When a few zaps already work well and cost you little.** Moving takes time, so it pays off most when you're also bringing in AI steps, approvals or [tables](/product/tables/) your zaps don't have.

## Limits of moving from Zapier to VirtuosoBuild

- **No automatic import.** The **Import** option under **Build a Flow** is for flow files exported from VirtuosoBuild. It doesn't read Zapier's export, so each zap is rebuilt by hand or with Chat.
- **Field mapping is manual.** Fields in the same app can have different names here, so map and test each one.
- **Webhook addresses change.** Every system that calls a Zapier webhook needs the new address.
- **History stays in Zapier.** Past zap runs don't move across. If you need a record, check Zapier's help center for how to export your zap history before you close the account.

## Moving from Zapier to VirtuosoBuild: frequently asked questions

### Can VirtuosoBuild import my Zapier export?

No. As of December 2026, the Import option under Build a Flow only reads flows exported from VirtuosoBuild. Use the Zapier export as your checklist and rebuild each zap as a flow.

### Will my zaps keep running while I rebuild?

Yes. Nothing changes in Zapier until you turn a zap off, so you can rebuild and test at your own pace.

### Do I need to know how to code?

No. Most flows are built by picking a trigger and adding steps. Code steps are there for the rare step that needs them, such as a Code by Zapier step you're moving across.

### Can Chat build the flow for me?

Yes, once a platform admin has added an AI model under Platform Admin, then AI. Describe the zap in plain words and Chat builds a flow from the apps connected in your project. It's worth opening it in the builder to check the field mapping before you publish.

### What happens if a step fails after I switch?

Failed steps try again on their own. If the run still fails, you get an alert and can open the run in **Runs** to see which step broke and why. More on this in [Workflows](/product/workflows/).

## Start your Zapier migration with one zap

Pick your busiest zap and rebuild it first, since that's where a side-by-side test tells you the most. [Start free trial](https://automations.virtuosobuild.com/sign-up) and you can have your first flow running alongside it today.

Good luck with the move. More guides like this are in [How-to](/how-to/).
