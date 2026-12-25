import { isNil, tryCatch } from '@activepieces/core-utils'
import { safeHttp } from '@activepieces/server-utils'
import { z } from 'zod'
import { SLACK_HOST } from './slack-types'

export const slackHttp = {
    async send({ method, headers, params }: HttpRequest): Promise<HttpAnswer> {
        const response = await safeHttp.axios.request<unknown>({
            url: `https://${SLACK_HOST}/api/${method}`,
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' },
            data: new URLSearchParams(params).toString(),
            maxRedirects: 0,
            maxContentLength: MAX_BYTES,
            timeout: TIMEOUT_MS,
            signal: AbortSignal.timeout(TIMEOUT_MS),
            validateStatus: () => true,
        })
        return { status: response.status, body: response.data, retryAfter: Number(response.headers['retry-after']) || null }
    },
}

export const slackApi = ({ token }: { token: string }) => {
    async function call({ method, input, attempt = 0 }: { method: string, input: Record<string, unknown>, attempt?: number }): Promise<unknown> {
        const { data: answer } = await tryCatch(() => slackHttp.send({ method, headers: { Authorization: `Bearer ${token}` }, params: asForm(input) }))
        if (answer?.status === 429 && attempt < MAX_WAITS && (answer.retryAfter ?? 1) <= MAX_WAIT_S) {
            await new Promise((resolve) => setTimeout(resolve, (answer.retryAfter ?? 1) * 1000))
            return call({ method, input, attempt: attempt + 1 })
        }
        const outcome = Outcome.safeParse(answer?.body)
        if (isNil(answer) || !outcome.success) {
            throw new SlackProblem(answer?.status === 429 ? 'ratelimited' : 'unreachable')
        }
        if (!outcome.data.ok) {
            throw new SlackProblem(outcome.data.error ?? 'unknown')
        }
        return answer.body
    }

    return {
        async post({ channelId, threadTs, text, blocks }: PostParams): Promise<string> {
            const body = await call({ method: 'chat.postMessage', input: { channel: channelId, thread_ts: threadTs, text, blocks, unfurl_links: false, unfurl_media: false } })
            return Posted.parse(body).ts
        },
        async update({ channelId, ts, text, blocks }: { channelId: string, ts: string, text: string, blocks: SlackBlock[] }): Promise<void> {
            await call({ method: 'chat.update', input: { channel: channelId, ts, text, blocks } })
        },
        async whisper({ slackUserId, channelId, threadTs, text, blocks }: PostParams & { slackUserId: string }): Promise<void> {
            await call({ method: 'chat.postEphemeral', input: { channel: channelId, user: slackUserId, thread_ts: threadTs, text, blocks } })
        },
        async replies({ channelId, threadTs, limit }: { channelId: string, threadTs: string, limit: number }): Promise<SlackReply[]> {
            return Replies.parse(await call({ method: 'conversations.replies', input: { channel: channelId, ts: threadTs, limit } })).messages
        },
        async nameOf(slackUserId: string): Promise<string | null> {
            const { user } = UserInfo.parse(await call({ method: 'users.info', input: { user: slackUserId } }))
            return [user.profile?.display_name, user.real_name, user.name].find((name) => !isNil(name) && name.length > 0) ?? null
        },
        async search({ query, onlyPublic, after, limit }: SearchParams): Promise<SlackFoundMessage[]> {
            const body = await call({
                method: 'assistant.search.context',
                input: {
                    query,
                    limit,
                    after,
                    content_types: ['messages'],
                    channel_types: onlyPublic ? ['public_channel'] : ['public_channel', 'private_channel', 'mpim', 'im'],
                    include_context_messages: true,
                },
            })
            return Found.parse(body).results.messages
        },
    }
}

export class SlackProblem extends Error {
    constructor(readonly code: string) {
        super(code)
        this.name = 'SlackProblem'
    }
    get isSignedOut(): boolean {
        return SIGNED_OUT.includes(this.code)
    }
}

function asForm(input: Record<string, unknown>): Record<string, string> {
    return Object.fromEntries(Object.entries(input).flatMap(([name, value]) => {
        if (isNil(value)) {
            return []
        }
        return [[name, typeof value === 'string' ? value : JSON.stringify(value)]]
    }))
}

const SIGNED_OUT = ['invalid_auth', 'token_revoked', 'token_expired', 'account_inactive', 'not_authed']
const MAX_BYTES = 5 * 1024 * 1024
const TIMEOUT_MS = 20 * 1000
const MAX_WAITS = 2
const MAX_WAIT_S = 10
const Outcome = z.object({ ok: z.boolean(), error: z.string().optional() })
const Posted = z.object({ ts: z.string() })
const SlackReply = z.object({ ts: z.string(), user: z.string().optional(), text: z.string().default('') })
export type SlackReply = z.infer<typeof SlackReply>
const Replies = z.object({ messages: z.array(SlackReply).default([]) })
const UserInfo = z.object({
    user: z.object({
        name: z.string().optional(),
        real_name: z.string().optional(),
        profile: z.object({ display_name: z.string().optional() }).optional(),
    }),
})
const Nearby = z.array(z.object({ text: z.string().default(''), author_name: z.string().nullish() })).default([])
const SlackFoundMessage = z.object({
    author_name: z.string().nullish(),
    channel_id: z.string().nullish(),
    channel_name: z.string().nullish(),
    message_ts: z.string().nullish(),
    content: z.string().default(''),
    permalink: z.string().nullish(),
    context_messages: z.object({ before: Nearby, after: Nearby }).nullish(),
})
export type SlackFoundMessage = z.infer<typeof SlackFoundMessage>
const Found = z.object({ results: z.object({ messages: z.array(SlackFoundMessage).default([]) }).default({ messages: [] }) })

export type SlackBlock = Record<string, unknown> & { type: string }
export type HttpRequest = { method: string, headers: Record<string, string>, params: Record<string, string> }
export type HttpAnswer = { status: number, body: unknown, retryAfter: number | null }
export type SlackApi = ReturnType<typeof slackApi>
type PostParams = { channelId: string, threadTs: string | null, text: string, blocks?: SlackBlock[] }
type SearchParams = { query: string, onlyPublic: boolean, after: number | undefined, limit: number }
