---
icon: 🔒
status: accepted
---

# Confluence pages with limited access are never copied

## Decision

Knowledge copies a Confluence page only when the page and everything above it are open to everyone in the space. If we cannot tell, the page is left out.

## Context

Everyone in a team can search a source, but Confluence lets people restrict single pages. The person who connects can often open restricted pages, so their sign-in would hand those to us too.

## Why

The person who connects picks a space and cannot see which pages in it are restricted. Copying Confluence's rights per person was the alternative. It needs every user matched to a Confluence account and a check on every search, and it still leaks when a match is wrong. Confluence reports only a page's own restriction, so we walk up to the top page ourselves.

## Consequences

Some pages that a customer expects are missing, and the dialog says why. A restriction that was added without an edit takes effect at the daily check, up to a day later. The first read makes one more request per page.

## Key files

- `packages/server/api/src/app/vb/library/readers/confluence-reader.ts`
