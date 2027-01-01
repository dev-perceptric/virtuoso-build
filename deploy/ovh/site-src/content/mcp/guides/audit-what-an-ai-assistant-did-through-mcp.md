---
id: VB-023
title: "How to audit what an AI assistant did through MCP: where each record lives and how to read it"
description: "To audit an AI assistant, match three records: the assistant's chat, the MCP server's activity log and the history in the app it changed. This guide shows what each one proves, a 15-minute weekly review, and what to do when something looks wrong."
url: /mcp/guides/audit-what-an-ai-assistant-did-through-mcp/
ai_prompt: "How do I audit what an AI assistant did through MCP?"
primary_keyword: "audit what an ai assistant did through mcp"
updated: 2027-01-01
schema: TechArticle + FAQPage
cta: "Start free trial"
cover: "Audit your AI assistant"
status: draft
---

# How to audit what an AI assistant did through MCP: where each record lives and how to read it

To audit what an AI assistant did through MCP, compare three records: the conversation in the assistant, the activity log on the MCP server, and the change history in the app itself. The server's log is the best place to start, because it shows which person's assistant called which tool, when, and what came back.

*Last updated: January 1, 2027*

You may be here because something changed in your CRM and nobody remembers doing it. Or perhaps you'd like to be ready before that day comes. Either way, the same few records will help you.

## What an MCP audit needs to answer

**MCP**, the Model Context Protocol, is the standard that lets assistants such as ChatGPT and Claude use tools in other systems. Each use is a **tool call**: the assistant sends a tool's name with some inputs, and the **MCP server** runs it and returns a result. A useful audit answers six questions about a call:

1. Who was signed in?
2. Which assistant made the call?
3. Which tool was used, and in which app?
4. What did it send?
5. What came back, and did it work?
6. What did the person ask for that led to it?

No single record answers all six, and that's why you match them up.

## Three places to look when you audit an AI assistant

| Record | Answers best | Can't tell you |
|---|---|---|
| The chat in ChatGPT, Claude or another assistant | What the person asked, and how the assistant explained itself | Whether its account is accurate, since assistants can misremember |
| The MCP server's activity log | Who, which assistant, which tool, when, inputs and result | Why the assistant chose it |
| The app's own history, such as a CRM's change log | What really changed, with old and new values | Often who was behind it, because it shows the connected account |

If they disagree, trust the app's history about what changed and the server's log about who called what. The chat explains the intention.

## How to see AI assistant activity in VirtuosoBuild

VirtuosoBuild keeps a log of the app actions that connected assistants run. You need to be a platform admin to see it.

1. Open **Platform Admin** and find **MCP**, then select **MCP Activity**.
2. Filter to the time you care about, and narrow it by assistant, member, project or result.
3. Open a row to see the details:

   | Detail | What it tells you |
   |---|---|
   | When | The time of the call |
   | Client | Which assistant made it, such as Claude or Cursor |
   | Member | The person whose sign-in it used |
   | Project and account | Where it ran and which app connection it used |
   | Input and output | What was sent and what came back |
   | Result and error | Whether it worked, and the message if it didn't |

4. Start with failures. A run of failed calls often means an assistant was trying to do something it isn't allowed to, and that's worth understanding.

Inputs and outputs may be removed after a while to save space, and the rest of the row stays. If you have to keep them for longer, copy what you need soon after you find it.

### What the MCP activity log doesn't include

It lists app actions. Calls that only look around your project, such as listing flows, aren't recorded there. Neither are edits an assistant makes to a flow. To follow those, use the two records below.

- **Flow runs.** When an assistant starts a flow, the project's **Runs** page shows each step with its inputs, results and time.
- **Agent runs.** An agent built in VirtuosoBuild keeps its own **Run history** with every tool call and approval.

### See which assistants are connected right now

Open **MCP** in the sidebar, then the **Connections** tab. It lists each assistant that has signed in, the person, the project and when it was last used. Connections expire 30 days after sign-in. You can revoke one at any time, and its access ends immediately.

## Example: tracing one unexpected change

This is a made-up case that shows the method.

*A deal called "Alder renewal" moved to Closed Lost on Tuesday, and its owner says they didn't do it.*

1. **The CRM's history** shows the change at 2:14 p.m. by the account your company connected to VirtuosoBuild. So it came through an automation or an assistant.
2. **MCP Activity**, filtered to Tuesday afternoon, has an update to that deal at 2:14 p.m. The client is Claude, and the member is Robin.
3. **The input** shows the deal's ID and the new stage.
4. **Robin's chat** has the request: "Close out the old Alder deal." There were two Alder deals, and the assistant picked the wrong one.

Nobody did anything careless. The fix is to put the deal back and make the tool safer, perhaps by asking for a deal ID or adding an approval before a deal is closed.

## A 15-minute weekly review of AI assistant activity

Regular, short reviews teach you what normal looks like, and that makes odd things stand out. Try this each week:

- Open the activity log for the last seven days and read the failures.
- Look at each write to a customer, payment or personnel record.
- Look for calls at unusual hours or in sudden large numbers.
- Open the Connections tab and revoke anything unknown or unused.
- Pick two calls at random and trace them back to the request.
- Note one thing to tighten, and do it.

The random pick is there for a reason. If you can't trace an ordinary call in a few minutes, you'd struggle with an urgent one.

## Set things up so MCP audits are easier later

- **One person, one sign-in.** With a shared account, the "who" question can't be answered.
- **Name connections clearly.** "Salesforce, sales assistants" tells you more than "Salesforce 2".
- **Use a separate app account for assistants** where your app allows it. Then the app's own history shows at once that a change came from one.
- **Give tools clear names.** "Update deal stage" in a log needs no explanation.
- **Agree on how long you keep records**, with whoever looks after privacy. Logs can contain customer details, so more isn't always better.

If you build your own server, the MCP specification recommends that clients log tool usage for audit purposes ([MCP tools specification](https://modelcontextprotocol.io/specification/2026-07-28/server/tools), read January 1, 2027). Log on the server as well, because it's the one place every assistant passes through. Never write passwords or access tokens into those logs.

## What to do when an MCP audit finds a problem

1. **Stop it.** Revoke the assistant's connection, or switch off the tool group under **MCP > Tools**.
2. **Save the evidence** before anything expires: the log rows, the chat and the app's history.
3. **Fix the data** using the old values from the app's history.
4. **Find the cause.** Was it an unclear request, a tool with too much reach, or text in a document that misled the assistant?
5. **Close the gap** with a narrower tool, an approval step or a smaller account.
6. **Tell the people affected.** If personal data was exposed, ask your privacy lead right away, since legal deadlines can be short.

## Limits of auditing AI assistants through MCP

- A server log shows what was called. It can't show what the assistant was "thinking".
- An assistant may also use tools from other servers, or its own built-in ones. Each of those has its own records, if it keeps any.
- Someone can copy information out of a chat by hand, and no MCP log will see it.
- VirtuosoBuild's MCP Activity page is for platform admins. Other members can use the run history in their own projects.

## FAQ: auditing what an AI assistant did through MCP

### Can I just ask the assistant what it did?

You can, and it's a helpful hint. Don't treat it as proof, though. Assistants can leave steps out or describe them wrongly, so check the answer against the log.

### Can I see what people typed in ChatGPT or Claude?

An MCP server receives the tool call and not the conversation. Business plans of some assistants offer admin exports or compliance tools, so check your plan. Tell your team what you can see, because that's fair and often legally required.

### Does the log show when someone approved an action?

Approvals given inside a VirtuosoBuild flow or agent appear in that run's history. A confirmation clicked inside ChatGPT or Claude stays with that assistant.

### How long should we keep MCP logs?

It depends on your industry and where you work. Many teams start from the rule they already use for other system logs, then shorten it for records that hold personal data.

## Start your free trial and trace your first call

[Start your free trial](https://automations.virtuosobuild.com/sign-up), connect an assistant, ask it to do one small thing, and then find that call in the records. Once you've done it, audits feel much less mysterious. See the [MCP server](/product/mcp/) and our [security page](/enterprise/security/) for more.
