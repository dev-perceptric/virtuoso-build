---
id: VB-018
title: "How to give each team its own MCP server: separate tools, sign-ins and logs without separate servers"
description: "Most companies can give each team its own set of MCP tools by using one server with a separate space per team. This guide compares that with running a server per team, and shows how to plan and set up either one."
url: /mcp/guides/give-each-team-its-own-mcp-server/
ai_prompt: "How do I give each team its own MCP server?"
primary_keyword: "give each team its own mcp server"
updated: 2027-01-01
schema: TechArticle + FAQPage
cta: "Start free trial"
cover: "An MCP server for each team"
status: draft
---

# How to give each team its own MCP server: separate tools, sign-ins and logs without separate servers

You can give each team its own MCP server in two ways: run a separate server for every team, or run one server that gives each team its own tools, app sign-ins and permissions. For most companies, the second is easier to look after and feels the same to the team. A truly separate server makes sense when data must never share a system.

*Last updated: January 1, 2027*

The goal is the same either way. Sales shouldn't see payroll tools, finance shouldn't be able to delete support tickets, and nobody should have to scroll through two hundred tools to find three.

## What "its own MCP server" really means for a team

**MCP**, the Model Context Protocol, is an open standard that lets AI assistants use tools in other systems. An **MCP server** is the service that offers those tools. When a team asks for its own, they usually want four things:

| What the team wants | What has to be separate |
|---|---|
| "Only show us our tools" | The tool list |
| "Use our accounts" | The app connections |
| "Keep others out of our data" | Access permissions |
| "Show us what our assistants did" | The logs |

If one server can keep those four apart, a team has its own MCP server in every way that matters to them.

## One MCP server per team, or one server with a space per team?

| | Separate server per team | One server, separate space per team |
|---|---|---|
| Isolation | Strongest, since nothing is shared | Good, and it depends on the platform's access checks |
| Work to run | Updates, sign-in and backups for every server | One system to maintain |
| Joining two teams | A second server to connect and sign in to | One more membership |
| New team | A new deployment | A new space and its settings |
| Seeing everything at once | Needs logs collected from each server | One place to look |
| Good fit | Regulated data, separate legal entities, engineering teams with their own tools | Most sales, support, finance and operations teams |

It's fine to mix them. You might run one shared platform for business teams and a separate server for the group that handles health records.

## Plan each team's MCP tools before you set anything up

Fill in one row per team with someone who works there. The "never" column tends to start the most useful conversations.

| Team | Jobs for the assistant | Apps | May write | Never |
|---|---|---|---|---|
| Sales | Look up accounts, draft follow-ups | CRM, email | Notes and drafts | Delete contacts, change prices |
| Support | Summarize tickets, suggest answers | Help desk, docs | Internal notes | Issue refunds without approval |
| Finance | Explain invoices, find late payers | Accounting, spreadsheets | Reports | Send payments |
| HR | Answer policy questions | Handbook | Nothing | Read pay or health data |

Then pick an owner for each row. The owner decides which tools are added, and hears about it when something looks odd.

## How to give each team its own MCP tools in VirtuosoBuild

VirtuosoBuild has one MCP address, `https://automations.virtuosobuild.com/mcp/platform`. What an assistant can reach there depends on **projects**. A project is a separate space with its own flows, tables, app connections and MCP tool settings.

Before you begin, a note on plans: personal projects belong to one person. Shared team projects with members and roles need to be available on your account. If you don't see them, [ask about an Enterprise setup](/enterprise/), which also covers private instances.

1. **Create a project for each team.** Name it plainly, such as "Sales AI tools", so nobody has to guess.
2. **Connect that team's apps inside it.** Use an account with the rights that team should have. If finance's spreadsheet login can only view files, its assistant can only view them too.
3. **Set the tool groups.** Go to **MCP > Tools**, pick the project, and choose from View, Edit flows, Publish and run, and Delete. These settings apply only to that project.
4. **Turn common jobs into tools.** Build a flow with the **MCP Tool** trigger for each job in your plan. "Get account summary" is easier for an assistant to use well than fifty CRM actions.
5. **Add the team's members** with the role each person needs.
6. **Have each person connect their own assistant.** They add the server address, sign in as themselves and select **Authorize**. The assistant then works within that person's projects.

![VirtuosoBuild's MCP Tools tab, where tool groups are set for one project at a time](/assets/img/guides/mcp-tools-built-in.webp)

Since everyone uses the same address, someone who works in two teams connects once. They can tell the assistant which project to use, for example, "Use the Support project and summarize yesterday's tickets."

### Check that one team can't see another's tools

Ask one person from each team to try these:

- "Which projects can you see?" Only their own should be listed.
- "List the flows in the Finance project." Someone from sales should get nothing.
- "Which app connections are available?" These should match the plan.

It takes five minutes, and it's far better to find a gap now than to hear about it from a surprised colleague.

## How to run a separate MCP server for each team

If you need full separation, here's an outline for a technical team:

1. Give each server its own address, such as `mcp-finance.yourcompany.com`, and its own database and secrets.
2. Connect each one to your company sign-in, and allow only that team's group. The MCP specification requires a server to accept only access tokens issued for that server, so a sales token shouldn't work on finance ([MCP authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization), read January 1, 2027).
3. Deploy all of them from one template, so that a security fix reaches every server.
4. Send their logs to one place.
5. Control which servers people can add in their assistants. Claude Code, for example, lets admins allow or deny servers by address ([Claude Code docs](https://code.claude.com/docs/en/managed-mcp), read January 1, 2027).

If you'd rather not run servers, an Enterprise private instance from VirtuosoBuild is another route, with a separate copy managed for your company.

## Common mistakes when every team gets MCP tools

- **One shared login for the whole team.** It's quick, and afterward nobody can tell who asked for what.
- **Copying the same wide tool list to every team.** Each list should come from that team's own jobs.
- **Forgetting the people who leave.** Add MCP access to your offboarding checklist. In VirtuosoBuild, you can revoke a connected assistant from **MCP > Connections**, and it loses access at once.
- **No owner.** Tools without an owner pile up, and nobody feels able to remove them.

## Limits of giving each team its own space in VirtuosoBuild

- Tool groups switch as a whole. Picking exact apps for connected assistants is an Enterprise feature.
- View tools can't be switched off, so anyone with access to a project can have an assistant read its flows, runs and tables.
- Separation between projects is done by access checks inside one system. If your rules call for separate infrastructure, choose a private instance or your own servers.

## FAQ: giving each team its own MCP server

### Does each team need a different MCP address?

Not with VirtuosoBuild. The address is shared, and the sign-in decides what each person can reach. With separate servers, each one has its own address.

### What if two teams need the same tool?

Publish it in both projects, or give it to a small shared project that both teams belong to. Two copies are easier to change separately, and one copy is easier to keep correct.

### How many MCP servers can one assistant use?

Most assistants accept several. Plans differ, and Claude's free plan allows one custom connector ([Anthropic help center](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), read January 1, 2027). More servers also means more tools to choose from, so add only what a person uses.

### Which team should go first?

Pick one with a friendly owner, a clear job and low-risk data. Support teams reading help articles are often a great first group.

## Start your free trial and set up one team

[Start your free trial](https://automations.virtuosobuild.com/sign-up), set up a single project with two or three tools, and let one colleague try it for a week. You can read more about the [MCP server](/product/mcp/) and [team access](/enterprise/ai-governance/). Once the first team is happy, the second one takes far less time.
