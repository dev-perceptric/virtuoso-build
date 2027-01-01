---
id: VB-017
title: "How to build an AI agent that writes CRM notes after every sales call, with Fireflies and Salesforce"
description: "Start a flow on Fireflies' Meeting Summarized trigger, hand the meeting to an agent, and let it find the right Salesforce opportunity and write a structured note. Next steps become tasks, and changes to the deal wait for approval."
url: /how-to/build-an-ai-agent-that-writes-crm-notes-after-every-sales-call/
ai_prompt: "How do I build an AI agent that writes CRM notes after every sales call?"
primary_keyword: "ai agent that writes crm notes after every sales call"
updated: 2027-01-01
schema: TechArticle + HowTo + FAQPage
cta: "Start free trial"
cover: "CRM notes after every call"
status: draft
---

# How to build an AI agent that writes CRM notes after every sales call, with Fireflies and Salesforce

To build an AI agent that writes CRM notes after every sales call, start a VirtuosoBuild flow on Fireflies' **Meeting Summarized** trigger and pass the meeting to an agent. The agent reads the summary, finds the matching Salesforce opportunity, and saves a note in the same format every time.

*Last updated: January 1, 2027*

Your reps get their time back after each call, and managers get notes they can compare. This guide uses Fireflies to record calls and Salesforce as the CRM, which is short for customer relationship management, the system that holds your deals.

## What a good CRM note from a sales call looks like

It helps to decide on the format before you build anything, because the agent will copy it faithfully. Here's one that works for most sales teams, filled in with a made-up call:

```text
CALL NOTE: Maple Studio, 14 January

Why they're looking: month-end reporting takes three days
Who was there: Ana (operations lead), Jo (finance)
What they liked: approvals, one place for all apps
Concerns: wants to see how access is controlled
Budget and timing: wants a decision by the end of February
Next step: we send the security overview by Friday
Not discussed: who signs the contract
```

The last line is easy to overlook and very useful. It shows the rep what to ask next time, and it gives the agent an honest place to put gaps.

## What you need to automate sales call notes

- A Fireflies account that records your sales calls and a Salesforce account that can edit opportunities, both connected in one VirtuosoBuild project.
- A VirtuosoBuild account. The free trial doesn't need a credit card.
- Contacts in Salesforce with correct email addresses, since that's how the agent works out which deal a call belongs to.
- Consent to record. Rules on recording calls differ by place, so check what applies to you and tell people at the start of the call.

## Why the flow starts on Meeting Summarized

Fireflies has two triggers that look alike. **New Transcription Completed** fires when the transcript is ready, and the summary may still be on its way. **Meeting Summarized** fires once Fireflies has finished its AI summary. Waiting for the second one means the agent always has a summary to read, which is shorter and cheaper to work with than a full transcript.

Fireflies can occasionally send the same meeting again, for example after someone edits the notes. The instructions below ask the agent to put the meeting ID in the note title, so a duplicate is easy to spot.

## Instructions for the sales call notes agent

```text
You write one CRM note for one sales call. The task gives you a
Fireflies meeting ID, the title and the participants' emails.

FIND THE DEAL
- Ignore email addresses from our own company, [yourcompany.com].
- Use Search Contacts with each remaining email address.
- Use Search Opportunities with the contact's account ID. Only look
  at open opportunities.
- If there is exactly one, use it. If there are none or several, don't
  guess. Set status to needs_person and list what you found.

READ THE CALL
- Use Get Meeting Summary first.
- Use Get Meeting Transcript only to check a number, a date or a name.

WRITE
- Use Create Note on the opportunity. Title: "Call note" plus the
  meeting ID. Body: the seven headings in this order: Why they're
  looking, Who was there, What they liked, Concerns, Budget and
  timing, Next step, Not discussed.
- Write "Not discussed" when something didn't come up. Never fill a
  gap with a guess.
- For each next step that we promised, use Create Task with a due date.
- If the call clearly changed the deal's next step, use Update
  Opportunity to change Next Step only.

Leave out personal remarks, health details and gossip.
```

The "don't guess" rule on finding the deal is the most important line here. A note on the wrong opportunity can mislead a whole team, and a missing note only costs someone a minute.

## Fireflies and Salesforce tools for the notes agent

| Tool | Reads or writes | What it may do |
|---|---|---|
| Fireflies: Get Meeting Summary | Reads | Runs |
| Fireflies: Get Meeting Transcript | Reads | Runs |
| Salesforce: Search Contacts | Reads | Runs |
| Salesforce: Search Opportunities | Reads | Runs |
| Salesforce: Create Note | Writes | Runs |
| Salesforce: Create Task | Writes | Runs |
| Salesforce: Update Opportunity | Writes | **Asks first** |

Notes and tasks add something new, so a mistake is easy to remove. Updating an opportunity changes what's already there, and forecasts may depend on it. That's why it asks a person first. Salesforce has more than 90 actions in VirtuosoBuild, including some that delete records, and it's best to leave those out of this agent completely.

## How to build the CRM notes agent, step by step

1. Open **Agents > New agent** and call it "Call notes". Paste in the instructions with your company's domain filled in.
2. Add the seven tools. On each one, choose the connection and click the **What it may do** choice from the table. Clicking matters for the write tools, because an untouched one runs without asking when a flow starts the agent.
3. Add the output fields **status**, **opportunity_id** and **summary**, all Text. Set **Max steps** to 15, since a call with several guests needs a few lookups.
4. Save, then create a flow in **Automations** with Fireflies' **Meeting Summarized** as the trigger.
5. If Fireflies also records internal meetings, add a **Router** that only continues when the participants include someone outside your company. That way, team meetings never reach your CRM.
6. Add **Run Agent**, choose "Call notes", and insert the meeting ID, title and participants into **Task**.
7. Add a second **Router**. When **status** is needs_person, send the call's owner a Slack message with Slack's **Send Message To A User**, including what the agent found.
8. Test with one finished call, read the note in Salesforce next to the recording, then publish.

## How one sales call moves through the agent

This timeline is an illustration with made-up details.

| What happens | Who does it |
|---|---|
| The call with Maple Studio ends | Your rep |
| The summary is ready and the flow starts | Fireflies |
| Ana's email leads to the Maple Studio account and its one open opportunity | Agent |
| The note and a "Send security overview" task are saved | Agent |
| A change to Next Step waits on the **Approvals** page | Agent |
| The rep reads the card and clicks **Approve** | Your rep |

## Limits of AI-written CRM notes

- The note is only as good as the recording. Poor audio, or two people sharing one microphone, can lead to the wrong name beside a quote.
- The agent works from email addresses, so someone who joins by phone may not be matched.
- Summaries can miss tone. If a call went badly in a way that words don't show, the rep should still add a line.
- An approval that isn't answered within 24 hours expires and the change isn't made.

## FAQ: AI agents that write CRM notes after sales calls

### Can I use HubSpot in place of Salesforce?

Yes. HubSpot has **Find Contact**, **Create Note** and **Create Task** actions that cover the same jobs. You'd swap the Salesforce tools and adjust the "find the deal" part of the instructions.

### Should the agent save the full transcript in the CRM?

We'd save the note and keep the transcript in Fireflies. A short note gets read, and keeping the recording in one place makes it simpler to control who can open it.

### Will it create a new opportunity if it can't find one?

No. This agent doesn't have a tool for that, so it marks the call as needs_person. It keeps your pipeline free of accidental deals.

### How do reps correct a note?

They edit it in Salesforce as usual. If the same mistake happens twice, add a line about it to the instructions, and every later call benefits.

## Start your free trial and write your first call note

[Start your free trial](https://automations.virtuosobuild.com/sign-up), connect Fireflies and Salesforce, and run the agent on yesterday's best call. To see how agents fit with the rest of your sales work, have a look at [AI agents](/product/agents/) and [AI governance](/enterprise/ai-governance/). Here's to never typing up a call at 6 p.m. again.
