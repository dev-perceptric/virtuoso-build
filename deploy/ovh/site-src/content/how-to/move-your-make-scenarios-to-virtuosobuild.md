---
id: VB-006
title: "How to move your Make scenarios to VirtuosoBuild: a 7-step guide for routers, iterators and data stores"
description: "VirtuosoBuild can't import a Make blueprint, so you move each scenario by rebuilding it as a flow. Export the blueprint as your checklist, map each module, router, filter and iterator to a VirtuosoBuild step, move data stores into tables, rebuild and test, run both side by side, then switch the scenario off."
url: /how-to/move-your-make-scenarios-to-virtuosobuild/
ai_prompt: "How do I move my Make scenarios to VirtuosoBuild?"
primary_keyword: "move your make scenarios to virtuosobuild"
updated: 2026-12-20
schema: TechArticle + HowTo + FAQPage
cta: "Start free trial"
cover: "Move from Make"
publish_date: 2026-12-21
---

# How to move your Make scenarios to VirtuosoBuild: a 7-step guide for routers, iterators and data stores

VirtuosoBuild can't import a Make blueprint, so you move each Make scenario by rebuilding it as a VirtuosoBuild flow. Export the scenario's blueprint as your checklist, match each module, router, filter and iterator to a VirtuosoBuild step, move any data stores into tables, then rebuild, test and run the flow next to the scenario until you're ready to switch the scenario off.

*Last updated: December 20, 2026*

Most of the work is in the mapping, since Make and VirtuosoBuild split the same job into slightly different pieces. Once you know which step replaces which module, rebuilding a scenario usually goes quickly.

A few words you'll see below. A **scenario** is an automation in Make, and a **flow** is the same idea in VirtuosoBuild. Make builds a scenario out of **modules**. VirtuosoBuild builds a flow out of a **trigger**, the event that starts it (such as a new row in a sheet), and **steps** that run after it (such as posting a Slack message). A **webhook** is a web address another system calls to start a flow.

## What you need before you move your Make scenarios

- **A VirtuosoBuild account.** The free trial lets you build and run flows with no credit card, as of December 2026. See [pricing](/pricing/).
- **Access to your Make account,** so you can export blueprints and read each module's settings.
- **A login for every app your scenarios use.** A blueprint doesn't carry your logins, so you'll sign in to each app once in VirtuosoBuild.
- **A test channel, sheet or inbox** for the side-by-side run, so the real one doesn't get every message twice.

## Step 1: Export your Make scenario blueprints and list them

A blueprint is Make's saved copy of a scenario. As of December 2026, Make's help center says it holds the scenario's modules, their settings and the values you mapped into each field. That makes it a good record to work from while you rebuild.

1. In Make, click **Scenarios** in the left sidebar and open a scenario.
2. Click the three dots in the upper right of the Scenario Builder, then **Export blueprint**. Make downloads a `.json` file named after the scenario.
3. Repeat for each scenario you want to keep. Skip scenarios that are inactive or no longer needed, since moving them only adds work.
4. Write down each scenario's name, its first module, every module after it in order, any routers, filters, iterators or aggregators, and any data stores it reads or writes.
5. Open the scenario's **History** tab and note how many operations and credits a typical run uses. As of December 2026, Make counts an operation each time a module runs, and for most apps one operation costs one credit. Make's help center also notes that bundles early in a scenario multiply the operations of every module after them, so scenarios with an iterator near the start are often the ones worth moving first.

It helps to keep this list in a VirtuosoBuild [table](/product/tables/). On the Automations home, **Create a Table** lets you start from scratch, and a status column (To do, Rebuilt, Testing, Done) shows where every scenario stands.

## Step 2: Map Make modules, routers and iterators to VirtuosoBuild steps

Go through your list and find the VirtuosoBuild trigger or step for each module. Here are a few common scenarios, using the names you'll see in VirtuosoBuild:

| What the Make scenario does | VirtuosoBuild trigger | VirtuosoBuild step |
|---|---|---|
| Watches a sheet for new rows and posts each one in Slack | Google Sheets: **New Row Added** | Slack: **Send Message To A Channel** |
| Saves email attachments to a Drive folder | Gmail: **New Attachment** | Google Drive: **Upload File** |
| Adds each Typeform entry to HubSpot | Typeform: **New Submission** | HubSpot: **Create or Update Contact** |
| Copies new Shopify orders to Airtable | Shopify: **New Order** | Airtable: **Create Airtable Record** |
| Summarizes new emails with OpenAI and posts the summary | Gmail: **New Email** | OpenAI: **Ask ChatGPT**, then Slack: **Send Message To A Channel** |

Make's built-in tools also have matches in VirtuosoBuild:

| Make tool | VirtuosoBuild step |
|---|---|
| Scenario schedule (run every so often) | Schedule: **Every X Minutes**, **Every Hour**, **Every Day**, **Every Week**, **Every Month** or **Cron Expression** |
| Webhooks > Custom webhook | Webhook: **Catch Webhook** |
| Router, with a fallback route | **Router**, with an **Otherwise** branch |
| Filter between two modules | A **Router** with one branch for the condition, and nothing in **Otherwise** |
| Iterator | **Loop on Items** |
| Array aggregator | No single step. See the note below the table |
| Data Store modules | **Tables**: **Find Records**, **Create Record(s)**, **Update Record**, **Get Record** and **Delete Record(s)** |
| JSON > Parse JSON | JSON: **Convert Text to JSON** |
| Error handlers (Retry, Skip, Resume) | **Retry on Failure** and **Add Error Handler** in each step's settings |
| Anything else | A **Code** step in TypeScript, or the HTTP step's **Send HTTP request** |

**Routers.** Make runs a router's routes one after another, in the order you set, and its fallback route takes the data that fits no other route. In VirtuosoBuild, a Router's **Execute** setting gives you two choices: **Only the first (left) matching branch** or **All matching paths from left to right**. If your Make routes can overlap and each matching one should run, pick the second. The **Otherwise** branch plays the part of Make's fallback route.

**Filters.** A Make filter stops a bundle (Make's word for one item of data, such as one email or one row) from going further when it fails the condition. To get the same result, add a Router, put the condition and the rest of the steps in its first branch, and leave **Otherwise** empty.

**Iterators and aggregators.** Make's Iterator splits a list into separate bundles, and an aggregator joins them back into one. **Loop on Items** covers the first half: it runs the steps inside it once for each item in its **Items** list. There's no aggregator step, and often you won't need one, because many actions take a whole list at once, such as Google Sheets **Add Multiple Rows** or Tables **Create Record(s)**. When you do need to combine items, a **Code** step can do it. For long lists, **Process in Batches** runs the list in parallel batches, which is faster when the order doesn't matter.

If an app your scenario uses isn't among the 750+ apps in VirtuosoBuild, the HTTP step can reach most apps that have an API.

## Step 3: Connect the apps your Make scenarios use

1. Open your project and choose **Connections**. It sits next to **Automations**, **Runs** and **Variables**.
2. Click **New Connection**, search for the app and sign in. Repeat for each app on your list. You only do this once per account, and every flow in the project can use it.

![The Connections page in a VirtuosoBuild project, with the New Connection list of apps open](/assets/img/guides/connections-new-connection.webp)

The page shows each connection's status and which flows use it, which helps you spot a login that still needs fixing before you test.

## Step 4: Move your Make data stores into VirtuosoBuild tables

A Make data store is a small database that scenarios read and write. In VirtuosoBuild, the same job goes to a [table](/product/tables/), and the Tables steps read and write it from any flow in the project.

1. On the Automations home, choose **Create a Table**, then **Start from scratch**, and add a column for each column in the data store.
2. Get the records out of Make as a CSV file. As of December 2026, Make's help center shows a scenario that reads a data store's records with the **Data Store > Search Records** module. You can send those records to a spreadsheet and download it as CSV.
3. Open the new table, choose **Import** and pick the CSV file. The records are added to the bottom of the table. There's a limit on how many records one import takes, and the import screen tells you what it is.

If a data store holds only a handful of records, typing them in can be quicker than exporting.

## Step 5: Rebuild each Make scenario as a VirtuosoBuild flow

You can build each flow by hand or ask Chat to draft it.

**In the builder:**

1. Go to **Automations**, choose **Build a Flow**, then **Start from scratch**. **Use Templates** is there too, which can save time if a template already matches your scenario.
2. Pick the trigger from your mapping, such as Google Sheets **New Row Added**, and choose the connection.
3. Add each step in the same order as the scenario's modules, with Routers and **Loop on Items** where the scenario had routers and iterators.
4. Map the fields. Click into each field and pick the matching value from an earlier step's output. Keep the blueprint open next to you, since it shows the exact value Make mapped into each field.
5. In each step's settings, turn on **Retry on Failure** where the Make module had a Retry error handler. It retries up to 4 times before the step fails. Use **Add Error Handler** where you want a different path on failure, since it adds Success and Failure branches.
6. Give the flow the scenario's name. That way your list and your flows line up.

![A new Untitled flow in the VirtuosoBuild flow builder, marked Not published, ready for its first trigger](/assets/img/guides/flow-builder-new.webp)

**With Chat:** describe the scenario in plain words, such as "When a new row is added to the Leads sheet, post it in #sales." Chat builds the flow from the apps already connected in your project. Open it in the builder afterwards to check each field and branch, since a one-line description can't capture every filter in your scenario. Chat needs an AI model before it can answer, and a platform admin adds one under **Platform Admin**, then **AI**. If nobody has done that yet, use the builder for now. See [Chat](/product/chat/) for more.

## Step 6: Test the VirtuosoBuild flow and run it side by side with the Make scenario

1. Click **Test Step** on the trigger to pull in a real sample, such as the newest row in your sheet.
2. Click **Test Step** on each step and read its output. Tests run for real, so point steps at your test channel or sheet for now.
3. When every step passes, click **Test Flow** to run the whole flow once. This is the closest match to Make's **Run once**.
4. Click **Publish** to turn the flow on. Publishing locks a version, and editing a live flow later opens a new draft.
5. Leave the Make scenario on for a few days and compare results. Every flow run shows up in **Runs**, where you can open a run and see each step's input, output and any error. In Make, the scenario's **History** tab shows the same events from its side.

Keep the new flow pointed at your test destination while both are on. If both write to the same sheet or channel, you'll get every row or message twice.

If the scenario starts from a custom webhook, the new flow has its own **Catch Webhook** address. Leave the sending system on Make's address until you're ready to switch, because each call only goes to one of them.

## Step 7: Switch off the Make scenario and go live on VirtuosoBuild

1. Point the flow's steps at the real destination and publish again.
2. Switch the scenario off in Make straight after with its **ON/OFF** button, so nothing runs twice.
3. For webhook scenarios, paste the flow's **Catch Webhook** address into the sending system now.
4. Mark the scenario as Done in your list, and check **Runs** over the next day. If a run fails, you can open it and choose **Retry from failed step**.

Keep the scenario and its blueprint for a while before you delete anything. If something was missed, you can still read its setup.

## When you shouldn't move your Make scenarios yet

- **When a scenario leans on aggregators or Commit and Rollback error handlers.** VirtuosoBuild has no direct match for these, so you'd rewrite that part with Code steps. If that part works well in Make, it may be worth leaving it there for now.
- **When an app has no match.** If a scenario uses an app that isn't in VirtuosoBuild and has no API the HTTP step can call, keep that scenario in Make.
- **During a busy period for that process.** A scenario that handles payments or orders is best moved when you have time to watch the side-by-side run.
- **When a few scenarios already work well and cost you little.** Moving takes time, so it pays off most when you also want AI steps, approval steps or shared [tables](/product/tables/) next to your automations.

## Limits of moving from Make to VirtuosoBuild

- **No blueprint import.** The **Import** option under **Build a Flow** reads flow files exported from VirtuosoBuild. A Make blueprint is also a `.json` file, but it isn't in that format, so each scenario is rebuilt by hand or with Chat.
- **Field mapping is manual.** Make's mapped values and VirtuosoBuild's field names don't always line up, so map and test each one.
- **Webhook addresses change.** Every system that calls a Make custom webhook needs the new address.
- **Run history stays in Make.** Past scenario runs don't move across. As of December 2026, Make's help center says you can export a scenario's history as a CSV file from the **History** tab, so do that before you close the account if you need a record.

## Moving from Make to VirtuosoBuild: frequently asked questions

### Can VirtuosoBuild import a Make blueprint?

No. As of December 2026, the Import option under Build a Flow only reads flows exported from VirtuosoBuild. Use the blueprint as your checklist and rebuild each scenario as a flow.

### What replaces a Make router in VirtuosoBuild?

The Router step. Set Execute to Only the first (left) matching branch or All matching paths from left to right, and use the Otherwise branch the way you'd use Make's fallback route.

### What replaces Make's Iterator and Array aggregator?

Loop on Items replaces the Iterator: it runs the steps inside it once for each item in a list. There's no aggregator step, so use an action that takes a whole list, such as Google Sheets Add Multiple Rows, or a Code step.

### Where do my Make data stores go?

Into VirtuosoBuild tables. Create a table with the same columns, import the records from a CSV file, and use the Tables steps, such as Find Records and Create Record(s), in place of the Data Store modules.

### Will my Make scenarios keep running while I rebuild?

Yes. Nothing changes in Make until you switch a scenario off, so you can rebuild and test at your own pace.

## Start your Make migration with one scenario

Pick the scenario you rely on most and rebuild it first, since that's where a side-by-side test tells you the most. [Start free trial](https://automations.virtuosobuild.com/sign-up) and you can have your first flow running next to it today. If you're also moving off Zapier, the [Zapier migration guide](/how-to/move-your-zapier-zaps-to-virtuosobuild/) walks through the same process for zaps, and [Workflows](/product/workflows/) covers what else the flow builder does.

Good luck with the move. More guides like this are in [How-to](/how-to/).
