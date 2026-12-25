import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { isNil, tryCatch } from '@activepieces/core-utils'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { IsNull, Not } from 'typeorm'
import { z } from 'zod'
import { repoFactory } from '../../core/db/repo-factory'
import { distributedStore } from '../../database/redis-connections'
import { encryptUtils } from '../../helper/encryption'
import { VbAppLoginEntity } from '../app-logins/app-login.entity'
import { vbSlackLogins } from './slack-logins'
import { vbSlackQueue } from './slack-queue'
import { SLACK_ACTIONS, SLACK_HOST, VbSlackWorkspace } from './slack-types'

const appLoginRepo = repoFactory(VbAppLoginEntity)

export const vbSlackEvents = (log: FastifyBaseLogger) => ({
    async receiveEvent({ rawBody, timestamp, signature }: SignedRequest): Promise<Received> {
        const body = parsed(rawBody)
        const hello = Hello.safeParse(body)
        if (hello.success) {
            return { type: 'hello', challenge: hello.data.challenge }
        }
        const clientId = await signedBy({ rawBody, timestamp, signature })
        if (isNil(clientId)) {
            return { type: 'refused' }
        }
        const envelope = Envelope.safeParse(body)
        if (!envelope.success) {
            return { type: 'pass_on' }
        }
        const isNew = await once({ key: `event:${envelope.data.event_id}`, ttlSeconds: EVENT_MEMORY_S, work: () => this.takeEvent({ envelope: envelope.data, clientId }) })
        return { type: isNew ? 'pass_on' : 'repeated' }
    },
    async receiveButton({ rawBody, timestamp, signature }: SignedRequest): Promise<Received> {
        const clientId = await signedBy({ rawBody, timestamp, signature })
        if (isNil(clientId)) {
            return { type: 'refused' }
        }
        const press = ButtonPress.safeParse(parsed(new URLSearchParams(rawBody).get('payload') ?? ''))
        const [action] = press.data?.actions ?? []
        if (!press.success || isNil(action) || !OUR_ACTIONS.includes(action.action_id)) {
            const isNew = await once({ key: `button:${signature}`, ttlSeconds: MAX_AGE_S * 2, work: async () => undefined })
            return { type: isNew ? 'pass_on' : 'repeated' }
        }
        const isNew = await once({
            key: `button:${signature}`,
            ttlSeconds: MAX_AGE_S * 2,
            work: async () => {
                const workspace = await vbSlackLogins(log).workspaceAt({ clientId, slackTeamId: press.data.team.id })
                if (isNil(workspace) || action.action_id === SLACK_ACTIONS.open || isNil(action.value)) {
                    return
                }
                await vbSlackQueue(log).add({
                    type: 'decision',
                    workspaceId: workspace.id,
                    slackUserId: press.data.user.id,
                    channelId: press.data.channel.id,
                    threadTs: press.data.message?.thread_ts ?? null,
                    approvalId: action.value,
                    isApproved: action.action_id === SLACK_ACTIONS.approve,
                })
            },
        })
        return { type: isNew ? 'taken' : 'repeated' }
    },
    async takeEvent({ envelope, clientId }: { envelope: Envelope, clientId: string }): Promise<void> {
        const { event, team_id: slackTeamId } = envelope
        const logins = vbSlackLogins(log)
        if (event.type === 'app_uninstalled') {
            await logins.forget({ clientId, slackTeamId, slackUserIds: 'everyone' })
            return
        }
        if (event.type === 'tokens_revoked') {
            await logins.forget({ clientId, slackTeamId, slackUserIds: event.tokens?.oauth ?? [] })
            if ((event.tokens?.bot ?? []).length > 0) {
                await logins.forgetBot({ clientId, slackTeamId })
            }
            return
        }
        const isDirect = event.type === 'message' && event.channel_type === 'im'
        const isMention = event.type === 'app_mention' && event.channel?.startsWith('D') !== true
        if (!isDirect && !isMention) {
            return
        }
        const workspace = await logins.workspaceAt({ clientId, slackTeamId })
        if (isNil(workspace) || !isFromAPerson({ event, workspace }) || isNil(event.user) || isNil(event.channel) || isNil(event.ts)) {
            return
        }
        await vbSlackQueue(log).add({
            type: 'question',
            workspaceId: workspace.id,
            slackUserId: event.user,
            channelId: event.channel,
            isPrivate: isDirect,
            isSharedOutside: envelope.is_ext_shared_channel === true,
            text: (event.text ?? '').replaceAll(`<@${workspace.botUserId}>`, '').trim().slice(0, MAX_QUESTION),
            ts: event.ts,
            threadTs: event.thread_ts ?? null,
        })
    },
})

function isFromAPerson({ event, workspace }: { event: Envelope['event'], workspace: VbSlackWorkspace }): boolean {
    return isNil(event.bot_id) && event.user !== workspace.botUserId && (isNil(event.subtype) || event.subtype === 'file_share' || event.subtype === 'thread_broadcast')
}

async function signedBy({ rawBody, timestamp, signature }: SignedRequest): Promise<string | null> {
    const sentAt = Number(timestamp)
    if (!/^\d+$/.test(timestamp) || Math.abs(dayjs().unix() - sentAt) > MAX_AGE_S) {
        return null
    }
    const apps = await appLoginRepo().findBy({ tokenHost: SLACK_HOST, eventsKey: Not(IsNull()) })
    const received = Buffer.from(signature)
    for (const app of apps) {
        if (isNil(app.eventsKey)) {
            continue
        }
        const key = await encryptUtils.decryptString(app.eventsKey)
        const expected = Buffer.from(`v0=${createHmac('sha256', key).update(`v0:${timestamp}:${rawBody}`).digest('hex')}`)
        if (expected.length === received.length && timingSafeEqual(expected, received)) {
            await appLoginRepo().query('UPDATE "vb_app_login" SET "lastEventAt" = now() WHERE "id" = $1 AND ("lastEventAt" IS NULL OR "lastEventAt" < now() - interval \'1 minute\')', [app.id])
            return app.clientId
        }
    }
    return null
}

async function once({ key, ttlSeconds, work }: { key: string, ttlSeconds: number, work: () => Promise<void> }): Promise<boolean> {
    const storeKey = `vb:slack:seen:${createHash('sha256').update(key).digest('hex')}`
    if (!await distributedStore.putIfAbsent(storeKey, true, ttlSeconds)) {
        return false
    }
    const { error } = await tryCatch(work)
    if (!isNil(error)) {
        await distributedStore.delete(storeKey)
        throw error
    }
    return true
}

function parsed(text: string): unknown {
    try {
        return JSON.parse(text)
    }
    catch {
        return null
    }
}

const MAX_AGE_S = 5 * 60
const EVENT_MEMORY_S = 24 * 60 * 60
const MAX_QUESTION = 20_000
const OUR_ACTIONS = Object.values(SLACK_ACTIONS)
const Hello = z.object({ type: z.literal('url_verification'), challenge: z.string().min(1).max(500) })
const Envelope = z.object({
    type: z.literal('event_callback'),
    team_id: z.string(),
    event_id: z.string().min(1),
    is_ext_shared_channel: z.boolean().optional(),
    event: z.object({
        type: z.string(),
        subtype: z.string().optional(),
        channel_type: z.string().optional(),
        channel: z.unknown().transform((value) => typeof value === 'string' ? value : undefined),
        user: z.unknown().transform((value) => typeof value === 'string' ? value : undefined),
        bot_id: z.string().nullish(),
        text: z.string().nullish(),
        ts: z.string().optional(),
        thread_ts: z.string().optional(),
        tokens: z.object({ oauth: z.array(z.string()).nullish(), bot: z.array(z.string()).nullish() }).optional(),
    }),
})
type Envelope = z.infer<typeof Envelope>
const ButtonPress = z.object({
    type: z.literal('block_actions'),
    team: z.object({ id: z.string() }),
    user: z.object({ id: z.string() }),
    channel: z.object({ id: z.string() }),
    message: z.object({ thread_ts: z.string().optional() }).optional(),
    actions: z.array(z.object({ action_id: z.string(), value: z.string().optional() })),
})

type SignedRequest = { rawBody: string, timestamp: string, signature: string }
type Received = { type: 'hello', challenge: string } | { type: 'refused' | 'repeated' | 'taken' | 'pass_on' }
