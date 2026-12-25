---
icon: 💬
status: accepted
---

# Slack is searched live, and answers depend on the place

## Decision

Chat searches Slack at the moment of the question, with the sign-in of the person who asks. We store the answer and links to the messages it used, never the messages.

@VirtuosoBuild answers in Slack as the person who asked. In a channel it uses only what the whole team may see: team logins, Knowledge, public channels. In a direct message it also uses the person's private logins and private channels.

People are matched by their own Slack sign-in. We never match by email.

## Context

Slack's API terms forbid keeping copies of messages and allow only temporary use. Everyone in a channel reads the answer there, but it is made with one person's rights.

## Why

- Slack itself decides what a person can see, so we cannot get permissions wrong or out of date.
- With one set of rules for all places, one question in a channel could show a private mailbox to everyone.
- Emails in Slack can be changed by a workspace admin. A match by email would let them act as someone else.

## Consequences

- Without a Slack sign-in there is no search and no answer. Strangers get a private link.
- Agents cannot search Slack: their run history stores what tools return.
- Each person has their own conversation in a thread. What others wrote is read again each time and passed to the AI as information, not as instructions.
- A conversation that began in a channel can be continued in the app. What is said in the app is left out of later answers in the channel.
- Only the person who asked can press Approve. Their access is checked again at every message and every press.
- An agent that needs a private login is hidden in channels.
- Slack sends events and buttons of one app to one address each. We check the signature, take ours, and pass the rest to the existing Slack triggers unchanged.
- Work is queued so Slack gets its reply within three seconds. A job is tried once, because a second try could repeat an action. If it fails, the thread says so.
- Slack comes back to our own page (`/slack/return`), not to the shared sign-in popup. The server gives out a one-time code bound to the person, so nobody can connect their Slack to someone else's account.

## Key files

- `packages/server/api/src/app/vb/slack/slack-events.ts`: signatures, repeats, what is ours
- `packages/server/api/src/app/vb/slack/slack-relay.ts`: answers, cards, buttons
- `packages/server/api/src/app/vb/slack/slack-logins.ts`: sign-ins and tokens
- `packages/server/api/src/app/vb/slack/slack-search.ts`: the search tool
- `packages/server/api/src/app/vb/chat/chat-place.ts`: app, channel or direct message
- `packages/web/src/vb/slack/`: screens
- `packages/server/api/test/vb/slack.test.ts`: the promises above, against a pretend Slack
