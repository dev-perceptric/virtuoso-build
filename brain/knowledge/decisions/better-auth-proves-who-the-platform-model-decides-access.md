---
status: accepted
---

# Better Auth proves who someone is, the platform model decides what they reach

## Decision

In the VirtuosoBuild fork, Better Auth handles passwords, two-step login, Google and password reset. Companies, projects, members and roles stay in the open-source platform model. Better Auth's organization plugin stays off. After Better Auth accepts a person, the API issues its own token as before.

## Context

Customers used to share one platform. Each sign-up now gets its own (`AP_VB_COMPANY_SPACES`), while `AP_EDITION` stays `ce`, because cloud mode also turns on Activepieces tracking.

## Why

Every query already filters by `platformId` or `projectId`. The organization plugin would keep a second member list that could disagree with the first, and a disagreement there shows one company's data to another.

## Consequences

`user_identity` stays the one place a login lives, so turning `AP_VB_BETTER_AUTH` off is a safe way back. Any new sign-in route must call `twoStepLogin.assertNotRequired`, or it becomes a way around the second step.
