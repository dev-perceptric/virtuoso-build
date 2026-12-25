---
icon: 📚
status: accepted
---

# Notion pages are picked again on our side

## Decision

After Notion's own page picker, the person ticks the pages for this source once more in our dialog. The source stores those pages and reads only them and what is below them. Every page's place is checked each time it is read.

A deleted page leaves Knowledge only when Notion clearly says so: a "not found" answer, the trash, a move out of the picked pages, or a sign-in that was taken away. Any other answer keeps the copy.

## Context

Notion gives one person in one workspace one connection to our app. If that person adds Notion to two teams, both sign-ins see the same list of pages. Its search is also incomplete and runs behind.

## Why

- Without our own list, pages picked for the sales team would also show up for everyone else that the same person connected.
- Walking down from the picked pages finds everything. Search only fills gaps.
- Treating an error as "deleted" would empty a customer's Knowledge during a Notion outage.

## Consequences

- People tick pages twice. Everything is ticked already, so it is one click for most.
- Only the person who connected can change the pages, because the list shows everything they shared. Others connect with their own sign-in.
- Sources of the same person share one set of tokens. A renewal takes a database lock and updates all of them.
- Webhooks are only a hint: we check the signature, look up which sources know the page, and read it from Notion again. A daily check catches what they miss.
- Changes have their own queue, so a long first read does not hold up an edit. When both read the same page, the later read wins.
- Removing a source does not revoke the token at Notion, since automations may use the same one.

## Key files

- `packages/server/api/src/app/vb/library/readers/notion-reader.ts`: walks the pages
- `packages/server/api/src/app/vb/library/notion/`: requests, sign-ins, text, signed events
- `packages/server/api/src/app/vb/library/library-indexer.ts`: saves, removes, applies one change
- `packages/web/src/vb/library/notion-pages.tsx`, `packages/web/src/vb/app-logins/notion-updates.tsx`: screens
- `packages/server/api/test/vb/notion.test.ts`: the promises above, against a pretend Notion
