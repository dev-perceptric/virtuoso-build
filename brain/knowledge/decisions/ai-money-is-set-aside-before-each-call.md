---
icon: 💳
status: accepted
---

# AI money is set aside before each call, and app logins belong to a sign-in address

## Decision

A company without its own AI key uses one VirtuosoBuild key, up to a monthly limit. Before every model call the most it can cost is reserved in `vb_ai_usage`, under a row lock on the company's `vb_ai_limit` row, and corrected to the real cost afterwards. Our own app logins (`vb_app_login`) are stored per token address host, for the whole server, not per piece or company. The limits turn on with `AP_VB_AI_LIMITS`.

## Context

Chat, agents and AI steps in flows run at the same time and one question can make many model calls. A company can also upload its own piece and choose any token address in it.

## Why

Counting after the call lets ten calls that start together all pass a limit that has room for one. Reserving first keeps the limit hard. Keying a login by piece name was rejected, because a customer's own piece could then send our secret to its own server; with the host as the key, the secret only ever goes to the service it belongs to.

## Consequences

- The meter wraps the model itself (`vbLocalModel.forProject`). New code that calls AI has to get its model there, or it is not counted.
- A model without a known price is refused on the shared key.
- A call with an unknown outcome keeps its reservation, so a company can be counted slightly too much, never too little.
- `vb_app_login` has no `platformId` on purpose. Only the server operator can write it, and the secret is never returned.
- Replaced and stopped logins stay stored, because existing connections need the old secret to renew.
- Services with a customer-specific token address are not supported by our own logins.
- The concurrent limit test only runs on real Postgres (`AP_DB_TYPE=POSTGRES`); the in-memory test database has a single connection.

## Key files

- `packages/server/api/src/app/vb/ai`: shared key, prices, meter, limits and alerts
- `packages/server/api/src/app/vb/app-logins`: own app logins
- `packages/web/src/vb/ai-use`, `packages/web/src/vb/app-logins`: the two screens
