---
icon: 👥
status: accepted
---

# In a shared chat, each question runs as the person who asks

## Decision

Teammates and agents work in one chat. Every question runs with the logins, limits and approvals of the person who asked it, and of nobody else. What others wrote is passed to the AI as information, not as instructions.

Messages are stored one per row. An answer is written by the app process and saved every 0.4 seconds. Browsers get a short signal over the socket and then fetch the news over HTTP, where access is checked again.

## Context

A chat was one JSON value on its conversation. Two people writing at once could overwrite each other. Dust shows the full history to people who are added, and so do we.

## Why

- With one shared set of logins, anyone added to a chat could read a coworker's mailbox by asking.
- The signal carries no text. So a person who was removed cannot receive anything, even if their connection is still open.
- An answer that lives in the database survives a closed tab, and everyone sees the same one.
- Text from a coworker could try to steer the AI. Marking it as information helps but is not a guarantee, so people can be added only while safe actions are on: every action needs a yes from the person whose login it uses.

## Consequences

- Everyone in a chat reads the answers, including what came from the asker's private logins. The screen says so.
- Others see that an action waits for someone, not its details.
- Only the person who started a chat adds and removes people or deletes it. Others can leave.
- Removing a person deletes their membership, stops the answer being written for them, and leaves out later reports about actions they approve.
- One person has one answer at a time per chat. A question and its answer are saved together under a lock on the conversation, so they stay next to each other.
- Every finished message is also added to the old JSON value, so an older version of the app opens every chat. We can drop it once shared chats have proven themselves.
- An answer without a sign of life for 30 seconds is marked as cut off. We do not start it again, because that could repeat an action.
- Chat files are read in a separate thread with limits on time and memory, because they are read inside the app and not in the indexer.
- In a public Slack channel, files and messages from the app are left out.

## Key files

- `packages/server/api/src/app/vb/chat/chat-access.ts`: who may open, add, remove
- `packages/server/api/src/app/vb/chat/chat-messages.ts`: rows, locks, the old copy
- `packages/server/api/src/app/vb/chat/chat-live.ts`: drafts, Stop, signals
- `packages/server/api/src/app/vb/chat/chat-history.ts`: what the AI gets from others
- `packages/server/api/src/app/vb/chat/chat-files.ts`: files of one chat
- `packages/server/api/src/app/vb/ai/ai-meter.ts`: cost of answers that are written live or stopped
- `packages/web/src/vb/chat/`: screens
- `packages/server/api/test/vb/shared-chats.test.ts`: the promises above
