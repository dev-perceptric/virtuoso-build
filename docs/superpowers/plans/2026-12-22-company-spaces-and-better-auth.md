# Company spaces, teams and Better Auth

**Goal:** give every customer a private company, let coworkers share it, then replace sign-in with Better Auth.

**Split of duties:** Better Auth proves who someone is. The open-source platform model (platform, project, user, project member) decides what they can reach. Better Auth's organization plugin stays off, because it would keep a second member list.

## Global rules

- `AP_EDITION` stays `ce`. Cloud mode also turns on Activepieces tracking.
- One setting, `AP_VB_COMPANY_SPACES`, turns on steps 1 and 3. It is off by default, so nothing changes until it is set.
- New code goes in `vb/`. Edits to upstream files stay thin and carry `VB-SEAM`.
- No paid Activepieces code is read or used (`scripts/vb/check-no-ee.sh`).

## Step 1: private companies

- A sign-up with no invitation creates its own company, with the person as admin.
- `GET /v1/users` lists coworkers only.
- The server operator is the oldest company. Only its admins can reach routes that show or change the shared server: system health, diagnostics, worker machines and queues, and custom app uploads. Apps run inside the shared worker, so an upload from one customer could reach every customer.
- The sign-up call to the Activepieces mailing list is gone.
- Removing someone from a company keeps their login.

Tests: `packages/server/api/test/vb/company-spaces.test.ts`

## Step 2: move existing users

- Each member of the shared company who owns a personal project gets a company, and the project moves with everything in it.
- The operator company and its admins stay as they are.
- Members who share a team project are reported and left alone for a person to decide.
- A dry run prints the plan. The real run does each user in its own transaction, and a second run does nothing.

Tests: `packages/server/api/test/vb/move-users.test.ts`

## Step 3: teams

- Project roles and team projects are on in every company.
- Members screen, role changes, removals, invites and the company switcher work.
- An invitation is accepted by the person it was sent to. Someone who already has a login must sign in with the invited email first. Someone new joins by signing up with the invitation link.

Tests: `packages/server/api/test/vb/teams.test.ts`

## Step 4: Better Auth

- Email and password, Google, password reset and two-step login. One setting, `AP_VB_BETTER_AUTH`, off by default.
- Existing passwords keep working. `user_identity` stays the one place a login lives, so turning the setting off is a safe way back.
- Better Auth's own sign-up stays closed. New people still come through our sign-up, so invitations and closed sign-up keep working.
- A person with a password account connects Google from Account Settings. A matching email alone never links the two, so nobody can take over an account that way.
- The old sign-in route refuses accounts with two-step login, so it cannot be used to skip the code.
- Google sign-in does not ask for our second step. Google's own checks apply.
- Not included: checking a new person's email at sign-up, and SSO. Both need more work after email sending is live.
- After Better Auth proves the identity, the API issues the same token as today, so the rest of the app does not change.

Tests: `packages/server/api/test/vb/better-auth.test.ts`

## Going live

Order on production: back up, deploy with the setting off, dry-run the move, run the move, turn the setting on.
