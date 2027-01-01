---
id: VB-021
title: "How to self-host an MCP server for your company: three routes, a security checklist and the real workload"
description: "You can self-host an MCP server by writing a small one with an official SDK, using an automation tool such as n8n or Activepieces, or running ready-made servers in containers. Here is how to choose, deploy it safely and plan the upkeep."
url: /mcp/guides/self-host-an-mcp-server-for-your-company/
ai_prompt: "How do I self-host an MCP server for my company?"
primary_keyword: "self-host an mcp server for your company"
updated: 2027-01-01
schema: TechArticle + FAQPage
cta: "Start free trial"
cover: "Self-host an MCP server"
status: draft
---

# How to self-host an MCP server for your company: three routes, a security checklist and the real workload

To self-host an MCP server for your company, pick one of three routes: write a small server with an official SDK, use a self-hosted automation tool that includes one, or run ready-made servers in containers. Then put it behind HTTPS, connect it to your company sign-in, and limit and log every tool.

*Last updated: January 1, 2027*

Getting a server to answer takes an afternoon. Making it safe for a whole company takes longer, and that second part is what most of this guide is about.

## Should your company self-host an MCP server at all?

**MCP**, the Model Context Protocol, is an open standard that lets AI assistants such as Claude and ChatGPT use outside tools. An **MCP server** is the program that offers those tools. **Self-hosting** means you run that program on machines you control.

| Self-hosting fits well when | A hosted server fits well when |
|---|---|
| Your tools live on a private network | Your apps are in the cloud, such as HubSpot or Gmail |
| Rules say the data must stay on your systems | You're happy with a vendor that meets your security needs |
| You have someone to patch it and answer alerts | Nobody has time to run another service |
| You need custom tools for your own software | Ready-made app connections cover your needs |

One point often surprises people. Self-hosting the server keeps your app passwords and logs at home, and the *results* of each tool call still go to the assistant. If you use Claude or ChatGPT, that text reaches their provider. Keeping everything inside also means running the AI model yourself.

## Local or remote: which kind of MCP server do you need?

MCP has two ways to connect, called transports ([MCP architecture](https://modelcontextprotocol.io/docs/learn/architecture), read January 1, 2027):

- **stdio** runs the server as a program on each person's own computer. It's simple, and it suits developers. There's no central control, because everyone has their own copy and their own passwords.
- **Streamable HTTP** runs one server that people reach over the network. It's the right choice for a company, since you can manage sign-in, tools and logs in one place.

The rest of this guide covers the second.

## Three routes to a self-hosted company MCP server

| Route | Good for | Skills needed | Keep in mind |
|---|---|---|---|
| Write your own with an SDK | Internal systems with no ready-made tools | A developer | You own sign-in, updates and logs |
| A self-hosted automation tool | Many common apps, and teams that prefer a visual builder | Someone comfortable with Docker | Check which features your edition includes |
| Ready-made servers in containers | A few well-known tools, mostly for developers | Docker, and a careful eye | Quality varies, so review each one |

### Route 1: write a small MCP server with an official SDK

The MCP project lists official SDKs, with TypeScript, Python, C#, Go, Rust, Ruby and Swift in its top support tier ([MCP SDKs](https://modelcontextprotocol.io/docs/sdk), read January 1, 2027). Start with two or three read-only tools that answer questions people ask every day, such as "Is this item in stock?"

Design each tool around a job. `get_order_status(order_number)` is safer than `run_sql(query)`, because there's a limit to what anyone can do with it.

### Route 2: use a self-hosted automation tool with MCP built in

- **n8n** has an **MCP Server Trigger** node that turns a workflow into an MCP server. It supports bearer token, header and n8n sign-in, and it works over SSE and streamable HTTP. If you run several webhook copies, n8n says to send all `/mcp*` traffic to a single one, or connections will often break ([n8n docs](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-langchain.mcptrigger/), read January 1, 2027).
- **Activepieces** includes its MCP server in self-hosted deployments, and recommends Docker Compose with PostgreSQL and Redis for installing it ([Activepieces docs](https://www.activepieces.com/docs/install/overview), read January 1, 2027).

Both let you build tools from existing app connections without writing a server.

### Route 3: run ready-made MCP servers in containers

Docker's MCP Catalog lists more than 300 servers packaged as containers, and its MCP Gateway routes requests and handles sign-in between assistants and servers ([Docker docs](https://docs.docker.com/ai/mcp-catalog-and-toolkit/), read January 1, 2027). Containers are a good habit here, because each server gets its own walls.

Before you run someone else's server, look at who maintains it, when it was last updated and which permissions it asks for. Pin the version, so that an update can't change its behavior overnight.

## How to deploy a self-hosted MCP server, step by step

1. **Choose the first two or three tools.** Read-only ones let you practice running the service with little at stake.
2. **Decide who needs to reach it.** Claude connects to custom connectors from Anthropic's cloud, so the server has to be reachable from the internet over HTTPS, unless you use Anthropic's tunnel on an Enterprise plan ([Anthropic help center](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), read January 1, 2027). Assistants that run on a laptop, such as Claude Code, can reach a server on your VPN.
3. **Put it behind a reverse proxy** with a real certificate. If connections drop or stall, look at the proxy first. n8n, for instance, advises turning off buffering and compression for its MCP path.
4. **Connect company sign-in.** Use OAuth with your identity provider, so each person signs in as themselves and loses access when they leave.
5. **Store secrets properly.** Keep app passwords in a secrets manager, and give each one the smallest rights that work.
6. **Turn on logging.** Record the time, person, assistant, tool, inputs and result. Leave out tokens and passwords.
7. **Test with one person** for a week, then add a team.
8. **Write a one-page runbook**: how to update it, restore it and switch it off quickly.

## Security checklist for a self-hosted MCP server

The first two come straight from the MCP specification, and the rest are sound practice.

- The server accepts only access tokens issued for it ([MCP authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)).
- It never passes a user's token on to another service. The specification forbids this ([MCP security guide](https://modelcontextprotocol.io/docs/tutorials/security/security_best_practices)).
- No tool runs free-form SQL, shell commands or web addresses supplied by the assistant.
- Every input is checked on the server, including IDs and file paths.
- Permissions are checked on each call, for the signed-in person.
- Writes that matter need a person's approval.
- There's a limit on how often each person can call tools.
- The server can reach only the systems its tools need.
- Someone receives security updates and has time to apply them.

Keep prompt injection in mind too. A tool that reads emails or web pages may return text written to trick the assistant. Narrow tools and approvals limit what such text can cause.

## The ongoing work of running your own MCP server

Use these as planning estimates for one modest server. Yours may differ.

| Task | How often | Rough time |
|---|---|---|
| Updates to the server, SDK and base image | Monthly, plus urgent fixes | 1 to 3 hours |
| Reviewing logs and access | Weekly | 15 to 30 minutes |
| Fixing tools when an app's API changes | Now and then | A few hours each |
| Helping people connect | First month mostly | A few hours |
| Testing that a backup restores | Every quarter | 1 to 2 hours |

The MCP standard is still moving as well, with a revision dated July 28, 2026. Plan to read the release notes when a new one appears.

## Where VirtuosoBuild fits if you don't want to run a server

VirtuosoBuild is a managed automation platform with a built-in [MCP server](/product/mcp/), so it isn't something you self-host. You get one address, 750+ apps, sign-in with OAuth, and tool settings for each project. If you need separation from other customers, Enterprise includes a managed private instance.

If your data can't leave your own network, a self-hosted route from this guide is the right answer. Many companies end up with both, using a hosted server for cloud apps and a small one of their own for internal systems.

## FAQ: self-hosting an MCP server for your company

### How much does it cost to self-host an MCP server?

The software can be free, and a small server costs little to rent. People's time is the larger part. Use the table above to estimate it, and compare that with a hosted plan.

### Can I run an MCP server on an internal network only?

Yes, for assistants that run inside your network, such as desktop tools and coding agents. Cloud assistants need a way in, through the internet or a tunnel their maker supports.

### Do I need Kubernetes for an MCP server?

Usually not. One container behind a reverse proxy is enough for many companies. Kubernetes makes sense if you already run it, or if an outage of a few minutes would hurt.

### How do I stop employees from adding other MCP servers?

Use the admin settings in your assistants. Claude Code, for example, supports managed lists of allowed and denied servers ([Claude Code docs](https://code.claude.com/docs/en/managed-mcp), read January 1, 2027). Offering a good approved server helps too, since people look elsewhere when they're missing something.

## Try a hosted MCP server before you build one

An afternoon with a hosted server will teach you which tools your team really uses, and that makes your own build smaller. [Start your free trial](https://automations.virtuosobuild.com/sign-up), connect one assistant and keep notes. If you need a private setup, [have a look at Enterprise](/enterprise/). Whichever way you go, start small and enjoy it!
