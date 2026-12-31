# Record completed Trello cards in Google Sheets and Slack

URL: https://virtuosobuild.com/automations/trello-card-moved-to-google-sheets-and-slack/
Updated: 2026-12-30

Build a reliable history of completed work from the Trello board you already use. When a card moves to a list such as Done, this flow records it in a Google Sheet and shares the card link in Slack. You can then review past work at any time, and your team stays informed as each task is completed.

1. Card moves to the selected list
2. Record the card in Google Sheets
3. Notify the team in Slack

[Use this flow](https://automations.virtuosobuild.com/sign-up?from=%2Ftemplates%2Fvbtpld38e30df35d05d97&utm_source=automation-page&utm_content=trello-card-moved-to-google-sheets-and-slack)

## What you'll need

**A Trello API key and token.** Trello uses these two values to authorize the connection:

1. Open [Trello's Power-Up admin page](https://trello.com/power-ups/admin) and create a new Power-Up. It's needed only to issue your key, so you can give it any name.
2. On its API key page, generate a key and copy it.
3. On the same page, select the **Token** link, approve access and copy the token. The page also shows a Secret field, which isn't used for this connection.

**A Google Sheet** with these column headings in row 1: Card, Link, Last activity, Due. Each completed card is added as a new row.

**A Slack channel** for progress updates.

## Set up the flow

1. Choose **Use Template**, open **Card Moved to List** and enter your Trello key and token. Then select the **Board** and the **List** that represents completed work.
2. Choose **Test Trigger** to load cards already in that list. If the list is empty, add a sample card first.
3. In **Add Row**, connect Google Sheets and select your spreadsheet and worksheet. Match each column to the corresponding Trello field in the table below.
4. In the final step, connect Slack and select a **Channel**. If the channel isn't listed, use `/invite` in Slack to add the app to it.
5. Choose **Test Flow** and review the results. Once they're correct, choose **Publish** and move a card to confirm that the flow runs automatically.

## Field reference

The examples below are sample data.

| Sheet column | Trello field | Example |
|---|---|---|
| Card | `name` | Update holiday opening hours |
| Link | `url` | trello.com/c/abc123 |
| Last activity | `dateLastActivity` | 2026-12-04T09:12:00Z |
| Due | `due` | 2026-12-05T17:00:00Z |

## Troubleshooting

- **A new card isn't recorded.** The flow runs when a card moves from another list on the same board. Cards created directly in the completed list aren't included, so create them in an earlier list.
- **A card is recorded more than once.** Each time a card returns to the completed list, a new row is added. Sorting by the Link column groups these entries together.
- **Members appear as ID codes.** Trello provides member IDs in place of names. If you need to report on who completed the work, consider including the person's name in the card title.

## Optional: track an earlier stage

You can use the same flow for other stages, such as Ready for review. Create a copy, select the relevant list and choose the Slack channel your reviewers use. If you don't need a record of that stage, remove the Google Sheets step.

## Next step

Start with one board and let the flow run for a week. You'll have a useful record to review, along with a clear idea of any other details worth capturing. From there, extending it to more boards is a manageable step.
