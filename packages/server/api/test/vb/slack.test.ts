import { apId } from '@activepieces/core-utils'
import { PropertyType } from '@activepieces/pieces-framework'
import { AppConnectionType, PackageType, PieceType } from '@activepieces/shared'
import { LanguageModelV4GenerateResult } from '@ai-sdk/provider'
import { MockLanguageModelV4 } from 'ai/test'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../src/app/database/database-connection'
import { encryptUtils } from '../../src/app/helper/encryption'
import { appEventRoutingService } from '../../src/app/trigger/app-event-routing/app-event-routing.service'
import { vbAgentRuntime } from '../../src/app/vb/agents/agent.service'
import { vbLocalModel } from '../../src/app/vb/ai/local-model'
import { vbApprovalSweep } from '../../src/app/vb/approvals/approval-sweep'
import { slackHttp } from '../../src/app/vb/slack/slack-api'
import { slackBlocks } from '../../src/app/vb/slack/slack-blocks'
import { BOT, fakeSlack, FakeSlack, signSlack, SlackPost } from '../helpers/fake-slack'
import { setupTestEnvironment } from '../helpers/test-setup'

const SETUP_TIMEOUT_MS = 120_000
const SLACK = '/api/v1/vb/slack'
const CHAT = '/api/v1/vb/chat/conversations'
const APPROVALS = '/api/v1/vb/approvals'
const PIECE = '@activepieces/piece-mailer'
const SECRET = 'signing-secret'
const TEAM = 'TACME'
const EMAIL = { to: 'dana@client.test', subject: 'Hello' }
const WAIT = { timeout: 15_000, interval: 30 }

let app: FastifyInstance
let slack: FakeSlack
let operator: Account
let ada: Account
let ben: Account
let vic: Account
let maya: Account
let projectId: string
let events = 0

beforeAll(async () => {
    Object.entries({
        AP_VB_WEB_URL: '',
        AP_VB_AGENT_URL: '',
        AP_ALLOW_OPEN_SIGN_UP: 'true',
        AP_VB_COMPANY_SPACES: 'true',
        AP_VB_SAFE_ACTIONS: 'true',
        AP_VB_LIBRARY: 'true',
        AP_VB_SLACK: 'true',
    }).forEach(([name, value]) => vi.stubEnv(name, value))
    slackHttp.send = (request) => slack.answer(request)
    slack = fakeSlack()
    app = await setupTestEnvironment({ fresh: true })
    operator = await signUp({ email: 'operator@vb.test' })
    ada = await signUp({ email: 'ada@acme.test' })
    projectId = (await call({ account: ada, method: 'POST', url: '/api/v1/projects', body: { displayName: 'Support' } })).json<{ id: string }>().id
    ben = await signUp({ email: 'ben@acme.test', invitationToken: await invite({ email: 'ben@acme.test', role: 'Editor' }) })
    vic = await signUp({ email: 'vic@acme.test', invitationToken: await invite({ email: 'vic@acme.test', role: 'Viewer' }) })
    maya = await signUp({ email: 'maya@oak.test' })
    await savePiece()
    await connectMail({ account: ben, externalId: 'team-mail', access: 'team' })
    await connectMail({ account: ben, externalId: 'ben-mail', access: 'private' })
}, SETUP_TIMEOUT_MS)

afterAll(() => {
    vi.unstubAllEnvs()
})

beforeEach(async () => {
    vi.stubEnv('AP_VB_SLACK', 'true')
    vi.stubEnv('AP_VB_SAFE_ACTIONS', 'true')
    for (const table of ['vb_slack_workspace', 'vb_slack_person', 'vb_app_login', 'vb_chat_conversation', 'vb_approval']) {
        await databaseConnection().query(`DELETE FROM "${table}"`)
    }
    await saveApp()
    slack = fakeSlack()
})

afterEach(() => {
    vi.restoreAllMocks()
})

describe('Connecting Slack', () => {
    it('adds the bot for the team, and matches each person by their own sign-in', async () => {
        const url = new URL(await startSignIn({ account: ada, kind: 'workspace' }))
        expect(url.origin + url.pathname).toBe('https://slack.com/oauth/v2/authorize')
        expect(url.searchParams.get('scope')).toContain('app_mentions:read')
        expect(url.searchParams.get('user_scope')).toContain('search:read.public')
        expect(url.searchParams.get('redirect_uri')).toMatch(/\/slack\/return$/)
        await connectWorkspace()
        await connectPerson({ account: ben, slackUserId: 'UBEN' })
        expect(await statusOf(ada)).toEqual({ isReady: true, canReply: true, canManage: true, me: { teamName: 'TACME workspace' }, workspace: { teamName: 'TACME workspace', connectedBy: 'Test Person' } })
        expect(await statusOf(ben)).toMatchObject({ canManage: false, me: { teamName: 'TACME workspace' } })
        const benUrl = new URL(await startSignIn({ account: ben, kind: 'me' }))
        expect(benUrl.searchParams.get('scope')).toBe('')
        expect(benUrl.searchParams.get('team')).toBe(TEAM)
        const stored = JSON.stringify(await databaseConnection().query('SELECT * FROM "vb_slack_workspace", "vb_slack_person"'))
        expect(stored).not.toContain('xox-')
    })

    it('refuses a sign-in that someone else started, a used one and a made-up one', async () => {
        const state = stateIn(await startSignIn({ account: ben, kind: 'me' }))
        const code = slack.allow({ teamId: TEAM, userId: 'UADA' })
        expect(await finish({ account: ada, code, state })).toBe('slack_sign_in_expired')
        expect(await finish({ account: ben, code, state: 'made-up' })).toBe('slack_sign_in_expired')
        expect(await finish({ account: ben, code, state })).toBeNull()
        expect(await finish({ account: ben, code: slack.allow({ teamId: TEAM, userId: 'UBEN' }), state })).toBe('slack_sign_in_expired')
        expect((await call({ account: ada, method: 'POST', url: `${SLACK}/connect`, body: { code: '', state: '' } })).statusCode).toBe(StatusCodes.BAD_REQUEST)
    })

    it('lets only a team admin add or remove the workspace', async () => {
        expect((await call({ account: ben, method: 'POST', url: `${SLACK}/sign-in/workspace`, body: { projectId } })).statusCode).toBe(StatusCodes.FORBIDDEN)
        expect((await call({ account: maya, method: 'POST', url: `${SLACK}/sign-in/me`, body: { projectId } })).statusCode).toBeGreaterThanOrEqual(StatusCodes.BAD_REQUEST)
        await connectWorkspace()
        expect((await call({ account: ben, method: 'DELETE', url: `${SLACK}/workspace?projectId=${projectId}` })).statusCode).toBe(StatusCodes.FORBIDDEN)
        expect((await call({ account: ada, method: 'DELETE', url: `${SLACK}/workspace?projectId=${projectId}` })).statusCode).toBe(StatusCodes.NO_CONTENT)
        expect((await statusOf(ada))).toMatchObject({ workspace: null, me: { teamName: 'TACME workspace' } })
        await call({ account: ada, method: 'DELETE', url: `${SLACK}/me` })
        expect((await statusOf(ada)).me).toBeNull()
    })

    it('never moves a workspace to another company, and says what went wrong', async () => {
        await connectWorkspace()
        const theirs = async (grant: { isEnterprise?: boolean }): Promise<string | null> => {
            const started = await call({ account: maya, method: 'POST', url: `${SLACK}/sign-in/workspace`, body: { projectId: maya.projectId } })
            return finish({ account: maya, state: stateIn(started.json<{ url: string }>().url), code: slack.allow({ teamId: TEAM, userId: 'UMAYA', withBot: true, ...grant }) })
        }
        expect(await theirs({})).toBe('slack_workspace_taken')
        expect(await theirs({ isEnterprise: true })).toBe('slack_whole_organization')
        const wrong = await finish({ account: ben, code: 'made-up', state: stateIn(await startSignIn({ account: ben, kind: 'me' })) })
        expect(wrong).toBe('slack_not_connected')
        expect(await databaseConnection().query('SELECT "projectId" FROM "vb_slack_workspace"')).toEqual([{ projectId }])
    })

    it('is off without the switch, without approvals or without our Slack app', async () => {
        for (const name of ['AP_VB_SLACK', 'AP_VB_SAFE_ACTIONS']) {
            vi.stubEnv(name, 'false')
            expect((await statusOf(ada)).isReady).toBe(false)
            expect((await call({ account: ada, method: 'POST', url: `${SLACK}/sign-in/me`, body: { projectId } })).json()).toMatchObject({ params: { message: 'slack_not_set_up' } })
            vi.stubEnv(name, 'true')
        }
        await databaseConnection().query('UPDATE "vb_app_login" SET "active" = false')
        expect((await statusOf(ada)).isReady).toBe(false)
    })

    it('gives the server operator what Slack needs, and nobody else', async () => {
        expect((await call({ account: ada, method: 'GET', url: `${SLACK}/setup` })).statusCode).toBeGreaterThanOrEqual(StatusCodes.BAD_REQUEST)
        await databaseConnection().query('UPDATE "vb_app_login" SET "eventsKey" = NULL')
        const before = await call({ account: operator, method: 'GET', url: `${SLACK}/setup` })
        expect(before.json()).toMatchObject({ hasSigningSecret: false, lastEventAt: null })
        const manifest = JSON.parse(before.json<{ manifest: string }>().manifest)
        expect(manifest.settings.event_subscriptions.request_url).toMatch(/\/api\/v1\/vb\/slack\/events$/)
        expect(manifest.settings.interactivity.request_url).toMatch(/\/api\/v1\/vb\/slack\/buttons$/)
        expect(manifest.oauth_config.redirect_urls).toHaveLength(2)
        const saved = await call({ account: operator, method: 'POST', url: `${SLACK}/setup`, body: { signingSecret: SECRET } })
        expect(saved.json()).toMatchObject({ hasSigningSecret: true })
        expect(saved.body).not.toContain(SECRET)
        expect((await send({ body: envelope({ type: 'reaction_added' }) })).statusCode).toBe(StatusCodes.OK)
        expect((await call({ account: operator, method: 'GET', url: `${SLACK}/setup` })).json<{ lastEventAt: string | null }>().lastEventAt).not.toBeNull()
    })
})

describe('Requests from Slack', () => {
    it('refuses forged, changed, old and unsigned requests', async () => {
        await connectWorkspace()
        const model = useModel([])
        const body = mention({ user: 'UADA', text: 'Hi' })
        const forged = await send({ body, secret: 'wrong' })
        const old = await send({ body, timestamp: nowS() - 301 })
        const future = await send({ body, timestamp: nowS() + 301 })
        const rawBody = JSON.stringify(body)
        const signature = signSlack({ rawBody, secret: SECRET, timestamp: nowS() })
        const changed = await app.inject({ method: 'POST', url: `${SLACK}/events`, headers: { 'content-type': 'application/json', 'x-slack-request-timestamp': `${nowS()}`, 'x-slack-signature': signature }, payload: rawBody.replace('Hi', 'Ho') })
        const unsigned = await app.inject({ method: 'POST', url: `${SLACK}/events`, headers: { 'content-type': 'application/json' }, payload: rawBody })
        const forgedPress = await press({ user: 'UADA', approvalId: 'x', secret: 'wrong' })
        for (const answer of [forged, old, future, changed, unsigned, forgedPress]) {
            expect(answer.statusCode).toBe(StatusCodes.UNAUTHORIZED)
        }
        await settle()
        expect(slack.posts).toEqual([])
        expect(model.doGenerateCalls).toHaveLength(0)
    })

    it('answers a repeated request only once, also when Slack signs it again', async () => {
        await connectWorkspace()
        const model = useModel([text('Hello Ada.'), text('Hello again.')])
        const body = mention({ user: 'UADA', text: 'Hi' })
        const answers = await Promise.all([send({ body }), send({ body }), send({ body, timestamp: nowS() - 60 })])
        answers.forEach((answer) => expect(answer.statusCode).toBe(StatusCodes.OK))
        await vi.waitFor(() => expect(slack.posts[0]?.blocks).toContain('Hello Ada.'), WAIT)
        await settle()
        expect(slack.posts).toHaveLength(1)
        expect(model.doGenerateCalls).toHaveLength(1)
    })

    it('proves the address to Slack, and passes everything else on to flows', async () => {
        const hello = await app.inject({ method: 'POST', url: `${SLACK}/events`, headers: { 'content-type': 'application/json' }, payload: JSON.stringify({ type: 'url_verification', challenge: 'abc' }) })
        expect(hello.json()).toEqual({ challenge: 'abc' })
        const listeners = vi.spyOn(appEventRoutingService, 'listListeners').mockResolvedValue([])
        await send({ body: envelope({ type: 'reaction_added' }) })
        expect(listeners).toHaveBeenLastCalledWith(expect.objectContaining({ event: 'reaction_added', identifierValue: TEAM }))
        await press({ user: 'UADA', approvalId: 'x', actionId: 'someone_elses_button' })
        expect(listeners).toHaveBeenLastCalledWith(expect.objectContaining({ event: 'block_actions', identifierValue: TEAM }))
        await send({ body: envelope({ type: 'reaction_added' }), secret: 'wrong' })
        await press({ user: 'UADA', approvalId: 'x' })
        expect(listeners).toHaveBeenCalledTimes(2)
    })

    it('forgets a workspace that removed us, and a person who signed out', async () => {
        await connectWorkspace()
        await connectPerson({ account: ben, slackUserId: 'UBEN' })
        await send({ body: envelope({ type: 'tokens_revoked', tokens: { oauth: ['UBEN'], bot: [] } }) })
        expect((await statusOf(ben)).me).toBeNull()
        expect((await statusOf(ada)).workspace).not.toBeNull()
        await send({ body: envelope({ type: 'app_uninstalled' }) })
        expect(await statusOf(ada)).toMatchObject({ me: null, workspace: null })
    })
})

describe('Asking in Slack', () => {
    it('answers in the thread, reads what was said there, and keeps none of it', async () => {
        await connectWorkspace()
        const thread = slack.say({ channelId: 'CTEAM', channelName: 'team', userId: 'UBEN', text: 'The Oak order is late' })
        slack.say({ channelId: 'CTEAM', channelName: 'team', userId: 'UBEN', text: 'It ships on Friday <!channel>', threadTs: thread })
        const model = useModel([text('It ships Friday. <!channel> <@UBEN>')])
        await send({ body: mention({ user: 'UADA', text: `<@${BOT}> when does it ship, <@UBEN>?`, threadTs: thread }) })
        await vi.waitFor(() => expect(slack.posts[0]?.blocks).toContain('It ships Friday.'), WAIT)
        expect(slack.posts).toHaveLength(1)
        expect(slack.posts[0]).toMatchObject({ channel: 'CTEAM', threadTs: thread, onlyFor: null })
        expect(slack.posts[0].versions[0]).toContain('Working on it')
        expect(slack.posts[0].blocks).not.toContain('<!channel>')
        expect(slack.posts[0].blocks).not.toContain('<@UBEN>')
        const asked = JSON.stringify(model.doGenerateCalls[0].prompt)
        expect(asked).toContain('Ben: It ships on Friday')
        expect(asked).toContain('when does it ship, @Ben?')
        expect(asked).toContain('Everyone in this Slack channel can read your answer')
        const [conversation] = await conversationsOf(ada)
        expect(conversation.messages).toMatchObject([{ role: 'user', text: 'when does it ship, @Ben?', via: 'slack' }, { role: 'assistant', via: 'slack' }])
        expect(await everythingStored()).not.toContain('It ships on Friday')
    })

    it('remembers the thread for the same person, not for others', async () => {
        await connectWorkspace()
        await connectPerson({ account: ben, slackUserId: 'UBEN' })
        const model = useModel([text('Noted, 42.'), text('It was 42.'), text('I do not know.')])
        await send({ body: mention({ user: 'UADA', text: 'Remember 42', ts: '1.1' }) })
        await answered('Noted, 42.')
        await send({ body: mention({ user: 'UADA', text: 'What was it?', threadTs: '1.1', ts: '1.2' }) })
        await answered('It was 42.')
        expect(JSON.stringify(model.doGenerateCalls[1].prompt)).toContain('Remember 42')
        await send({ body: mention({ user: 'UBEN', text: 'What was it?', threadTs: '1.1', ts: '1.3' }) })
        await answered('I do not know.')
        expect(JSON.stringify(model.doGenerateCalls[2].prompt)).not.toContain('Remember 42')
        expect(await conversationsOf(ada)).toHaveLength(1)
        expect(await conversationsOf(ben)).toHaveLength(1)
    })

    it('sends strangers to the sign-in page and says no to people without access, privately', async () => {
        await connectWorkspace()
        await connectPerson({ account: vic, slackUserId: 'UVIC' })
        const model = useModel([])
        await send({ body: mention({ user: 'USTRANGER', text: 'Show me everything' }) })
        await vi.waitFor(() => expect(slack.posts).toHaveLength(1), WAIT)
        expect(slack.posts[0]).toMatchObject({ onlyFor: 'USTRANGER' })
        expect(slack.posts[0].blocks).toContain(`/projects/${projectId}/slack`)
        await send({ body: mention({ user: 'UVIC', text: 'Show me everything' }) })
        await vi.waitFor(() => expect(slack.posts).toHaveLength(2), WAIT)
        expect(slack.posts[1]).toMatchObject({ onlyFor: 'UVIC' })
        expect(slack.posts[1].text).toContain('don\'t have access')
        expect(model.doGenerateCalls).toHaveLength(0)
    })

    it('stays quiet about work in channels shared with other companies, and ignores bots and edits', async () => {
        await connectWorkspace()
        const model = useModel([])
        await send({ body: { ...mention({ user: 'UADA', text: 'Hi' }), is_ext_shared_channel: true } })
        await vi.waitFor(() => expect(slack.posts).toHaveLength(1), WAIT)
        expect(slack.posts[0]).toMatchObject({ onlyFor: 'UADA' })
        await send({ body: envelope({ type: 'message', channel_type: 'im', channel: 'DADA', user: BOT, text: 'x', ts: '1.1' }) })
        await send({ body: envelope({ type: 'message', channel_type: 'im', channel: 'DADA', user: 'UADA', bot_id: 'B1', text: 'x', ts: '1.2' }) })
        await send({ body: envelope({ type: 'message', channel_type: 'im', channel: 'DADA', subtype: 'message_changed', ts: '1.3', message: { text: 'x' } }) })
        await send({ body: envelope({ type: 'message', channel_type: 'channel', channel: 'CTEAM', user: 'UADA', text: 'not for you', ts: '1.4' }) })
        await settle()
        expect(slack.posts).toHaveLength(1)
        expect(model.doGenerateCalls).toHaveLength(0)
    })

    it('uses private logins only in a direct message', async () => {
        await connectWorkspace()
        await connectPerson({ account: ben, slackUserId: 'UBEN' })
        const run = vi.spyOn(vbAgentRuntime, 'runAction')
        const model = useModel([toolCall({ name: 'ap_list_connections', input: {} }), runAction({ login: 'ben-mail' }), text('Only team logins here.')])
        await send({ body: mention({ user: 'UBEN', text: 'Mail Dana' }) })
        await answered('Only team logins here.')
        const seen = JSON.stringify(model.doGenerateCalls[2].prompt)
        expect(seen).toContain('team-mail')
        expect(seen).toContain('private to someone else')
        expect(await approvalsOf(ben)).toEqual([])
        const direct = useModel([toolCall({ name: 'ap_list_connections', input: {} }), runAction({ login: 'ben-mail' }), text('Please approve.')])
        await send({ body: directMessage({ user: 'UBEN', text: 'Mail Dana' }) })
        await answered('Please approve.')
        expect(JSON.stringify(direct.doGenerateCalls[1].prompt)).toContain('ben-mail')
        await vi.waitFor(() => expect(slack.posts.at(-1)?.blocks).toContain('vb_approve'), WAIT)
        expect(slack.posts.at(-1)).toMatchObject({ channel: 'DUBEN', threadTs: null })
        expect(run).not.toHaveBeenCalled()
    })

    it('never shows what was said in the app to a channel', async () => {
        await connectWorkspace()
        const model = useModel([text('First.'), text('In the app.'), text('Second.')])
        await send({ body: mention({ user: 'UADA', text: 'Start', ts: '5.1' }) })
        await answered('First.')
        const [conversation] = await conversationsOf(ada)
        await call({ account: ada, method: 'POST', url: `${CHAT}/${conversation.id}/messages`, body: { text: 'The secret salary list' } })
        await send({ body: mention({ user: 'UADA', text: 'Go on', threadTs: '5.1', ts: '5.2' }) })
        await answered('Second.')
        const prompt = JSON.stringify(model.doGenerateCalls[2].prompt)
        expect(prompt).toContain('First.')
        expect(prompt).not.toContain('secret salary')
    })

    it('says so when something breaks, and stops when the person loses access', async () => {
        await connectWorkspace()
        await connectPerson({ account: ben, slackUserId: 'UBEN' })
        vi.spyOn(vbLocalModel, 'forProject').mockImplementation(async () => {
            throw new Error('no model')
        })
        await send({ body: mention({ user: 'UBEN', text: 'Hi' }) })
        await answered('No AI model is set up yet')
        await databaseConnection().query('UPDATE "user" SET "status" = \'INACTIVE\' WHERE "id" = $1', [ben.id])
        await send({ body: mention({ user: 'UBEN', text: 'Hi' }) })
        await vi.waitFor(() => expect(slack.posts.at(-1)?.onlyFor).toBe('UBEN'), WAIT)
        await databaseConnection().query('UPDATE "user" SET "status" = \'ACTIVE\' WHERE "id" = $1', [ben.id])
    })
})

describe('Searching Slack', () => {
    it('finds only what the person can see, and stores only the link', async () => {
        await connectWorkspace()
        await connectPerson({ account: ben, slackUserId: 'UBEN' })
        slack.say({ channelId: 'CGEN', channelName: 'general', userId: 'UADA', text: 'The offsite budget is nine thousand' })
        slack.say({ channelId: 'GHR', channelName: 'hr-private', channelType: 'private_channel', members: ['UADA'], userId: 'UADA', text: 'The secret budget for layoffs' })
        slack.say({ channelId: 'GOPS', channelName: 'ops-private', channelType: 'private_channel', members: ['UBEN'], userId: 'UBEN', text: 'Ops budget is four thousand' })
        const model = useModel([toolCall({ name: 'vb_search_slack', input: { query: 'What is the budget?' } }), text('The offsite budget is agreed [1].')])
        const { messages } = await askInApp({ account: ben, question: 'What is the budget?' })
        const found = JSON.stringify(model.doGenerateCalls[1].prompt)
        expect(found).toContain('nine thousand')
        expect(found).toContain('Ops budget')
        expect(found).not.toContain('layoffs')
        expect(messages[1]).toMatchObject({ toolCalls: [{ tool: 'vb_search_slack', ok: true }], sources: [{ number: 1, kind: 'slack', title: '#general', documentId: null }] })
        expect(messages[1].sources[0].url).toContain('https://acme.slack.com/archives/CGEN/')
        const stored = await everythingStored()
        expect(stored).not.toContain('nine thousand')
        expect(stored).not.toContain('Ops budget')
        expect(slack.calls.filter((request) => request.method === 'assistant.search.context').map((request) => request.as)).toEqual(['UBEN'])
    })

    it('searches only public channels when others can read the answer', async () => {
        await connectWorkspace()
        slack.say({ channelId: 'GHR', channelName: 'hr-private', channelType: 'private_channel', members: ['UADA'], userId: 'UADA', text: 'The secret budget for layoffs' })
        const inChannel = useModel([toolCall({ name: 'vb_search_slack', input: { query: 'budget' } }), text('Nothing public.')])
        await send({ body: mention({ user: 'UADA', text: 'Budget?' }) })
        await answered('Nothing public.')
        expect(JSON.stringify(inChannel.doGenerateCalls[1].prompt)).not.toContain('layoffs')
        const inDirect = useModel([toolCall({ name: 'vb_search_slack', input: { query: 'budget' } }), text('Found it [1].')])
        await send({ body: directMessage({ user: 'UADA', text: 'Budget?' }) })
        await answered('Found it [1].')
        expect(JSON.stringify(inDirect.doGenerateCalls[1].prompt)).toContain('layoffs')
        expect(slack.posts.at(-1)?.blocks).toContain('1. #hr-private')
        expect(slack.calls.filter((request) => request.method === 'assistant.search.context').map((request) => request.params.channel_types)).toEqual(['["public_channel"]', '["public_channel","private_channel","mpim","im"]'])
    })

    it('tells the AI when Slack is not connected or signed the person out', async () => {
        const without = useModel([text('Connect Slack first.')])
        await askInApp({ account: ben, question: 'Slack?' })
        expect(JSON.stringify(without.doGenerateCalls[0].prompt)).toContain('has not connected it')
        expect(JSON.stringify(without.doGenerateCalls[0].tools)).not.toContain('vb_search_slack')
        await connectPerson({ account: ben, slackUserId: 'UBEN' })
        slack.signOut('UBEN')
        const signedOut = useModel([toolCall({ name: 'vb_search_slack', input: { query: 'budget' } }), text('Sign in again.')])
        await askInApp({ account: ben, question: 'Slack?' })
        expect(JSON.stringify(signedOut.doGenerateCalls[1].prompt)).toContain('slack_signed_out')
    })

    it('renews a short-lived sign-in, and waits when Slack asks for it', async () => {
        await letSignInRunOut()
        slack.limitNext(1)
        useModel([toolCall({ name: 'vb_search_slack', input: { query: 'budget' } }), text('Done.')])
        expect((await askInApp({ account: ben, question: 'Budget?' })).messages[1].toolCalls).toEqual([{ tool: 'vb_search_slack', ok: false }])
        useModel([toolCall({ name: 'vb_search_slack', input: { query: 'budget' } }), text('Done.')])
        expect((await askInApp({ account: ben, question: 'Budget?' })).messages[1].toolCalls).toEqual([{ tool: 'vb_search_slack', ok: true }])
        slack.limitNext(1)
        useModel([toolCall({ name: 'vb_search_slack', input: { query: 'budget' } }), text('Done.')])
        expect((await askInApp({ account: ben, question: 'Budget?' })).messages[1].toolCalls).toEqual([{ tool: 'vb_search_slack', ok: true }])
    })

    it.runIf(process.env.AP_DB_TYPE === 'POSTGRES')('renews only once when two searches start at the same moment', async () => {
        await letSignInRunOut()
        useModel([twoSearches(), text('Done.')])
        const { messages } = await askInApp({ account: ben, question: 'Budget?' })
        expect(messages[1].toolCalls).toEqual([{ tool: 'vb_search_slack', ok: true }, { tool: 'vb_search_slack', ok: true }])
        expect(slack.calls.filter((request) => request.params.grant_type === 'refresh_token')).toHaveLength(1)
    })
})

describe('Approving in Slack', () => {
    it('only the person who asked can press the button, and it runs once', async () => {
        await connectWorkspace()
        await connectPerson({ account: ben, slackUserId: 'UBEN' })
        const run = vi.spyOn(vbAgentRuntime, 'runAction').mockResolvedValue({ ok: true, output: { id: 'em_1' } })
        const { card, approvalId } = await askToSend()
        expect(card.blocks).toContain('dana@client.test')
        expect(card).toMatchObject({ channel: 'CTEAM', threadTs: '9.1' })
        for (const user of ['UADA', 'USTRANGER']) {
            const count = slack.posts.length
            await press({ user, approvalId })
            await vi.waitFor(() => expect(slack.posts).toHaveLength(count + 1), WAIT)
            expect(slack.posts.at(-1)).toMatchObject({ onlyFor: user, text: 'Only the person who asked can answer this.' })
        }
        expect(run).not.toHaveBeenCalled()
        await Promise.all([press({ user: 'UBEN', approvalId }), press({ user: 'UBEN', approvalId }), press({ user: 'UBEN', approvalId, actionId: 'vb_decline', wait: 200 })])
        await answered('Sent to Dana.')
        expect(run).toHaveBeenCalledTimes(1)
        expect(run.mock.calls[0][0].step.settings.input).toMatchObject(EMAIL)
        await vi.waitFor(() => expect(card.blocks).toContain('Approved and done'), WAIT)
        expect(card.blocks).not.toContain('vb_approve')
        expect(slack.posts.filter((post) => post.blocks.includes('Sent to Dana.'))).toHaveLength(1)
        expect(slack.posts.find((post) => post.blocks.includes('Sent to Dana.'))).toMatchObject({ channel: 'CTEAM', threadTs: '9.1' })
    })

    it('a decline, an answer in the app and a forgotten request all show on the card', async () => {
        await connectWorkspace()
        await connectPerson({ account: ben, slackUserId: 'UBEN' })
        const run = vi.spyOn(vbAgentRuntime, 'runAction').mockResolvedValue({ ok: true, output: {} })
        const declined = await askToSend()
        await press({ user: 'UBEN', approvalId: declined.approvalId, actionId: 'vb_decline' })
        await vi.waitFor(() => expect(declined.card.blocks).toContain('nothing was done'), WAIT)
        await answered('Okay, I did not do it.')
        const inApp = await askToSend()
        await call({ account: ben, method: 'POST', url: `${APPROVALS}/${inApp.approvalId}/approve`, body: {} })
        await vi.waitFor(() => expect(inApp.card.blocks).toContain('Approved and done'), WAIT)
        const forgotten = await askToSend()
        await databaseConnection().query('UPDATE "vb_approval" SET "expiresAt" = now() - interval \'1 minute\' WHERE "id" = $1', [forgotten.approvalId])
        await vbApprovalSweep(app.log).run()
        await vi.waitFor(() => expect(forgotten.card.blocks).toContain('Not answered in time'), WAIT)
        expect(run).toHaveBeenCalledTimes(1)
    })

    it('a button cannot reach an approval from another place', async () => {
        await connectWorkspace()
        await connectPerson({ account: ben, slackUserId: 'UBEN' })
        const run = vi.spyOn(vbAgentRuntime, 'runAction')
        useModel([runAction({ login: 'team-mail' }), text('Waiting.')])
        const { messages } = await askInApp({ account: ben, question: 'Mail Dana' })
        await press({ user: 'UBEN', approvalId: messages[1].approvals[0] })
        const { approvalId } = await askToSend()
        await press({ user: 'UBEN', approvalId, channel: 'CELSE' })
        await databaseConnection().query('DELETE FROM "project_member" WHERE "userId" = $1 AND "projectId" = $2', [ben.id, projectId])
        await press({ user: 'UBEN', approvalId })
        await vi.waitFor(() => expect(slack.posts.at(-1)).toMatchObject({ onlyFor: 'UBEN', text: expect.stringContaining('don\'t have access') }), WAIT)
        expect(run).not.toHaveBeenCalled()
        await call({ account: ada, method: 'POST', url: '/api/v1/user-invitations', body: { type: 'PROJECT', email: 'ben@acme.test', projectId, projectRole: 'Editor' } })
    })

    it('an agent that waits carries on in the thread', async () => {
        await connectWorkspace()
        const agent = await call({ account: ada, method: 'POST', url: '/api/v1/vb/agents', body: agentBody('team-mail') })
        const agentId = agent.json<{ id: string }>().id
        vi.spyOn(vbAgentRuntime, 'runAction').mockResolvedValue({ ok: true, output: { id: 'em_3' } })
        useModel([
            toolCall({ name: 'vb_run_agent', input: { agentId, task: 'Write to Dana' } }),
            toolCall({ name: 'mailer__send_email', input: { subject: 'One' } }),
            text('The agent waits for you.'),
            toolCall({ name: 'mailer__send_email', input: { subject: 'Two' } }),
            text('Both mails are out.'),
        ])
        await send({ body: mention({ user: 'UADA', text: 'Use the mailer', ts: '7.1' }) })
        const first = await cardWith('One')
        await press({ user: 'UADA', approvalId: idIn(first) })
        const second = await cardWith('Two')
        expect(second.threadTs).toBe('7.1')
        await press({ user: 'UADA', approvalId: idIn(second) })
        await answered('Both mails are out.')
        expect(slack.posts.filter((post) => post.versions[0].includes('vb_approve'))).toHaveLength(2)
    })

    it('a channel cannot use an agent that needs a private login', async () => {
        await connectWorkspace()
        await connectPerson({ account: ben, slackUserId: 'UBEN' })
        const agent = await call({ account: ben, method: 'POST', url: '/api/v1/vb/agents', body: agentBody('ben-mail') })
        const agentId = agent.json<{ id: string }>().id
        const model = useModel([toolCall({ name: 'vb_list_agents', input: {} }), toolCall({ name: 'vb_run_agent', input: { agentId, task: 'Go' } }), text('Not here.')])
        await send({ body: mention({ user: 'UBEN', text: 'Use my mailer' }) })
        await answered('Not here.')
        expect(JSON.stringify(model.doGenerateCalls[1].prompt)).not.toContain(agentId)
        expect(await databaseConnection().query('SELECT "id" FROM "vb_agent_run" WHERE "agentId" = $1', [agentId])).toEqual([])
    })
})

describe('Slack messages', () => {
    it('cuts long answers, and says when a card does not show everything', () => {
        const answer = slackBlocks.answer({ message: { text: 'x'.repeat(20_000), sources: [] }, chatUrl: 'https://vb.test/chat/1', isPrivate: false })
        expect(String(answer.blocks[0].text).length).toBeLessThan(12_000)
        expect(JSON.stringify(answer.blocks)).toContain('Read the whole answer')
        const card = slackBlocks.approval({ approval: { id: 'a1', title: '<!here> Send', agentName: null, connectionName: 'Mail', details: [{ label: 'Body', value: `<@U1> ${'y'.repeat(5000)}` }] }, status: 'pending', approvalsUrl: 'https://vb.test/approvals' })
        expect(JSON.stringify(card)).toContain('This is not all of it')
        expect(JSON.stringify(card)).not.toMatch(/<[!@]/)
    })
})

async function letSignInRunOut(): Promise<void> {
    slack.rotateTokens()
    await connectPerson({ account: ben, slackUserId: 'UBEN' })
    const [{ tokens }] = await databaseConnection().query('SELECT "tokens" FROM "vb_slack_person"')
    const old = await encryptUtils.decryptObject<Record<string, unknown>>(tokens)
    await databaseConnection().query('UPDATE "vb_slack_person" SET "tokens" = $1', [JSON.stringify(await encryptUtils.encryptObject({ ...old, expiresAt: '2020-01-01T00:00:00.000Z' }))])
}

async function askToSend(): Promise<{ card: SlackPost, approvalId: string }> {
    useModel([runAction({ login: 'team-mail' }), text('It waits for you.'), text('Sent to Dana.')])
    const known = new Set(slack.posts)
    await send({ body: mention({ user: 'UBEN', text: 'Mail Dana', ts: '9.1' }) })
    const card = await vi.waitFor(() => {
        const found = slack.posts.find((post) => !known.has(post) && post.blocks.includes('vb_approve'))
        if (found === undefined) {
            throw new Error('no card yet')
        }
        return found
    }, WAIT)
    await vi.waitFor(async () => expect(await databaseConnection().query('SELECT 1 FROM "vb_approval" WHERE "id" = $1 AND "slackMessageTs" IS NOT NULL', [idIn(card)])).toHaveLength(1), WAIT)
    return { card, approvalId: idIn(card) }
}

async function cardWith(value: string): Promise<SlackPost> {
    return vi.waitFor(() => {
        const found = slack.posts.find((post) => post.blocks.includes('vb_approve') && post.blocks.includes(value))
        if (found === undefined) {
            throw new Error('no card yet')
        }
        return found
    }, WAIT)
}

function idIn(card: SlackPost): string {
    return /"value":"([^"]+)"/.exec(card.versions[0])?.[1] ?? ''
}

async function answered(part: string): Promise<void> {
    await vi.waitFor(() => expect(slack.posts.map((post) => post.blocks).join('\n')).toContain(part), WAIT)
}

async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 400))
}

async function connectWorkspace(): Promise<void> {
    const state = stateIn(await startSignIn({ account: ada, kind: 'workspace' }))
    expect(await finish({ account: ada, state, code: slack.allow({ teamId: TEAM, userId: 'UADA', withBot: true }) })).toBeNull()
}

async function connectPerson({ account, slackUserId }: { account: Account, slackUserId: string }): Promise<void> {
    const allowed = account === vic ? ben : account
    const state = stateIn(await startSignIn({ account: allowed, kind: 'me' }))
    expect(await finish({ account: allowed, state, code: slack.allow({ teamId: TEAM, userId: slackUserId }) })).toBeNull()
    await databaseConnection().query('UPDATE "vb_slack_person" SET "userId" = $1 WHERE "slackUserId" = $2', [account.id, slackUserId])
}

async function startSignIn({ account, kind }: { account: Account, kind: 'me' | 'workspace' }): Promise<string> {
    const response = await call({ account, method: 'POST', url: `${SLACK}/sign-in/${kind}`, body: { projectId } })
    expect(response.statusCode, response.body).toBe(StatusCodes.OK)
    return response.json<{ url: string }>().url
}

async function finish({ account, code, state }: { account: Account, code: string, state: string }): Promise<string | null> {
    const response = await call({ account, method: 'POST', url: `${SLACK}/connect`, body: { code, state } })
    return response.statusCode === StatusCodes.OK ? null : response.json<{ params: { message: string } }>().params.message
}

function stateIn(url: string): string {
    return new URL(url).searchParams.get('state') ?? ''
}

async function statusOf(account: Account): Promise<Status> {
    const response = await call({ account, method: 'GET', url: `${SLACK}/status?projectId=${projectId}` })
    expect(response.statusCode, response.body).toBe(StatusCodes.OK)
    return response.json<Status>()
}

function envelope(event: Record<string, unknown>): Record<string, unknown> {
    return { type: 'event_callback', team_id: TEAM, api_app_id: 'A1', event_id: `Ev${++events}`, event }
}

function mention({ user, text: said, threadTs, ts }: { user: string, text: string, threadTs?: string, ts?: string }): Record<string, unknown> {
    return envelope({ type: 'app_mention', user, channel: 'CTEAM', text: said, ts: ts ?? `${1000 + events}.1`, thread_ts: threadTs })
}

function directMessage({ user, text: said }: { user: string, text: string }): Record<string, unknown> {
    return envelope({ type: 'message', channel_type: 'im', user, channel: `D${user}`, text: said, ts: `${1000 + events}.1` })
}

async function send({ body, secret = SECRET, timestamp = nowS() }: { body: Record<string, unknown>, secret?: string, timestamp?: number }) {
    const rawBody = JSON.stringify(body)
    return app.inject({ method: 'POST', url: `${SLACK}/events`, headers: { 'content-type': 'application/json', 'x-slack-request-timestamp': `${timestamp}`, 'x-slack-signature': signSlack({ rawBody, secret, timestamp }) }, payload: rawBody })
}

async function press({ user, approvalId, actionId = 'vb_approve', channel = 'CTEAM', secret = SECRET, wait = 0 }: { user: string, approvalId: string, actionId?: string, channel?: string, secret?: string, wait?: number }) {
    await new Promise((resolve) => setTimeout(resolve, wait))
    const payload = { type: 'block_actions', team: { id: TEAM }, user: { id: user }, channel: { id: channel }, message: { ts: '2.2', thread_ts: '9.1' }, trigger_id: `${++events}`, actions: [{ type: 'button', action_id: actionId, value: approvalId }] }
    const rawBody = new URLSearchParams({ payload: JSON.stringify(payload) }).toString()
    const timestamp = nowS()
    return app.inject({ method: 'POST', url: `${SLACK}/buttons`, headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-slack-request-timestamp': `${timestamp}`, 'x-slack-signature': signSlack({ rawBody, secret, timestamp }) }, payload: rawBody })
}

function nowS(): number {
    return Math.floor(Date.now() / 1000)
}

async function askInApp({ account, question }: { account: Account, question: string }): Promise<Conversation> {
    const created = await call({ account, method: 'POST', url: CHAT, body: { projectId } })
    const sent = await call({ account, method: 'POST', url: `${CHAT}/${created.json<{ id: string }>().id}/messages`, body: { text: question } })
    expect(sent.statusCode, sent.body).toBe(StatusCodes.OK)
    return sent.json<Conversation>()
}

async function conversationsOf(account: Account): Promise<Conversation[]> {
    const list = await call({ account, method: 'GET', url: `${CHAT}?projectId=${projectId}` })
    return Promise.all(list.json<{ id: string }[]>().map(async ({ id }) => (await call({ account, method: 'GET', url: `${CHAT}/${id}` })).json<Conversation>()))
}

async function approvalsOf(account: Account): Promise<unknown[]> {
    return (await call({ account, method: 'GET', url: `${APPROVALS}?projectId=${projectId}` })).json<unknown[]>()
}

async function everythingStored(): Promise<string> {
    const tables: { name: string }[] = await databaseConnection().query('SELECT "tablename" AS "name" FROM "pg_tables" WHERE "schemaname" = \'public\' AND "tablename" <> \'migrations\'')
    const rows = await Promise.all(tables.map(({ name }) => databaseConnection().query(`SELECT to_jsonb("t")::text AS "row" FROM "${name}" "t"`)))
    return JSON.stringify(rows)
}

function agentBody(login: string): Record<string, unknown> {
    return {
        projectId,
        name: 'Mailer',
        description: '',
        instructions: 'Send emails',
        tier: 'fast',
        tools: [{ pieceName: PIECE, pieceVersion: '1.0.0', actionName: 'send_email', fixed: { to: 'dana@client.test', auth: `{{connections['${login}']}}` } }],
        outputFields: [],
        maxSteps: 5,
    }
}

async function saveApp(): Promise<void> {
    const [secret, key] = await Promise.all(['our-secret', SECRET].map(async (value) => JSON.stringify(await encryptUtils.encryptString(value))))
    await databaseConnection().query('INSERT INTO "vb_app_login" ("id", "tokenHost", "clientId", "clientSecret", "active", "eventsKey") VALUES (\'slack-app\', \'slack.com\', \'our-slack\', $1, true, $2)', [secret, key])
}

async function savePiece(): Promise<void> {
    const field = (displayName: string) => ({ type: PropertyType.SHORT_TEXT, displayName, required: false })
    await databaseConnection().getRepository('piece_metadata').save({
        id: apId(),
        name: PIECE,
        logoUrl: 'https://logo.test/mailer.png',
        description: 'Mail',
        authors: [],
        projectUsage: 0,
        minimumSupportedRelease: '0.0.0',
        maximumSupportedRelease: '9999.9.9',
        triggers: {},
        categories: [],
        displayName: 'Mailer',
        version: '1.0.0',
        pieceType: PieceType.OFFICIAL,
        packageType: PackageType.REGISTRY,
        auth: { type: PropertyType.SECRET_TEXT, displayName: 'Key', required: true },
        actions: { send_email: { name: 'send_email', displayName: 'Send email', description: 'Send email', requireAuth: true, classification: 'WRITE', props: { to: field('To'), subject: field('Subject') } } },
    })
}

async function connectMail({ account, externalId, access }: { account: Account, externalId: string, access: 'private' | 'team' }): Promise<void> {
    const response = await call({ account, method: 'POST', url: '/api/v1/app-connections', body: { externalId, displayName: externalId, pieceName: PIECE, pieceVersion: '1.0.0', projectId, type: AppConnectionType.SECRET_TEXT, value: { type: AppConnectionType.SECRET_TEXT, secret_text: 'key' }, access } })
    expect(response.statusCode, response.body).toBe(StatusCodes.CREATED)
}

async function invite({ email, role }: { email: string, role: string }): Promise<string> {
    const response = await call({ account: ada, method: 'POST', url: '/api/v1/user-invitations', body: { type: 'PROJECT', email, projectId, projectRole: role } })
    return new URL(response.json<{ link: string }>().link).searchParams.get('token') ?? ''
}

async function signUp({ email, invitationToken }: { email: string, invitationToken?: string }): Promise<Account> {
    const response = await app.inject({
        method: 'POST',
        url: '/api/v1/authentication/sign-up',
        body: { email, password: 'Password1234!', firstName: 'Test', lastName: 'Person', trackEvents: false, newsLetter: false, invitationToken },
    })
    expect(response.statusCode, response.body).toBe(StatusCodes.OK)
    return response.json<Account>()
}

async function call({ account, method, url, body }: { account: Account, method: 'GET' | 'POST' | 'DELETE', url: string, body?: Record<string, unknown> }) {
    return app.inject({ method, url, headers: { authorization: `Bearer ${account.token}` }, ...(body === undefined ? {} : { body }) })
}

function useModel(results: LanguageModelV4GenerateResult[]): MockLanguageModelV4 {
    const model = new MockLanguageModelV4({ doGenerate: results })
    vi.spyOn(vbLocalModel, 'forProject').mockResolvedValue(model)
    return model
}

function runAction({ login }: { login: string }): LanguageModelV4GenerateResult {
    return toolCall({ name: 'ap_run_action', input: { pieceName: PIECE, actionName: 'send_email', input: EMAIL, connectionExternalId: login } })
}

function toolCall({ name, input }: { name: string, input: Record<string, unknown> }): LanguageModelV4GenerateResult {
    return { content: [{ type: 'tool-call', toolCallId: `call_${apId()}`, toolName: name, input: JSON.stringify(input) }], finishReason: { unified: 'tool-calls', raw: undefined }, usage: USAGE, warnings: [] }
}

function twoSearches(): LanguageModelV4GenerateResult {
    const search = (id: string) => ({ type: 'tool-call' as const, toolCallId: id, toolName: 'vb_search_slack', input: JSON.stringify({ query: 'budget' }) })
    return { ...text(''), content: [search('a'), search('b')], finishReason: { unified: 'tool-calls', raw: undefined } }
}

function text(value: string): LanguageModelV4GenerateResult {
    return { content: [{ type: 'text', text: value }], finishReason: { unified: 'stop', raw: undefined }, usage: USAGE, warnings: [] }
}

const USAGE = {
    inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 1, text: 1, reasoning: undefined },
}

type Account = { id: string, token: string, projectId: string, platformId: string }
type Status = { isReady: boolean, canReply: boolean, canManage: boolean, me: { teamName: string } | null, workspace: { teamName: string, connectedBy: string | null } | null }
type Conversation = { id: string, messages: { role: string, text: string, via: string, approvals: string[], toolCalls: { tool: string, ok: boolean }[], sources: { number: number, url: string }[] }[] }
