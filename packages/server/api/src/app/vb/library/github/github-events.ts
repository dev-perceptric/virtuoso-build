import { createHmac, timingSafeEqual } from 'node:crypto'
import { apId, isNil, tryCatchSync } from '@activepieces/core-utils'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { databaseConnection } from '../../../database/database-connection'
import { PlaceChange } from '../connections/connection-types'
import { vbLibraryQueue } from '../library-queue'
import { vbLibrarySettings } from '../library-settings'
import { VbGithubApp } from './github-app.entity'
import { vbGithubApps } from './github-app.service'

export const vbGithubEvents = (log: FastifyBaseLogger) => ({
    async receive({ rawBody, signature, name, deliveryId }: ReceiveParams): Promise<'accepted' | 'refused'> {
        const app = await signerOf({ rawBody, signature, log })
        if (isNil(app)) {
            return 'refused'
        }
        await vbGithubApps(log).heardFrom({ id: app.id })
        const { data: body } = tryCatchSync((): unknown => JSON.parse(rawBody))
        const news = newsIn({ name, body })
        if (isNil(news)) {
            return 'accepted'
        }
        const rows = SourceRows.parse(await databaseConnection().query(AFFECTED_SQL, [app.clientId, JSON.stringify([news.where])]))
        for (const { sourceId, platformId } of rows) {
            if (vbLibrarySettings.kindEnabledFor({ kind: 'github', platformId })) {
                await vbLibraryQueue(log).addChange({ eventId: SAFE_ID.test(deliveryId) ? deliveryId : apId(), sourceId, change: news.change })
            }
        }
        return 'accepted'
    },
})

async function signerOf({ rawBody, signature, log }: { rawBody: string, signature: string, log: FastifyBaseLogger }): Promise<VbGithubApp | null> {
    const apps = vbGithubApps(log)
    for (const app of await apps.all()) {
        const { eventsKey } = await apps.secretsOf(app)
        const expected = Buffer.from(`sha256=${createHmac('sha256', eventsKey).update(rawBody).digest('hex')}`)
        const received = Buffer.from(signature)
        if (expected.length === received.length && timingSafeEqual(expected, received)) {
            return app
        }
    }
    return null
}

function newsIn({ name, body }: { name: string, body: unknown }): News | null {
    if (name === 'installation' || name === 'installation_repositories') {
        const { data } = InstallationEvent.safeParse(body)
        return isNil(data) ? null : { where: { groupId: String(data.installation.id) }, change: { type: 'access' } }
    }
    const { data } = RepositoryEvent.safeParse(body)
    if (isNil(data)) {
        return null
    }
    const placeId = String(data.repository.id)
    const number = data.issue?.number ?? data.pull_request?.number
    switch (name) {
        case 'push':
            return data.ref === `refs/heads/${data.repository.default_branch}` ? { where: { id: placeId }, change: { type: 'files', placeId } } : null
        case 'repository':
            return { where: { id: placeId }, change: { type: 'access' } }
        case 'issues':
        case 'issue_comment':
        case 'pull_request':
            return isNil(number) || data.action === 'synchronize' ? null : { where: { id: placeId }, change: { type: 'issue', placeId, number } }
        default:
            return null
    }
}

const SAFE_ID = /^[\w-]{1,100}$/
const AFFECTED_SQL = `
    SELECT "sourceId", "platformId" FROM "vb_library_login"
    WHERE "kind" = 'github' AND "clientId" = $1 AND "sourceId" IS NOT NULL AND "places" @> $2::jsonb
`
const SourceRows = z.array(z.object({ sourceId: z.string(), platformId: z.string() }))
const Numbered = z.object({ number: z.number().int().positive() })
const InstallationEvent = z.object({ installation: z.object({ id: z.number() }) })
const RepositoryEvent = z.object({
    action: z.string().optional(),
    ref: z.string().optional(),
    repository: z.object({ id: z.number(), default_branch: z.string().optional() }),
    issue: Numbered.optional(),
    pull_request: Numbered.optional(),
})

type News = {
    where: { id: string } | { groupId: string }
    change: PlaceChange
}

type ReceiveParams = {
    rawBody: string
    signature: string
    name: string
    deliveryId: string
}
