import { createHmac, randomUUID } from 'node:crypto'
import { HttpAnswer, HttpRequest } from '../../src/app/vb/slack/slack-api'

export function fakeSlack(): FakeSlack {
    const calls: SlackCall[] = []
    const posts: SlackPost[] = []
    const codes = new Map<string, Grant>()
    const tokens = new Map<string, TokenOwner>()
    const refreshTokens = new Map<string, TokenOwner>()
    const messages: SlackMessage[] = []
    const names = new Map([['UADA', 'Ada'], ['UBEN', 'Ben'], ['UMAYA', 'Maya']])
    const state: State = { number: 0, brokenWith: null, isRotating: false, rateLimited: 0 }

    const newToken = (owner: TokenOwner): Record<string, unknown> => {
        const number = ++state.number
        tokens.set(`xox-${number}`, owner)
        refreshTokens.set(`xoxe-${number}`, owner)
        return { access_token: `xox-${number}`, ...(state.isRotating ? { refresh_token: `xoxe-${number}`, expires_in: 43_200 } : {}) }
    }
    const signIn = (params: Record<string, string>, headers: Record<string, string>): Record<string, unknown> => {
        if (headers.Authorization !== `Basic ${Buffer.from('our-slack:our-secret').toString('base64')}`) {
            return { ok: false, error: 'bad_client_secret' }
        }
        if (params.grant_type === 'refresh_token') {
            const owner = refreshTokens.get(params.refresh_token)
            refreshTokens.delete(params.refresh_token)
            return owner === undefined ? { ok: false, error: 'invalid_refresh_token' } : { ok: true, ...newToken(owner), team: { id: owner.teamId } }
        }
        const grant = codes.get(params.code)
        codes.delete(params.code)
        if (grant === undefined || !params.redirect_uri.endsWith('/slack/return')) {
            return { ok: false, error: 'invalid_code' }
        }
        const { teamId, userId, withBot, isEnterprise } = grant
        return {
            ok: true,
            app_id: 'A1',
            team: { id: teamId, name: `${teamId} workspace` },
            is_enterprise_install: isEnterprise,
            authed_user: { id: userId, scope: 'search:read.public', ...newToken({ teamId, userId }) },
            ...(withBot ? { ...newToken({ teamId, userId: BOT }), bot_user_id: BOT, token_type: 'bot' } : {}),
        }
    }
    const canSee = ({ message, userId }: { message: SlackMessage, userId: string }): boolean => message.channelType === 'public_channel' || message.members.includes(userId)
    const reply = (method: string, params: Record<string, string>, owner: TokenOwner): Record<string, unknown> => {
        switch (method) {
            case 'chat.postMessage':
            case 'chat.postEphemeral': {
                const ts = `1700000000.${String(++state.number).padStart(6, '0')}`
                posts.push({ ts, channel: params.channel, threadTs: params.thread_ts ?? null, onlyFor: method === 'chat.postEphemeral' ? params.user : null, text: params.text, blocks: params.blocks ?? '', versions: [params.blocks ?? ''] })
                return { ok: true, ts, message_ts: ts }
            }
            case 'chat.update': {
                const post = posts.find((candidate) => candidate.ts === params.ts && candidate.channel === params.channel)
                if (post === undefined) {
                    return { ok: false, error: 'message_not_found' }
                }
                Object.assign(post, { text: params.text, blocks: params.blocks, versions: [...post.versions, params.blocks] })
                return { ok: true, ts: post.ts }
            }
            case 'conversations.replies':
                return { ok: true, messages: messages.filter((message) => message.channelId === params.channel && message.threadTs === params.ts).map((message) => ({ ts: message.ts, user: message.userId, text: message.text })) }
            case 'users.info':
                return { ok: true, user: { id: params.user, name: 'x', profile: { display_name: names.get(params.user) ?? '' }, real_name: 'Real Name' } }
            case 'assistant.search.context': {
                if (owner.userId === BOT) {
                    return { ok: false, error: 'missing_scope' }
                }
                const types: unknown = JSON.parse(params.channel_types)
                const words = params.query.toLowerCase().split(/\W+/).filter((word) => word.length > 3)
                const found = messages.filter((message) => Array.isArray(types) && types.includes(message.channelType) && canSee({ message, userId: owner.userId }) && words.some((word) => message.text.toLowerCase().includes(word)))
                return {
                    ok: true,
                    results: {
                        messages: found.map((message) => ({
                            author_name: names.get(message.userId),
                            author_user_id: message.userId,
                            channel_id: message.channelId,
                            channel_name: message.channelName,
                            message_ts: message.ts,
                            content: message.text,
                            permalink: `https://acme.slack.com/archives/${message.channelId}/p${message.ts.replace('.', '')}`,
                            context_messages: { before: [], after: [] },
                        })),
                    },
                }
            }
            default:
                return { ok: false, error: 'unknown_method' }
        }
    }

    return {
        calls,
        posts,
        async answer({ method, headers, params }: HttpRequest): Promise<HttpAnswer> {
            const owner = tokens.get((headers.Authorization ?? '').replace('Bearer ', ''))
            calls.push({ method, params, as: owner?.userId ?? null })
            if (state.brokenWith !== null) {
                return { status: 200, body: { ok: false, error: state.brokenWith }, retryAfter: null }
            }
            if (state.rateLimited > 0) {
                state.rateLimited--
                return { status: 429, body: { ok: false, error: 'ratelimited' }, retryAfter: 1 }
            }
            if (method === 'oauth.v2.access') {
                return { status: 200, body: signIn(params, headers), retryAfter: null }
            }
            return { status: 200, body: owner === undefined ? { ok: false, error: 'invalid_auth' } : reply(method, params, owner), retryAfter: null }
        },
        allow({ teamId, userId, withBot, isEnterprise }) {
            const code = randomUUID()
            codes.set(code, { teamId, userId, withBot: withBot ?? false, isEnterprise: isEnterprise ?? false })
            return code
        },
        say(message) {
            const ts = `1690000000.${String(++state.number).padStart(6, '0')}`
            messages.push({ channelType: 'public_channel', members: [], threadTs: null, ...message, ts })
            return ts
        },
        breakWith(code) {
            state.brokenWith = code
        },
        rotateTokens() {
            state.isRotating = true
        },
        limitNext(count) {
            state.rateLimited = count
        },
        signOut(userId) {
            tokens.forEach((owner, token) => owner.userId === userId && tokens.delete(token))
        },
    }
}

export function signSlack({ rawBody, secret, timestamp }: { rawBody: string, secret: string, timestamp: number }): string {
    return `v0=${createHmac('sha256', secret).update(`v0:${timestamp}:${rawBody}`).digest('hex')}`
}

export const BOT = 'UBOT'

type SlackMessage = { channelId: string, channelName: string, channelType: string, members: string[], userId: string, text: string, threadTs: string | null, ts: string }
type TokenOwner = { teamId: string, userId: string }
type Grant = TokenOwner & { withBot: boolean, isEnterprise: boolean }
type State = { number: number, brokenWith: string | null, isRotating: boolean, rateLimited: number }
type SlackCall = { method: string, params: Record<string, string>, as: string | null }
export type SlackPost = { ts: string, channel: string, threadTs: string | null, onlyFor: string | null, text: string, blocks: string, versions: string[] }
export type FakeSlack = {
    calls: SlackCall[]
    posts: SlackPost[]
    answer: (request: HttpRequest) => Promise<HttpAnswer>
    allow: (grant: TokenOwner & { withBot?: boolean, isEnterprise?: boolean }) => string
    say: (message: Pick<SlackMessage, 'channelId' | 'channelName' | 'userId' | 'text'> & Partial<SlackMessage>) => string
    breakWith: (code: string | null) => void
    rotateTokens: () => void
    limitNext: (count: number) => void
    signOut: (userId: string) => void
}
