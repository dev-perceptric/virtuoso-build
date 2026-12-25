---
icon: 💳
status: accepted
---

# Stripe messages only tell us to look again

## Decision

A message from Stripe never changes a plan by itself. It names a customer, and we then read all of that customer's subscriptions from Stripe and work out the plan from those. The same happens when an admin comes back from a payment page, and once a day for every paying company.

## Context

Stripe sends the same message more than once, sends messages in the wrong order, and gives up on a message after a few days. A plan sets how many people, how much AI and how many Knowledge pages a company gets, so a wrong plan costs us or the customer money.

## Why

Reading the current state gives the same answer however often and in whatever order messages arrive, so we keep no list of handled messages. Acting on the content of each message was the alternative. It needs that list, rules for old messages, and a repair job for lost ones, and each of those can be wrong on its own.

A bigger plan counts only once it is paid. A smaller plan or a cancellation starts when the paid month is over, so nobody can use up a big plan's AI and then step down.

When a payment fails, everything keeps working for 14 days and then turns read-only. People can still look, sign in, pay and remove things. Nothing is deleted.

## Consequences

Each message costs one extra request to Stripe. When Stripe cannot be reached we answer with an error, so Stripe sends the message again later. The server operator's own company never has a plan.

## Key files

- `packages/server/api/src/app/vb/billing/plans/company-plan.service.ts`
- `packages/server/api/src/app/vb/billing/plans/stripe-events.ts`
- `packages/server/api/src/app/vb/billing/plans/read-only-hook.ts`
