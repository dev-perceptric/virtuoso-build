import { createHmac, timingSafeEqual } from 'node:crypto'
import { isNil } from '@activepieces/core-utils'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { repoFactory } from '../../../core/db/repo-factory'
import { databaseConnection } from '../../../database/database-connection'
import { domainHelper } from '../../../helper/domain-helper'
import { EncryptedObject, encryptUtils } from '../../../helper/encryption'
import { VbAppLoginEntity } from '../../app-logins/app-login.entity'
import { vbLibraryQueue } from '../library-queue'
import { vbLibrarySettings } from '../library-settings'
import { NOTION_HOST, NotionItemChange } from './notion-types'

const appLoginRepo = repoFactory(VbAppLoginEntity)

export const vbNotionEvents = (log: FastifyBaseLogger) => ({
    async receive({ appLoginId, rawBody, signature }: ReceiveParams): Promise<'accepted' | 'refused'> {
        const app = await appLoginRepo().findOneBy({ id: appLoginId, tokenHost: NOTION_HOST })
        if (isNil(app)) {
            return 'refused'
        }
        const body = parsed(rawBody)
        const { data: hello } = Hello.safeParse(body)
        if (!isNil(hello)) {
            if (!isNil(app.eventsKey)) {
                return 'refused'
            }
            await appLoginRepo().update({ id: app.id }, { waitingEventsKey: await encryptUtils.encryptString(hello.verification_token) })
            log.info('[vbNotionEvents] Notion sent the code that proves this address is ours')
            return 'accepted'
        }
        const key = app.eventsKey ?? app.waitingEventsKey
        if (isNil(key) || !await isSigned({ key, rawBody, signature })) {
            return 'refused'
        }
        await appLoginRepo().update({ id: app.id }, { eventsKey: key, waitingEventsKey: null, lastEventAt: dayjs().toISOString() })
        const { data: event } = NotionEventBody.safeParse(body)
        if (!isNil(event)) {
            await this.pass({ event, clientId: app.clientId })
        }
        return 'accepted'
    },
    async pass({ event, clientId }: { event: NotionEventBody, clientId: string }): Promise<void> {
        const change: NotionItemChange = { ...event.entity, parentId: event.data?.parent?.data_source_id ?? event.data?.parent?.id ?? null }
        const rows = SourceRows.parse(await databaseConnection().query(AFFECTED_SQL, [event.workspace_id, clientId, change.id, change.parentId]))
        for (const { sourceId, platformId } of rows) {
            if (vbLibrarySettings.notionEnabledFor(platformId)) {
                await vbLibraryQueue(log).addChange({ eventId: event.id, sourceId, change })
            }
        }
    },
    async setup(): Promise<NotionEventsSetup | null> {
        const app = await appLoginRepo().findOneBy({ tokenHost: NOTION_HOST, active: true })
        if (isNil(app)) {
            return null
        }
        return {
            address: await domainHelper.getPublicApiUrl({ path: `v1/vb/library/notion/events/${app.id}` }),
            code: isNil(app.waitingEventsKey) ? null : await encryptUtils.decryptString(app.waitingEventsKey),
            isLive: !isNil(app.eventsKey),
            lastEventAt: isNil(app.lastEventAt) ? null : dayjs(app.lastEventAt).toISOString(),
        }
    },
    async startOver(): Promise<void> {
        await appLoginRepo().update({ tokenHost: NOTION_HOST, active: true }, { eventsKey: null, waitingEventsKey: null, lastEventAt: null })
    },
})

async function isSigned({ key, rawBody, signature }: { key: EncryptedObject, rawBody: string, signature: string }): Promise<boolean> {
    const expected = Buffer.from(`sha256=${createHmac('sha256', await encryptUtils.decryptString(key)).update(rawBody).digest('hex')}`)
    const received = Buffer.from(signature)
    return expected.length === received.length && timingSafeEqual(expected, received)
}

function parsed(rawBody: string): unknown {
    try {
        return JSON.parse(rawBody)
    }
    catch {
        return null
    }
}

const AFFECTED_SQL = `
    SELECT "login"."sourceId", "login"."platformId" FROM "vb_notion_login" "login"
    WHERE "login"."workspaceId" = $1 AND "login"."clientId" = $2 AND "login"."sourceId" IS NOT NULL AND (
        "login"."roots" @> jsonb_build_array(jsonb_build_object('id', $3::text))
        OR EXISTS (
            SELECT 1 FROM "vb_document" "document"
            WHERE "document"."sourceId" = "login"."sourceId" AND "document"."externalId" IN ($3::text, $4::text)
        )
    )
`
const SourceRows = z.array(z.object({ sourceId: z.string(), platformId: z.string() }))
const Hello = z.object({ verification_token: z.string().min(1).max(500) })
const NotionEventBody = z.object({
    id: z.string().min(1).max(100),
    type: z.string(),
    workspace_id: z.string(),
    entity: z.object({ id: z.uuid(), type: z.enum(['page', 'data_source', 'database']) }),
    data: z.object({ parent: z.object({ id: z.string(), type: z.string(), data_source_id: z.string().nullish() }).nullish() }).nullish(),
})
type NotionEventBody = z.infer<typeof NotionEventBody>

export const NotionEventsSetup = z.object({
    address: z.string(),
    code: z.string().nullable(),
    isLive: z.boolean(),
    lastEventAt: z.string().nullable(),
})
export type NotionEventsSetup = z.infer<typeof NotionEventsSetup>

type ReceiveParams = {
    appLoginId: string
    rawBody: string
    signature: string
}
