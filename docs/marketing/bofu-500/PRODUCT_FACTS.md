# VirtuosoBuild product facts, checked in the live app

Checked on December 20, 2026 at https://automations.virtuosobuild.com with a test account (a regular member, not an admin). The app reports Community Edition (`EDITION = ce`), version 0.96.0.

These facts come from the running product, so they win over the marketing copy in `deploy/ovh/site-src/pages.py` wherever the two disagree. Screenshots are in `deploy/ovh/site/assets/img/guides/` and are served at `/assets/img/guides/<name>.webp`.

## Navigation

- Sidebar: **MCP**, **Chat**, **Agents**, **Explore**, then **Projects** (a new user gets **Personal Project**).
- Inside a project: **Automations**, **Runs**, **Connections**, **Variables**.
- The Automations home has **Build a Flow** (Start from scratch, Import, Use Templates) and **Create a Table** (Start from scratch, Import), plus **Templates For You**.

## MCP server

- There's **one MCP server address for the whole platform**: `https://automations.virtuosobuild.com/mcp/platform`. It isn't one link per project. Tools are chosen per project on the Tools tab.
- MCP page tabs: **Connect**, **Tools**, **Connections**.
- Connect tab headline: "Give your AI access to 750+ apps, plus your flows and tables, with granular access control." Screenshot: `mcp-connect-tab.webp`.
- **14 clients** have step-by-step setup (`mcp-all-clients.webp`):
  - Chat apps: Claude ("Add a connector"), ChatGPT ("Add a plugin").
  - Terminal: Claude Code, Codex, Gemini CLI, OpenCode, Copilot CLI, goose.
  - Editors: Cursor, VS Code, Devin, Antigravity, Zed, Cline.
  - Plus "Any MCP client" (URL or config file).
- Setup is the same three steps for every client: (1) add the server URL, (2) **Sign in** ("Sign in and select Authorize when your browser opens"), (3) **Check it works** by asking "What VirtuosoBuild tools do you have?"
  - Claude: "Add a custom connector", **Add to Claude** button, then the server URL. Screenshot: `mcp-claude-setup.webp`.
  - ChatGPT: "Select +, then Add custom MCP server. Paste this URL and select Create as a plugin." **Open Plugins** button. Screenshot: `mcp-chatgpt-setup.webp`.
  - Any client: Server URL or Config file. Screenshot: `mcp-any-client-setup.webp`.
- Sign-in is OAuth through the browser. The assistant never sees a password or API key.
- Tools tab: "Everything a connected client can call in this project. Built-in tools are switched on and off here. Pieces are controlled in piece sets." It has a **Project** picker and two views, **Built-in (46)** and **Pieces (752)**. Screenshot: `mcp-tools-built-in.webp`.
  - **View**: Always on. "View flows, runs, tables, connections and pieces." 18 tools.
  - **Edit flows**: toggle. "Create, rename and duplicate flows, and edit drafts." 14 tools.
  - **Publish and run**: toggle. "Publish, test and run flows and actions, and change tables." 10 tools.
  - **Delete**: toggle. "Permanently delete flows, tables, fields and records." 4 tools.
- **Pieces view: choosing which apps a client can reach is locked to the Enterprise plan.** The screen says "Choosing which pieces connected clients can reach is locked", with "How to switch to the Enterprise edition" and **Talk to sales**. Each piece shows its action count and how many are destructive, for example Google Sheets with 34 actions (5 destructive), Slack 52 (3), Notion 22 (4), Gmail 27 (2) and HubSpot 53 (2). Screenshot: `mcp-tools-pieces.webp`.
- Connections tab, when empty: "Nothing has connected yet. When a client signs in with the link, it appears here with what it can reach."

## Chat

- Home: "What can I help with? Chat looks things up and gets work done in the apps your team has connected." It has **New chat** and an **Outside tools (MCP)** control. Suggested prompts include "Which apps are connected to this project?" Screenshot: `chat-home.webp`.
- **On the live app today, Chat answers "No AI model is set up yet. A platform admin can add one under Platform Admin, then AI."** Until an admin adds an AI provider, Chat doesn't answer anything. Articles can describe Chat. They should say a platform admin connects an AI provider first.

## Agents

- **Agents > New agent** opens a form with these fields: **Name**, **Description**, **Instructions** ("Tell the agent how to work, what to check and when to stop"), **Model** (default "Fast"), **Tools** ("Pick an app. Pick the actions this agent may use. Connections must be set."), **Output fields** ("The agent fills these in when it finishes. Leave empty for a text answer."), **Max steps**, then **Save agent**. Screenshot: `agent-new.webp`.
- The agent form has **no approval setting**. Human approval comes from approval steps inside a flow, such as Slack "Request Approval in a Channel", Gmail "Request Approval in Email" and Microsoft Teams "Request Approval in Channel".

## Connections

- Project **Connections** page: a **New Connection** button opens a searchable list of every app. Columns are Name, Status, Connected At, Flows and Owner. Screenshot: `connections-new-connection.webp`.

## Flows

- **Start from scratch** opens the flow builder with an "Untitled" draft that's "Not published". Screenshot: `flow-builder-new.webp`.

## Where the website copy is out of date

| Website (`pages.py`) says | Live app shows |
|---|---|
| 600+ apps | 750+ apps (752 pieces) |
| One MCP link per project, copied from project settings | One platform URL (`/mcp/platform`) on the MCP page. Tools are set per project. |
| Works with Claude, ChatGPT and Cursor | 14 clients with guided setup, plus any MCP client |
| You turn each tool or flow on or off | Built-in tool groups can be toggled. Choosing which apps (pieces) clients can reach is Enterprise-only. |
| Steps that change live data can ask for approval | Only through approval steps in a flow. There's no approval switch on MCP or agents. |
| Chat works on the free plan | Chat needs a platform admin to add an AI model first, and none is set up on the live app yet. |

## Not checked yet

- Platform Admin screens (AI providers, roles, audit log). The test account isn't an admin.
- Whether the server can be switched off as a whole.
- Run history detail views and the approval card. These need a working AI model and connected apps.
