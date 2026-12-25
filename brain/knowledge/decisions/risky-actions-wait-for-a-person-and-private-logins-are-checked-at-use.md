---
icon: ✋
status: accepted
---

# Risky actions wait for a person, and private logins are checked where they are used

## Decision

An action that sends, changes or deletes something from Chat or an agent is stored as a `vb_approval` row and runs only after the person who asked approves it. A connection can belong to one person (`app_connection.privateToUserId`), and every route that hands out a login checks who is asking. Approvals start off and turn on with `AP_VB_SAFE_ACTIONS` (`true`, or a comma-separated list of platform ids).

## Context

Chat, agents, flows and MCP all reach connections through different code. A check in one of them would leave the others open.

## Why

The approval stores the exact action, so what runs is what the person read; asking the model to do it again after a yes could give a different action. The login check sits in the connection service, which every route uses. Checking in each screen or tool was rejected because one missed route leaks a coworker's login.

## Consequences

- Private logins do not work in flows, because a flow runs for the team and not for one person.
- The check on private logins stays on when the switch is off, so turning the switch off never opens a login to the team.
- Approvals expire after 24 hours and run once. A run cut off by a restart ends as failed and is not tried again.
- A tool with no rule on a flow-started agent keeps running without asking, so automations that already work do not stop.
- Every new route that reads a connection value has to pass the acting user, or a private login reads as missing.

## Key files

- `packages/server/api/src/app/vb/access`: who is asking, and which logins they may use
- `packages/server/api/src/app/vb/approvals`: rules, storage, decisions and expiry
- `packages/web/src/vb/approvals`: the card and the inbox
