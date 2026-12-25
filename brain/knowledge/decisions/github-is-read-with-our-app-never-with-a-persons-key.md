---
icon: 🐙
status: accepted
---

# GitHub is read with our app, never with a person's key

## Decision

A person signs in to GitHub only to pick repositories. Their key is thrown away when the source is saved. From then on our GitHub App reads, one repository at a time and with reading rights only.

## Context

GitHub sends the number of an installation back through the browser, where anyone can change it. Trusting it would let one customer read the repositories of another.

## Why

Asking GitHub which repositories this person can open proves the right to pick them. Reading with the person's key was the alternative, but that key reaches everything they can open and dies when they leave.

## Consequences

Changing repositories needs a new sign-in. The source keeps working after the person leaves the company. The server operator makes the app once, and an old app must stay on GitHub as long as customers are connected through it.

## Key files

- `packages/server/api/src/app/vb/library/github`
- `packages/server/api/src/app/vb/library/connections`
