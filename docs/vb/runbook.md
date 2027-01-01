# VirtuosoBuild Automations runbook

How to run, change and fix the automations service in production. The service is this fork of Activepieces (MIT). It runs on the shared OVH server (149.56.19.140) the same way RiseLocale does: Docker Compose in `/docker/vb-automations`, Compose project `vb-automations`, behind the server's shared Traefik.

## What runs where

| Service | Size | Notes |
|---|---|---|
| `app` | 1 CPU / 2 GB cap | API and web app. `AP_CONTAINER_TYPE=APP`. Traefik serves it at `automations.virtuosobuild.com` with a Let's Encrypt certificate. |
| `worker` × 2 | 1 CPU / 2 GB cap each | Runs flows. `AP_CONTAINER_TYPE=WORKER`, `AP_WORKER_CONCURRENCY=2`. |
| `redis` | 1 GB | BullMQ queues and caches. `noeviction` and append-only, so jobs survive a restart and are never dropped. |
| `indexer` | 1 CPU / 1 GB cap | Reads websites and files for Knowledge. `AP_CONTAINER_TYPE=INDEXER`. Sleeps while `AP_VB_LIBRARY` is off. |
| `postgres` | Postgres 16 with pgvector | Our own image, built from `deploy/ovh/postgres`. Data lives in the `postgres-data` volume. |
| `backup` | small | `pg_dump` once a day into `/docker/vb-automations/backups`, keeps 7 days. Copies each one to object storage when `BACKUP_S3_BUCKET` is set. |

Nothing publishes a host port, since the server is shared with other projects. Traefik reaches the app on the project network `vb-automations_vb-network`.

App and workers use one image, built by GitHub Actions and pushed to `ghcr.io/dev-perceptric/virtuoso-build-automations`. The worker makes its own `AP_WORKER_TOKEN` from `AP_JWT_SECRET` at start, so both get the same secret.

The worker talks to the app through `AP_FRONTEND_URL` (the public URL). That is why `AP_NETWORK_MODE=STRICT` can stay on: the worker never calls a private address. Do not point the worker at `http://app` and do not run `WORKER_AND_APP` mode with STRICT on, since the guard blocks those private addresses.

## Files

| File | What it does |
|---|---|
| `deploy/ovh/docker-compose.yaml` | The stack: app, workers, Postgres, Redis, backup |
| `deploy/ovh/settings.env` | Non-secret settings (public URL, STRICT network mode, telemetry off) |
| `deploy/ovh/postgres/` | The Postgres image: pgvector, the backup script and the restore practice |
| `deploy/ovh/deploy.sh` | Runs on the server: makes secrets once, writes `.env`, saves the database if the Postgres image changes, pulls the images and starts the stack |
| `.github/workflows/vb-deploy-ovh.yml` | Builds and pushes the image, copies `deploy/ovh/` to the server, runs `deploy.sh` |

## Secrets

`deploy.sh` makes these once on the server in `/docker/vb-automations/secrets.env`. They never leave the server.

| Key | Notes |
|---|---|
| `AP_ENCRYPTION_KEY` | Encrypts saved connections. Copy it to the password manager after the first deploy. Losing it loses every saved connection. |
| `AP_JWT_SECRET` | Signs sessions and worker tokens. |
| `POSTGRES_PASSWORD`, `REDIS_PASSWORD` | Database and queue passwords. |

Fill these by hand in `/docker/vb-automations/vb.env` on the server:

| Key | Where it comes from |
|---|---|
| `AP_VB_INTERNAL_TOKEN` | Same value as `VB_INTERNAL_TOKEN` on the VirtuosoBuild app. |
| `AP_VB_AGENT_URL` | VirtuosoBuild agent service URL. |
| `AP_SENTRY_DSN` | Sentry project `vb-automations`. The app sends it to the workers, so one value covers both. |
| `AP_VB_PLATFORM_ID` | Optional. Leave it out and the fork uses the first platform, which is made when the admin signs up on first boot. Set it only if there is more than one platform. |

The GitHub repo needs one secret, `OVH_SSH_KEY`: the same deploy key RiseLocale uses (its public half is in ubuntu's `authorized_keys`).

Pieces that sign in with OAuth need our own OAuth app for each one (client ID and secret entered when a user makes a connection, with `AP_CLOUD_AUTH_ENABLED=false`). Any piece on the allowlist that has no OAuth app yet should come off the list before launch.

## Show the terms and privacy links

The sign-up and sign-in pages show no legal links until these are set. Publish the reviewed pages first, then add both lines to `deploy/ovh/settings.env` and deploy:

| Key | Example |
|---|---|
| `AP_VB_TERMS_URL` | `https://virtuosobuild.com/terms/` |
| `AP_VB_PRIVACY_URL` | `https://virtuosobuild.com/privacy/` |

## Turn on email

Password reset and invitation emails start once these are in `/docker/vb-automations/vb.env` and the deploy has run again. Until then the "Forgot your password?" link stays hidden, and invitations show a link to copy.

| Key | Notes |
|---|---|
| `AP_SMTP_HOST`, `AP_SMTP_PORT` | The email provider's SMTP server. TLS is required: use port 465, or 587 with STARTTLS. |
| `AP_SMTP_USERNAME`, `AP_SMTP_PASSWORD` | The provider's SMTP login. |
| `AP_SMTP_SENDER_EMAIL` | The address people see. Its domain must be verified with the provider first, so the emails don't land in spam. |
| `AP_SMTP_SENDER_NAME` | Optional. `VirtuosoBuild` by default. |

To check it, ask for a password reset for your own account. If nothing arrives, look for `rejectedPromiseHandler` in the app's logs. Each address gets at most 5 emails of one kind an hour.

## Before the first deploy

1. Point `automations.virtuosobuild.com` (A record) at 149.56.19.140.
2. Add `OVH_SSH_KEY` to the GitHub repo secrets.

## Deploy

1. Merge to `vb-automations-fork`. The `VirtuosoBuild checks` workflow must be green.
2. The push starts **Deploy automations to OVH**. It builds the image, tags it with the commit, copies `deploy/ovh/` to the server and runs `deploy.sh`. It skips itself, with a warning, until `OVH_SSH_KEY` is set and the DNS record points at the server.
3. `deploy.sh` waits for `/api/v1/health` to answer and prints the service list.
4. Open `/api/v1/health/system` as a platform admin. `release.current` must match `package.json`. A value of `0.0.0` means the version read failed, and workers will refuse jobs until it is fixed.
5. Workers only take jobs when their version matches the app. During a deploy, old workers stay idle until they are replaced. This is expected.

To look at the stack on the server:

```bash
cd /docker/vb-automations && docker compose -p vb-automations ps
```

```bash
cd /docker/vb-automations && docker compose -p vb-automations logs --tail 100 app
```

## Roll back

1. Find the last good commit on `vb-automations-fork`. Each deploy is tagged with its commit in GHCR.
2. On the server, set the image and restart app, workers and indexer together, or the version gate keeps workers idle:

   ```bash
   cd /docker/vb-automations && sed -i "s|^VB_IMAGE=.*|VB_IMAGE=ghcr.io/dev-perceptric/virtuoso-build-automations:<good sha>|" .env && docker compose -p vb-automations up -d app worker indexer
   ```

   The image is private, so log in to GHCR first if the server no longer has it (`docker login ghcr.io` with a token that can read packages).
3. If the bad deploy ran a database migration, check `brain/knowledge/data-storage-observability/database.md` first. A migration marked `breaking = true` cannot be rolled back by code alone. Restore the newest dump from before the deploy:

   ```bash
   cd /docker/vb-automations && docker compose -p vb-automations exec -T postgres pg_restore -U vb_automations -d vb_automations --clean --if-exists < backups/vb-automations-<date>.dump
   ```

4. Queued jobs stay in Redis and run once the workers are back.

## Turn on company spaces

Today everyone shares one company. With `AP_VB_COMPANY_SPACES=true`, each sign-up gets a private company, and people can invite coworkers to shared projects. Move the existing users first, so nobody keeps seeing the shared company.

1. Deploy this version with the setting left out, which means off. Then make a fresh database backup: `docker compose -p vb-automations exec -T postgres pg_dump -U vb_automations -Fc vb_automations > /docker/vb-automations/backups/vb-automations-before-move.dump`.
2. Stop app and workers, so nothing changes during the move: `docker compose -p vb-automations stop app worker`.
3. Do a dry run from a machine with the repo that can reach the database (for example through an SSH tunnel to the `postgres` container). It changes nothing:

   ```bash
   AP_POSTGRES_URL=<db url> npx tsx packages/server/api/scripts/vb-move-users.ts
   ```

   It prints who moves and who is skipped, with the reason. `aiCallsOnOperatorKey` counts how often a person used the shared AI key. After the move they need their own key under Platform Admin, AI Center, unless the shared AI key is on.
4. Run it for real by adding `VB_MOVE_DRY_RUN=false`. Each person moves in one transaction with their project, flows, runs and connections. Running it again is safe.
5. Add `AP_VB_COMPANY_SPACES=true` to `/docker/vb-automations/vb.env` on the server and deploy again to start app and workers. People who moved sign in once more.
6. Sign in as a moved user. Open a flow, run it, and check that Platform Admin, Users lists only that person.

The oldest company is the server operator. Only its admins see worker, queue and system health pages, or upload custom apps.

To go back, set `AP_VB_COMPANY_SPACES=false`. People who already moved keep their own companies.

## Features that are on by default

`deploy/ovh/docker-compose.yaml` turns on approvals (`AP_VB_SAFE_ACTIONS`), AI use (`AP_VB_AI_LIMITS`), Knowledge (`AP_VB_LIBRARY`) and shared chats (`AP_VB_SHARED_CHATS`). To turn one off, put it in `vb.env` with `false` and deploy.

Until the shared AI key below is in `vb.env`, a company uses the key it adds under Platform Admin, AI Center.

## Turn on the shared AI key and monthly limits

With `AP_VB_AI_LIMITS` on, a company without its own AI key uses the VirtuosoBuild key, up to a monthly limit. A company that adds its own key uses that one, and we only count what it costs.

Turn on company spaces first. While everyone shares one company, they also share one limit.

1. Make one account with the AI provider in VirtuosoBuild's name and **set a spending limit there too**. Our limit is per company; the provider's limit is what protects against many fake sign-ups.
2. Put these in `/docker/vb-automations/vb.env`:

   | Key | Notes |
   |---|---|
   | `AP_VB_AI_LIMITS` | `true`, or a comma-separated list of company (platform) ids to try it on a few first |
   | `AP_VB_AI_PROVIDER` | `anthropic`, `openai`, `google`, `openrouter` or `custom` |
   | `AP_VB_AI_API_KEY` | The key. Customers never see it |
   | `AP_VB_AI_MODEL` | The model for Chat and agents |
   | `AP_VB_AI_FAST_MODEL` | Optional. A cheaper model for small jobs |
   | `AP_VB_AI_PRICES` | `model=in/out` in US dollars per million tokens, comma-separated. Example: `model-a=3/15,model-b=1/5` |
   | `AP_VB_AI_MONTHLY_CAP_USD` | The most one company can use in a month. 5 by default |
   | `AP_VB_AI_BASE_URL` | Only for `custom` |

3. Deploy. Sign up as a new company and ask something in Chat. Then open Platform Admin, AI use.

The operator's AI use page lists every company and can raise or lower one company's maximum. A company admin can only lower their own.

Good to know:

- Without a known price for a model the shared key is not used at all, so nothing runs uncounted. Set `AP_VB_AI_PRICES`, so an outage of the online price list does not stop Chat.
- Money for an answer is set aside before the call, and the answer is shortened to fit what is left. Answers can stop a little before 100%.
- If a call breaks halfway and nobody knows whether it was billed, the money set aside counts as used.
- Months follow UTC.
- The 80% and 100% emails need email (SMTP) to be on.
- Calls that go through the VirtuosoBuild app or agent service (`AP_VB_WEB_URL`, `AP_VB_AGENT_URL`) are not counted here.

To go back, set `AP_VB_AI_LIMITS=false` and deploy. Companies without their own key then have no AI.

## Keep backups off the server

Backups sit on the same server as the database until this is done. Do it before the first deploy that changes the Postgres image.

1. In OVH, make a private Object Storage bucket for backups, and a user that can only write to it. Add a lifecycle rule that deletes files after 30 days.
2. Put `BACKUP_S3_BUCKET`, `BACKUP_S3_ENDPOINT` (like `https://s3.gra.io.cloud.ovh.net`), `BACKUP_S3_REGION` (like `gra`), `BACKUP_S3_ACCESS_KEY_ID` and `BACKUP_S3_SECRET_ACCESS_KEY` in `vb.env`, and deploy.
3. Make one now and check the last line says it was copied:

   ```bash
   cd /docker/vb-automations && docker compose -p vb-automations exec -T backup vb-backup
   ```

4. Practise a restore. This loads the newest backup into a throwaway database, compares it with the live one and drops it again. Repeat it every few months:

   ```bash
   cd /docker/vb-automations && docker compose -p vb-automations exec -T backup vb-restore-check
   ```

The backup container writes `BACKUP FAILED` or `BACKUP COPY FAILED` to its log and tries again an hour later.

### The first deploy with the new Postgres image

The database restarts once, which takes the site down for about a minute. `deploy.sh` first saves `backups/before-postgres-change-<date>.dump` and stops if that fails. The Postgres version stays 16, so the data is used as it is. The image tag comes from the files in `deploy/ovh/postgres`, so later deploys leave the database running.

To go back to plain Postgres, first remove what needs pgvector, or backups fail. Only the vectors are lost, and Knowledge falls back to matching words:

```bash
cd /docker/vb-automations && docker compose -p vb-automations exec -T postgres psql -U vb_automations -d vb_automations -c 'DROP TABLE IF EXISTS vb_piece_vector; DROP EXTENSION IF EXISTS vector CASCADE'
```

Then set `VB_POSTGRES_IMAGE=postgres:16-alpine` in `.env` and run `docker compose -p vb-automations up -d postgres`. Leave the `backup` service as it is, since it needs our image.

## Turn on Knowledge

Customers add a website or files, and Chat and agents answer from them with links to the page.

Before you start: finish the backups above, and add the embedding provider to the privacy policy, because the text of customers' pages and files is sent there.

1. Put these in `vb.env`:

   | Key | Notes |
   |---|---|
   | `AP_VB_LIBRARY` | `true`, or a comma-separated list of company (platform) ids to try it on a few first |
   | `AP_VB_EMBED_API_KEY` | OpenAI key for search by meaning. Set a spending limit at OpenAI. Without it, the `AP_VB_AI_API_KEY` is used when that is an OpenAI key |
   | `AP_VB_EMBED_MODEL` | Optional. `text-embedding-3-small` by default, about $1 per 100,000 pieces of text |
   | `AP_VB_EMBED_BASE_URL` | Only for another provider with an OpenAI-style API |

2. Optional, but better: keep the original files outside the database. Make a second private bucket and set `AP_FILE_STORAGE_LOCATION=S3`, `AP_S3_BUCKET`, `AP_S3_ENDPOINT`, `AP_S3_REGION`, `AP_S3_ACCESS_KEY_ID` and `AP_S3_SECRET_ACCESS_KEY`. Run logs move there too. The app does not start if the bucket cannot be reached.
3. Deploy, open Knowledge, add a website, and try "Check what it finds".

Good to know:

- Without an embedding key, without pgvector, or when a company reaches its AI limit, search only matches words. It keeps working.
- Reading and searching count toward the company's AI limit, as "Reading and searching Knowledge" on the AI use page.
- Limits: 200 pages for each website, 50 files of 20 MB for each source, 50 sources for each project, 50,000 pieces for each company. They are in `LIBRARY_LIMITS`.
- Websites are read politely: robots.txt is followed, with a short pause between pages. The reader calls itself `VirtuosoBuildBot`.
- Pages that need JavaScript to show their text, scanned PDFs and pages behind a sign-in cannot be read.
- Changing the model makes new vectors for every source, a few at a time, within about six hours.
- To see what it is doing: `docker compose -p vb-automations logs --tail 50 indexer`.

To go back, set `AP_VB_LIBRARY=false` and deploy. Nothing is deleted.

## Turn on Notion in Knowledge

A customer signs in to Notion once and picks pages. Chat and agents then answer from them, and edits come along by themselves.

Before you start: Knowledge is on, and the privacy policy says that we keep a copy of the Notion pages people pick.

1. In Notion's developer site, make a public connection from the company account. It needs "Read content". Automations use the same app, so also give it what those need. Return address: `https://automations.virtuosobuild.com/redirect`.
2. As the server operator, open Platform Admin, App logins, Notion, and paste the client ID and secret.
3. Put `AP_VB_NOTION=true` in `vb.env` (or a comma-separated list of company ids) and deploy.
4. Open App logins, Notion again and scroll to "Faster updates for Knowledge". In the Notion app, open Webhooks, add the address shown there and pick all page, data source and database events. A code appears in our dialog within seconds. Paste it in Notion. The dialog says "Working" after the first event.
5. Test it: add a page in Knowledge, edit it in Notion, and ask Chat about the new text. It should take a few minutes at most.

Good to know:

- Without step 4 everything works, but changes only come along once a day.
- The daily check also removes pages that were deleted or are no longer shared. If someone removes our access in Notion altogether, the copy is deleted at that check, and the source asks to connect again.
- When Notion is down or answers strangely, nothing is deleted. We try again after an hour.
- One source holds 1,000 pages (`pagesPerNotion`). The first read does about three requests a second, so 1,000 pages take about ten minutes.
- Everyone who can search the source can read its pages, also people who cannot open them in Notion. The dialog says so.
- Removing a source deletes the pages, the search data and our copy of the sign-in. It does not end the sign-in at Notion, because the same person's automations may use it. The person can do that in Notion under Settings, Connections.
- "Set up again" in the dialog throws away the code. Until the new one is pasted in Notion, only the daily check runs.
- If the client secret changes in Notion, save the new one in App logins right away. Nothing is lost meanwhile.

To go back, set `AP_VB_NOTION=false` and deploy. Pages that were already read stay searchable but no longer change. Remove the sources to delete them.

## Turn on GitHub in Knowledge

A customer picks repositories. Chat and agents then answer from their documents (Markdown, text, reStructuredText, AsciiDoc), issues and pull requests. Code is never read.

Before you start: Knowledge is on, and the privacy policy says that we keep a copy of these texts from the repositories people pick.

1. Put `AP_VB_GITHUB=true` in `vb.env` (or a comma-separated list of company ids) and deploy.
2. As the server operator, open Platform Admin, App logins, "GitHub in Knowledge". Fill in our GitHub organization, press "Create on GitHub", and press "Create GitHub App" there. The app, its rights (reading only) and the address for events are filled in already, and its keys come back to us by themselves.
3. Test it: add a repository in Knowledge, push a change to a document, and ask Chat about the new text. It should take a few minutes at most. The dialog in App logins says "Working" after the first event.

Good to know:

- Customers see only repositories that they can open themselves and where the app is installed. "Choose repositories on GitHub" installs it. In a larger company an owner may have to approve that.
- We keep no key of the person who signs in. The app reads with its own, short-lived keys, one repository at a time.
- GitHub does not send a failed event again. The daily check picks up what was missed.
- When the app is taken off a repository, its copy is deleted within minutes.
- When GitHub is down, nothing is deleted. We try again after an hour.
- One source holds 2,000 documents and issues (`pagesPerGithub`), documents first and then the newest issues. Pull requests by robots are left out.
- Changing repositories always asks for a new sign-in, so nobody can pick with someone else's rights.
- "Stop using" and then "Set up" makes a new app for new customers. The old one stays for customers who are already connected, so do not delete it on GitHub.

To go back, set `AP_VB_GITHUB=false` and deploy. What was already read stays searchable but no longer changes. Remove the sources to delete it.

## Turn on Confluence in Knowledge

A customer signs in to Confluence Cloud once and picks spaces. Confluence on a company's own server does not work.

Before you start: Knowledge is on, and the privacy policy says that we keep a copy of the pages in the spaces people pick.

1. Put `AP_VB_CONFLUENCE=true` in `vb.env` (or a comma-separated list of company ids) and deploy.
2. In the Atlassian developer console, signed in with the company account, create an OAuth 2.0 integration. Under Permissions add the Confluence API with `read:space:confluence`, `read:page:confluence`, `read:folder:confluence` and `read:content.restriction:confluence`. Under Authorization paste `https://automations.virtuosobuild.com/redirect`. Under Distribution switch on sharing, or only our own account can sign in.
3. As the server operator, open Platform Admin, App logins, Atlassian, and paste the client ID and secret.
4. Test it: add a space in Knowledge, edit a page, wait ten minutes, and ask Chat about the new text. Then restrict a page to one person and check that it is gone the next day.

Good to know:

- Pages that only some people may open are left out, together with everything below them. When we cannot tell, the page is left out too.
- We ask Confluence for new edits every five minutes, because it sends no events to apps like ours. Deleted pages, and pages that were restricted without an edit, go away at the daily check.
- Atlassian gives us 65,000 points an hour for all customers together. When they are used up, reading waits and nothing is deleted. Before many customers use it, ask Atlassian for more.
- One source holds 1,000 pages (`pagesPerConfluence`).
- The sign-in ends when it was not used for 90 days, and after a year in any case. The source then asks to connect again, and the copy is deleted.
- The pages we can see are the pages of the person who signed in. When that person leaves the company, connect again.

To go back, set `AP_VB_CONFLUENCE=false` and deploy. Pages that were already read stay searchable but no longer change. Remove the sources to delete them.

## Turn on Slack

People can ask Chat about past Slack messages, and can ask @VirtuosoBuild without leaving Slack.

Before you start:

- Safe actions are on (`AP_VB_SAFE_ACTIONS`). Slack stays off without them, because the Approve buttons depend on them.
- Slack allows selling an app only through its Marketplace. Until the app is approved there, use it with our own test workspace only. Ask Slack in the review for access to its search API (`assistant.search.context`).
- The privacy policy says that we search Slack live with the person's own sign-in, keep no copy of the messages, and send what was found to the AI provider to write the answer.

1. As the server operator, open Platform Admin, App logins, Slack, and copy "Slack app settings".
2. In Slack's developer site, signed in with the company account, create an app from a manifest and paste it. Automations use the same app, so also give it the permissions those need.
3. From the app's "Basic Information" page, paste the client ID and secret in our dialog and save. Open the dialog again and paste the Signing Secret.
4. Put `AP_VB_SLACK=true` in `vb.env` (or a comma-separated list of company ids) and deploy.
5. In Slack's app settings, under Event Subscriptions, press Retry if the address is not verified yet.
6. To let other workspaces install it, turn on "Distribute App" in Slack.
7. Test it: open Chat, Slack, press "Add to Slack", invite @VirtuosoBuild to a channel and ask something. The dialog in App logins says "Working" after the first message.

Good to know:

- A Slack app has one address for events and one for buttons. Both are ours now. What is not for Chat goes on to the Slack triggers of automations, so those keep working.
- One Slack workspace belongs to one team in VirtuosoBuild. To move it, disconnect it there first.
- We know people only by their own Slack sign-in, never by their email. Anyone else gets a private link to sign in.
- In a channel, everyone reads the answer. So only team logins, Knowledge and public channels work there. Private logins, private channels and direct messages work only when someone writes to @VirtuosoBuild directly.
- Guests in a channel read the answers there too, like everyone else.
- It does not answer in channels shared with another company.
- Agents cannot search Slack, because their run history would keep the messages.
- A question and its answer are saved as a chat of the person who asked. Earlier messages of the thread are read for the answer and not saved.
- Requests that are forged or older than five minutes get a 401. Repeated ones are answered once.
- Disconnecting deletes our copy of the sign-in. It does not end the sign-in at Slack, because automations may use the same one. Removing the app in Slack does end it, and we then forget the workspace by ourselves.
- When the Signing Secret changes in Slack, paste the new one right away. Until then nobody gets an answer.

To go back, set `AP_VB_SLACK=false` and deploy. Automations keep getting Slack events.

## Turn on shared chats

Teammates write in the same chat. Answers appear as they are written and can be stopped. A chat can hold its own files, and answers get a thumbs up or down.

Before you start:

- Safe actions are on (`AP_VB_SAFE_ACTIONS`). Without them everything works except adding people.
- Email is set up, so people hear that they were added.

1. Put `AP_VB_SHARED_CHATS=true` in `vb.env` (or a comma-separated list of company ids) and deploy.
2. Test it with two people in a team project: start a chat, type `@` and a name, and press "Add and send". Both should see the next answer appear at the same time.
3. Remove the second person. Their screen should say "This chat is gone, or you are no longer in it."

Good to know:

- The deploy copies every old chat into the new message table once, whether the switch is on or off. The old copy stays and gets every finished message too, so an older version of the app still opens all chats.
- A question uses only the logins of the person who asks. Only that person sees the approval card. Everyone in the chat reads the answer.
- Someone who is added reads the chat from the first message on. Only people who can use Chat in the project can be added, and only by the person who started the chat. A personal project has no other people, so it needs a team project.
- Stop ends the AI call. What was written stays, and what it cost is counted.
- If the app restarts during an answer, the answer is marked as cut off after 30 seconds.
- Files: PDF, Word, text, Markdown and CSV, up to 10 MB each and 30 per chat. They never go to Knowledge and are deleted with the chat.
- Admins see ratings with the reason, the person and the team in Platform Admin, AI use. They do not see the chat.
- Text can take up to half a second to reach the others. If the live connection is down, the page looks for news by itself every 15 seconds.

To go back, set `AP_VB_SHARED_CHATS=false` and deploy. People who were added lose access until it is on again. Each chat stays with the person who started it, with all messages in it.

If you put back a version from before shared chats and later deploy a newer one again, the messages written in between are only in the old copy. Bring them over once, right after the newer version starts:

```bash
cd /docker/vb-automations && docker compose -p vb-automations exec -T postgres psql -U vb_automations -d vb_automations <<'SQL'
INSERT INTO "vb_chat_message" ("id", "created", "updated", "conversationId", "userId", "role", "text", "toolCalls", "approvals", "sources", "foundNothing", "via")
SELECT substr(md5("chat"."id" || '-again-' || "item"."place"), 1, 21), ("item"."m"->>'created')::timestamptz, now(), "chat"."id", "chat"."userId", "item"."m"->>'role', "item"."m"->>'text',
  coalesce("item"."m"->'toolCalls', '[]'), coalesce("item"."m"->'approvals', '[]'), coalesce("item"."m"->'sources', '[]'), coalesce(("item"."m"->>'foundNothing')::boolean, false), coalesce("item"."m"->>'via', 'app')
FROM "vb_chat_conversation" "chat"
CROSS JOIN LATERAL jsonb_array_elements("chat"."messages") WITH ORDINALITY AS "item"("m", "place")
WHERE ("item"."m"->>'created')::timestamptz > coalesce((SELECT max("created") FROM "vb_chat_message" WHERE "conversationId" = "chat"."id"), '-infinity')
ORDER BY "chat"."id", "item"."place";
SQL
```

## Turn on paid plans

Companies can pick a plan, pay, change and cancel by themselves. A plan sets how many people, how much AI and how many Knowledge pages a company gets. Needs company spaces, and email so that admins hear about failed payments. For the AI amount it also needs `AP_VB_AI_LIMITS=true`.

Get it ready while the switch is off. Companies see nothing yet.

1. Make a Stripe account for the company and copy the **test** secret key (Developers, API keys).
2. As the server operator, open Platform Admin, "Plans and payments", press "Add key" and paste it. We make the address for Stripe's messages, the products, the prices and the payment pages in Stripe by ourselves. The key is stored encrypted and is never shown again.
3. Add the plans. Make one free plan the start plan: every company without a paid plan gets its limits, **also companies that already exist**. Without a start plan those companies have no plan limits. The start plan is a free trial of 14 days unless you change "Free trial, in days". Leave that empty for a free plan that never ends. A trial starts when a new company signs up, and for companies that already exist when paid plans are switched on for them.

   | Plan | US dollars per month | AI per month, in US dollars | People | Knowledge pages |
   | --- | --- | --- | --- | --- |
   | Free trial (start plan, 14 days) | 0 | 5 | empty | empty |
   | Starter (1x) | 20 | 10 | empty | empty |
   | Pro (5x) | 100 | 50 | empty | empty |
   | Business (10x) | 200 | 100 | empty | empty |

   Empty means no limit. The pricing page promises 1x, 5x and 10x, so keep the AI amounts in that ratio.

4. Give existing companies a bigger plan by hand where needed ("Give a plan"). Nobody is charged for that.
5. Put `AP_VB_PAID_PLANS` in `vb.env` with the id of one test company, and deploy. With `true` it is on for everyone except our own company, which never has limits.
6. In that company, try all of these with Stripe's test cards: pay with `4242 4242 4242 4242`, move to a bigger plan, move to a smaller plan, cancel, "Keep my plan", and pay with `4000 0000 0000 0341` (it works when added and fails when charged). Check on "Plans and payments" that Stripe's last message is recent.
7. Ask a tax adviser whether we have to charge sales tax or VAT. The app does not add any tax. Stripe Tax can do it, but that is not built in yet.
8. In Stripe, switch on the emails for receipts and failed payments, and choose what happens after the last failed try (cancel is fine).
9. Paste the **live** key in the same place. Test subscriptions are forgotten, products and prices are made again, and every company is back on the start plan or the plan you gave it.
10. Put `AP_VB_PAID_PLANS=true` and deploy.

What happens by itself:

- A bigger plan starts when it is paid. A smaller plan or a cancellation starts when the paid month is over.
- Three days before a trial ends, admins get an email. When it ends without a paid plan, the company can only look right away, and admins get a second email. Everything starts again when they pick a plan. A company gets one trial, so cancelling a paid plan later does not start a new one.
- After a failed payment everything works for 14 more days. Then the company can only look: no chat, agents, runs or changes. Nothing is deleted, and it starts again when they pay. Admins get an email both times.
- The same 14 days apply when a company has more people than its new plan allows. Too many Knowledge pages is not a problem: they stay, and new ones wait.
- If a message from Stripe is lost, the app finds out by itself within a day.
- A maximum set by hand under "AI use" wins over the plan's AI amount.
- If you ever delete a paying company from the database by hand, cancel its subscription in Stripe first.

A new price is only for companies that pick the plan from then on. Change what an existing company pays in Stripe.

To go back, set `AP_VB_PAID_PLANS=false` and deploy. All limits from plans stop at once. **Stripe keeps charging** companies that pay, so cancel those subscriptions in Stripe if it stays off.

## See what the automation pages bring in

Each page at `virtuosobuild.com/automations/` links to sign-up with its own page name. New accounts keep that name in `vb_sign_up_source`. These queries only read.

Sign-ups by page:

```sql
SELECT "page", count(*) AS sign_ups
FROM "vb_sign_up_source"
WHERE "source" = 'automation-page'
GROUP BY "page"
ORDER BY sign_ups DESC;
```

Flows added from each ready-made template:

```sql
SELECT t."name", count(*) AS flows_added
FROM "flow" f
JOIN "template" t ON t."id" = f."templateId"
WHERE t."type" = 'OFFICIAL'
GROUP BY t."name"
ORDER BY flows_added DESC;
```

## Set up our own app logins

When someone connects Gmail, Slack or Notion, the sign-in page names the app that asks. To show VirtuosoBuild there:

1. In the service's developer site, make an app from the company account. Return address: `https://automations.virtuosobuild.com/redirect`.
2. Sign in as the server operator. Open Platform Admin, App logins, pick the service, and paste the client ID and secret.
3. Connect one app of that service as a test.

One Google login covers Gmail, Sheets, Drive and Calendar. Google shows a warning until it has verified the app; Gmail and Drive also need its yearly security review (CASA).

"Stop using" only affects new sign-ins. Connected people stay connected, because the old secret is kept, encrypted, to renew their logins. To cut everyone off, remove the app or its secret in the service's developer site.

Services whose sign-in address is different for each customer (Shopify, for example) are not covered.

## Turn on Better Auth sign-in

With `AP_VB_BETTER_AUTH=true`, Better Auth checks passwords, two-step codes, Google sign-in and password reset links. Current passwords keep working, and everyone stays signed in.

1. Google (optional): in Google Cloud, make an OAuth client of type "Web application" with this redirect address: `https://automations.virtuosobuild.com/api/v1/vb/auth/callback/google`. Put `AP_GOOGLE_CLIENT_ID` and `AP_GOOGLE_CLIENT_SECRET` in `/docker/vb-automations/vb.env`.
2. Add `AP_VB_BETTER_AUTH=true` to `/docker/vb-automations/vb.env` and deploy.
3. Sign in, open Account Settings, and turn on two-step login for the operator account.

"Forgot your password?" shows only when email (SMTP) is set up.

To go back, set it to `false` and deploy. While it is off, two-step login is not asked for, and people who only used Google cannot sign in.

A person who lost their phone and their backup codes needs a reset by hand. Check who they are first, then run: `UPDATE "user_identity" SET "twoFactorEnabled" = false WHERE "email" = '<email>'; DELETE FROM "vb_auth_two_factor" WHERE "userId" = (SELECT "id" FROM "user_identity" WHERE "email" = '<email>');`

## Rotate `VB_INTERNAL_TOKEN`

The fork reads this token from its own env and sends it on every internal call to VirtuosoBuild. Pieces never see it.

1. Make a new token: `openssl rand -hex 32`.
2. Have VirtuosoBuild accept both the old and the new token for a while. Its internal API needs to support two tokens for this step.
3. On the server, set `AP_VB_INTERNAL_TOKEN` in `/docker/vb-automations/vb.env` to the new value and run the deploy again (or run `deploy.sh` by hand with the current `VB_IMAGE`).
4. Check that VirtuosoBuild triggers still fire (create a test record, look for a run).
5. On VirtuosoBuild, drop the old token.

## Rotate `AP_ENCRYPTION_KEY`

Saved connections, variables, AI provider keys, app login secrets, the sign-ins for Notion, Slack, GitHub and Confluence, event destination headers, two-step login secrets and the OIDC signing key are encrypted with this key. The script `packages/server/api/scripts/vb-rotate-encryption-key.ts` decrypts every one with the old key and encrypts it again with the new key, in one transaction. It reads every row before it writes any, so a wrong old key stops it with no changes.

1. Make the new key: `openssl rand -hex 16`.
2. Stop app and workers so nothing writes new secrets during the swap: `docker compose -p vb-automations stop app worker`.
3. Run a dry run first from a machine with the repo that can reach the database (for example through an SSH tunnel to the `postgres` container):

   ```bash
   AP_POSTGRES_URL=<db url> VB_ROTATE_OLD_KEY=<old> VB_ROTATE_NEW_KEY=<new> npx tsx packages/server/api/scripts/vb-rotate-encryption-key.ts
   ```

   It prints how many rows it would change per column.
4. Run it for real by adding `VB_ROTATE_DRY_RUN=false`.
5. Put the new key in `/docker/vb-automations/secrets.env` and run the deploy again to start app and workers.
6. Open one saved connection in the web app to confirm it still works.

With Better Auth on, the key also signs the sign-in cookie, so people sign in to Better Auth again the next time they need it.

One-time sign-in codes are hashed with the key, so any code sent in the last few minutes stops working. Users just ask for a new one.

## Rotate `AP_JWT_SECRET`

Changing it signs everyone out and gives workers a new token. Change it in `/docker/vb-automations/secrets.env`, then run the deploy again so app and workers restart together.

## Merge from upstream Activepieces

Upstream is MIT. Never pull or read anything under `packages/ee/` or `packages/server/api/src/app/ee/`; those folders are under a paid license and are removed in the fork.

The fork began as a snapshot, so it shares no git history with upstream. A plain `git merge upstream/main` fails with "unrelated histories". The fork records the last upstream commit it took in `vb/UPSTREAM_BASE`, and `scripts/vb/sync-upstream.sh` applies only what changed upstream since then.

1. Start from a clean `vb-automations-fork`.
2. Run `bash scripts/vb/sync-upstream.sh` (or `bash scripts/vb/sync-upstream.sh <tag or commit>` for a release). It:
   - fetches upstream and turns off pushing to it,
   - makes `merge/upstream-<date>` from `vb-automations-fork`,
   - applies the upstream diff since `vb/UPSTREAM_BASE` as a 3-way patch, leaving out both paid folders,
   - moves `vb/UPSTREAM_BASE` forward and commits,
   - runs `check-no-ee.sh`, `check-brand.ts` and `check-pieces.ts` (a piece whose version changed upstream needs its pin updated in `vb/pieces-allowlist.json`).
3. If it stops with conflicts, fix only those files. Search for `VB-SEAM:` to find where the fork changes upstream files, and keep our side of each seam. Then do the commit step the script prints.
4. Run `bun install`, the steps in `.github/workflows/vb-checks.yml`, the API vb suite (`cd packages/server/api && export $(cat .env.tests | xargs) && AP_EDITION=ce npx vitest run test/vb test/unit/vb`) and the end-to-end test (below).
5. Fast-forward `vb-automations-fork` to the merge branch and push to origin. Never push to the upstream remote. A push to `vb-automations-fork` deploys.

### Rehearsal (2026-12-19)

- Range: `c90c4de2` to `d37c0ab4` (upstream `main`, 2 commits, 5 MIT files). No conflicts.
- Time: the sync script took 2 seconds (fetch not counted; the first full fetch took about 1 minute). Tests took about 4 minutes. End to end, about 10 minutes.
- Results on the merge branch: API vb + unit vb 88 passed, engine 71, worker 2, web 18, script tests 11, end-to-end test passed.
- First try found the unrelated-history problem above. The script now uses the recorded base.
- CI then failed on the piece allowlist: upstream bumped `piece-google-calendar` to 0.15.2 and the list pinned 0.15.1. Template 04 also pinned 0.15.1. The script now runs `check-pieces.ts` and the script tests (which compare template pins with the allowlist) and stops with what to update.
- The newest release tag (`0.95.0`, 14 December) sits on a release branch that is older than our base. Track upstream `main` and pass a release tag only when we want to stay on releases.

## End-to-end test

`scripts/vb/e2e/automations.e2e.ts` checks the main job: a new app record starts a published automation once. It signs in through the dev issuer, imports a flow (vb-app-data "New record" to vb-email "Send email"), presses Publish in the builder, adds a record through the stand-in, and then checks for exactly one email and one Succeeded run on the Runs page. It deletes its flow at the end.

Run it against a local stack:

1. Start the dev issuer (`cd packages/server/api && npx tsx scripts/vb-dev-issuer.ts`), the app, the worker (`AP_PORT=3001` and an `AP_WORKER_TOKEN`) and the web app (`npx vite --port 4200` in `packages/web`). Use the env from "Run it locally" in `docs/vb/STATUS.md`, plus `AP_DEV_PIECES` with `vb-app-data,vb-email`, `AP_VB_WEB_URL=http://localhost:4300`, `AP_VB_INTERNAL_TOKEN=vb-dev-internal-token` and `AP_SSRF_ALLOW_LIST=127.0.0.1,::1` (the app blocks loopback addresses otherwise).
2. `npx playwright test -c scripts/vb/e2e` (in this container add `VB_E2E_CHROMIUM=/opt/pw-browsers/chromium`).

`scripts/vb/e2e/standalone.e2e.ts` checks the fork on its own. Start the app, worker and web app with `AP_ALLOW_OPEN_SIGN_UP=true` and no `AP_VB_WEB_URL`, then run `VB_E2E_MODE=standalone npx playwright test -c scripts/vb/e2e`. With `VB_E2E_MODE=standalone` the VirtuosoBuild tests are skipped, and without it the standalone tests are skipped.

`VB_E2E_APP_URL`, `VB_E2E_ISSUER_URL` and `VB_E2E_INTERNAL_TOKEN` point it at another stack. The VirtuosoBuild-side test (`e2e/tests/automations.spec.ts` in the VB app) waits for the VB app.

## Alerts

| Alert | Where | Rule |
|---|---|---|
| App errors | Sentry, project `vb-automations`, events without the worker tag | New issue or a spike over 20 events in 10 minutes |
| Worker errors | Sentry, same project, tag `service:vb-automations-worker` | Same rule. Workers report uncaught errors and flush before they exit. |
| Queue backlog | Check on the server (cron or uptime monitor) reading BullMQ's waiting count in Redis | Queue depth over 500 for 10 minutes. Add a worker replica, then look for a stuck flow. |
| AI spend | VirtuosoBuild spend alarm | Counts `automation.ai` and `agent.run.*` costs per workspace. |

## Security checks (2026-12-19)

### Outbound network guard

`AP_NETWORK_MODE=STRICT` turns on the engine's guard. It checks the address at DNS lookup and again at socket connect, and blocks every address that is not public unicast: private (10/8, 172.16/12, 192.168/16), loopback, link-local and cloud metadata (169.254.169.254, fd00:ec2::254), carrier NAT (100.64/10), multicast, broadcast, reserved and IPv6 unique-local. `AP_SSRF_ALLOW_LIST` can open single hosts.

Finding: a raw IP passed to `http.get` or `net.connect` skipped the check. Node passes those calls their options as an array, and the guard only read plain objects. So `http.get('http://169.254.169.254/')` reached the metadata address. The guard also destroyed the socket too early, so callers got "socket closed" in place of the block error.

Fix: `socket-connect-guard.ts` now reads the array form and destroys the socket on the next tick so the SSRF error reaches the caller (two `VB-SEAM` lines). `packages/server/engine/test/vb/network-guard.test.ts` covers 14 blocked addresses, 3 public ones, and blocking through `fetch`, `http.get`, axios and a redirect.

Server-side calls (OAuth, webhooks the app makes) always go through `safeHttp`, which has its own filter.

### Secrets audit

`packages/server/api/test/vb/secrets.test.ts` saves a connection that holds a known test secret and checks:

- The database stores it encrypted.
- Every user-facing answer that lists or shows connections, the project, the session and flags leaves it out, and so do the logs.
- A user token gets 403 on the worker connection route.
- Only an engine token for the same project gets the secret back, and even then it is not logged.

All four pass. The check on the OVH server (run logs and socket events on real traffic) is still to do.

### Load test

Script: `packages/server/api/scripts/vb-load-test.ts`. It signs tokens for N workspaces with the dev key, makes one webhook flow per workspace, publishes it, then fires webhooks from C loops per workspace for M minutes. At the end it waits for runs to finish and prints p50, p95 and max start delay, run status counts, and worker memory.

```bash
cd packages/server/api
VB_LOAD_BASE_URL=https://automations.virtuosobuild.com VB_LOAD_KEY_FILE=<signing key json> \
VB_LOAD_WORKSPACES=50 VB_LOAD_CONCURRENCY=5 VB_LOAD_MINUTES=10 npx tsx scripts/vb-load-test.ts
```

Add `VB_LOAD_WORKER_PID` when the worker runs on the same machine to record its memory. `VB_LOAD_REPORT=<file>` saves the JSON.

Local smoke run (5 workspaces × 2 loops × 1 minute, one dev-mode worker with 2 slots, no sandbox):

| Measure | Result |
|---|---|
| Webhooks sent | 23,020 (0 errors) |
| Runs created | 2,178 (36 a second) |
| Runs finished in the drain window | 24 |
| Start delay p50 / p95 / max | 177 s / 344 s / 356 s |
| Worker memory peak | 335 MB |

This proves the script works end to end. The numbers say little about production: the loops fire as fast as the app answers, and one dev-mode worker cannot keep up. The real measure is a run on the OVH server with its two workers. Record its p95 start delay and worker memory here.

| OVH run | p95 start delay | Worker memory | Date |
|---|---|---|---|
| 50 × 5 × 10 min | pending | pending | pending |
