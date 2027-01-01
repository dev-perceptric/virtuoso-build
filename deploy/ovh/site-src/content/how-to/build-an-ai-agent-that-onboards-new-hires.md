---
id: VB-025
title: "How to build an AI agent that onboards new hires: a BambooHR and Slack welcome that runs itself"
description: "Watch a BambooHR report for new people with the Report Field Changed trigger, wait until their start date, then let an agent invite them to the right Slack channels and send a personal welcome. Invites and messages can wait for approval."
url: /how-to/build-an-ai-agent-that-onboards-new-hires/
ai_prompt: "How do I build an AI agent that onboards new hires?"
primary_keyword: "ai agent that onboards new hires"
updated: 2027-01-01
schema: TechArticle + HowTo + FAQPage
cta: "Start free trial"
cover: "Onboard new hires with AI"
status: draft
---

# How to build an AI agent that onboards new hires: a BambooHR and Slack welcome that runs itself

To build an AI agent that onboards new hires, have a VirtuosoBuild flow watch a BambooHR report for new people, then hand each one to an agent that invites them to the right Slack channels and sends a welcome written for their role. A person can approve each invite and message first.

*Last updated: January 1, 2027*

A new colleague's first morning shapes how the job feels. This setup means the welcome arrives on time, even in a week when everyone in HR is busy.

## Which onboarding jobs suit an AI agent, and which don't

It's tempting to automate everything at once. We'd split the work like this:

| Job | Best done by | Why |
|---|---|---|
| Noticing a new hire in BambooHR | Flow | The same check every time |
| Telling IT and the manager | Flow | The message hardly changes |
| Choosing channels for the role | Agent | It depends on the team and the job |
| Writing a welcome that fits the person | Agent | Small details make it feel warm |
| Contracts, pay and ID checks | People and your HR system | Sensitive, and mistakes are serious |

A **flow** runs fixed steps in order. An **agent** reads a situation and decides which of its tools to use. Using a flow for the fixed parts keeps costs down and leaves the agent with the jobs where judgment helps.

## What you need for a BambooHR and Slack onboarding agent

- BambooHR connected with an API key, and Slack connected in the same VirtuosoBuild project. Every plan starts with a free trial, and no credit card is needed.
- A BambooHR report with these fields for each employee: name, work email, job title, department, manager and hire date. Note the report's ID, since the trigger asks for it. Keep pay, home address and birth date out of this report, because everything in it gets passed along the flow.
- A "channel guide", which is a short list of who should be in which Slack channel.
- A project that only HR can open. The run history keeps the details of each step, so it's best to limit who sees it.

## How BambooHR's trigger catches a new hire

VirtuosoBuild has one BambooHR trigger, **Report Field Changed**. It checks your report on a schedule and starts the flow when the field you chose changes for anyone. When somebody appears in the report for the first time, it also starts the flow, with an empty **oldValue**.

So choose the hire date as the **Field to Monitor**, then continue only when **oldValue** is empty. That way you catch new people and ignore corrections to existing ones.

There are no BambooHR actions yet as of January 2027, so the flow can read from your report but can't write anything back.

## Instructions for the new hire onboarding agent

```text
You welcome one new colleague in Slack. The task gives you their
name, work email, job title, department, manager and start date.

1. Use Find User by Email with their work email. If they don't have a
   Slack account yet, stop. Set slack_ready to false.
2. Pick channels from this guide and nothing else:
   - everyone: #general, #announcements, #help-it
   - Sales: #sales, #sales-wins
   - Engineering: #engineering, #deploys
   - Support: #support, #product-feedback
   Use List Channels to get the channel IDs.
3. Use Invite Users to Channel for each one.
4. Use Send Direct Message to write to the new colleague:
   - use the first name, and mention their team and manager
   - name two channels to look at first and say why
   - tell them who to ask for help
   - under 120 words, friendly, at most one emoji
5. Never mention pay, contract terms, age, health or the reason a
   previous person left.
6. Fill in slack_ready, channels and message_sent, then stop.
```

Listing the channels by name in step 2 is deliberate. Without a list, the agent may pick a private channel that merely sounds relevant.

## Slack tools for the onboarding agent, and what needs approval

| Tool | Reads or writes | What it may do |
|---|---|---|
| Find User by Email | Reads | Runs |
| List Channels | Reads | Runs |
| Invite Users to Channel | Writes | **Asks first** |
| Send Direct Message | Writes | **Asks first** |

Click the **Asks first** choice on both write tools. If you leave it alone, they run without asking when a flow starts the agent. After a few smooth starts, you could let invites run and keep approval for the personal message.

## How to build the new hire onboarding agent, step by step

1. Under **Agents > New agent**, create "New hire welcome". Paste in the instructions with your own channel guide.
2. Add the four Slack tools, pick your Slack connection, and set the approvals from the table.
3. Add the output fields **slack_ready** (Yes or no), **channels** (Text) and **message_sent** (Yes or no). Set **Max steps** to 12, then save.
4. Build a flow with BambooHR's **Report Field Changed** trigger. Enter the report ID and choose the hire date as the field.
5. Add a **Router** with one branch that continues only when **oldValue** is empty.
6. In that branch, use Slack's **Send Message To A Channel** to tell IT who is joining and when. They'll need the time to set up a laptop and accounts.
7. Add Delay's **Delay Until** and point it at the hire date, so the welcome lands on the first day.
8. Add **Run Agent**, choose "New hire welcome", and insert the person's details into **Task** with a label before each one.
9. Add another **Router**. If **slack_ready** is false, message the manager so they can fix the account and say hello themselves.
10. Test with a made-up employee and a colleague's Slack account, then publish.

## Sample first day with the onboarding agent

The names and messages here are made up.

| When | What happens |
|---|---|
| Two weeks before | Sam is added to BambooHR. The flow starts and IT gets a message. |
| First day, morning | The wait ends and the agent finds Sam's Slack account. |
| A few minutes later | Four channel invites and a welcome message appear on the **Approvals** page. |
| After approval | Sam joins the channels and reads: "Hi Sam, welcome to the support team! Priya is looking forward to working with you. Have a look at #support to see how we answer questions..." |

## Limits of an AI agent that onboards new hires

- Waits have a maximum length, set by your VirtuosoBuild environment. If you add people to BambooHR months ahead, test a long wait first, or run a daily check for people who start today.
- Approvals expire after 24 hours. On a first day that's too long to wait, so agree who will look at the **Approvals** page that morning.
- The agent can't create a Slack account. Someone in IT, or your identity provider, still does that.
- A welcome from a tool doesn't replace one from a person. It works best when the manager also says hello.

## FAQ: onboarding new hires with an AI agent

### Can the agent also book first-week meetings?

Yes. Google Calendar has **Find Free Time Slots** and **Create Event** actions you can add as tools. Set Create Event to **Asks first**, because it places something in other people's calendars.

### Do I need BambooHR for this?

No. Any trigger that tells you about a new hire will work. If you keep a start-date spreadsheet, Google Sheets' **New Row Added** is a good stand-in.

### Is it safe to send employee details through an AI agent?

Send as little as you can. This setup uses work details only, and the report leaves out pay and personal information. Check your company's privacy rules and your AI provider's terms before you go live, especially if you hire in several countries.

### Can it answer the new hire's questions too?

This agent runs once and stops. For questions, a separate chat with your handbook as its source is a better fit, and the welcome message can point to it.

## Start your free trial and plan one great first day

[Start your free trial](https://automations.virtuosobuild.com/sign-up), connect BambooHR and Slack, and rehearse with a made-up new hire. The [AI agents](/product/agents/) page shows what else you can hand over, and [AI governance](/enterprise/ai-governance/) covers who can see and approve what. Your next colleague is going to feel very welcome.
