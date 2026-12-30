---
id: VB-A004
title: "Trello card moved to Google Sheets and Slack: ready-made flow"
description: "Keep a log of finished Trello cards in Google Sheets and tell your team in Slack. Open the ready-made flow, pick your board and list, then test it."
url: /automations/trello-card-moved-to-google-sheets-and-slack/
updated: 2026-12-30
status: draft
schema: TechArticle
template: auto-trello-card-moved-sheets-slack
group: Operations
cta: "Start free"
---

# Log finished Trello cards in Google Sheets and tell your team in Slack

Trello is great for seeing what's happening now, but it's harder to look back at what got done last month. With this flow, each card you move to a list such as Done is written to a Google Sheet, and a short message with the card link goes to Slack.

{{flow}}

## Gather these first

**Your Trello key and token.** Trello asks for both, and finding them takes a few clicks:

1. Go to [Trello's Power-Up admin page](https://trello.com/power-ups/admin) and create a new Power-Up. It's only there to hold your key, so any name works.
2. On its API key page, generate a key and copy it.
3. On the same page, follow the **Token** link, approve access and copy the token. There's also a box called Secret, which looks similar. You won't need that one.

**A spreadsheet with a header row.** Type Card, Link, Last activity and Due into the first four cells. Each finished card will become one row underneath.

**A Slack channel** where a steady trickle of updates is welcome.

## Connect your board, sheet and channel

1. Press **Use Template** and open **Card Moved to List**. Add your Trello key and token, then select the **Board** and the **List** that means "finished" for your team.
2. Use **Test Trigger** to bring in cards that are already in that list. If it's empty, drop a practice card there first.
3. Go to **Add Row**, sign in to Google and find your spreadsheet and tab. Match the four headings to the card details shown below.
4. Open the last step, sign in to Slack and set the **Channel**. The list shows channels the app has joined, so add it with `/invite` if yours is missing.
5. Try **Test Flow** and look at the results. When they seem right, press **Publish**, then move a real card across to see it work on its own.

## Matching card details to columns

The sample card below is made up.

| Column | Trello detail | Sample |
|---|---|---|
| Card | `name` | Update the holiday opening hours |
| Link | `url` | trello.com/c/abc123 |
| Last activity | `dateLastActivity` | 2026-12-04T09:12:00Z |
| Due | `due` | 2026-12-05T17:00:00Z |

## Small surprises with Trello

- **New cards don't trigger it.** A card has to move in from another list on the same board. One that's created directly in Done won't be logged, so it helps to start cards further left.
- **A card can show up more than once.** If someone moves it back to fix something and then finishes it again, you'll have two rows. Sorting by the Link column brings them together.
- **People appear as codes.** Trello sends member IDs where you might expect names. If you'd like to track who did the work, putting a name in the card title is an easy way round it.

## Watch a different list instead

The same flow is handy at the start of the work too. Make a copy, point it at a list like Ready for review, and choose the Slack channel your reviewers use. They'll see each card as it arrives, and you can take out the Google Sheets step if you don't need a record.

## Your next step

Pick one board to begin with, ideally a small one, and let the flow run for a week. By then you'll have a real log to look through, and you'll know which columns you'd like to add. Your future self will thank you at the next monthly review.
