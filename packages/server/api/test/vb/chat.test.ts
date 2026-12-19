import { LanguageModelV4GenerateResult } from '@ai-sdk/provider'
import { MockLanguageModelV4 } from 'ai/test'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { activepiecesTools } from '../../src/app/mcp/tools'
import { vbLocalModel } from '../../src/app/vb/ai/local-model'
import { setupTestEnvironment } from '../helpers/test-setup'

const SETUP_TIMEOUT_MS = 120_000
const CHAT = '/api/v1/vb/chat'

let app: FastifyInstance

beforeAll(async () => {
    process.env.AP_VB_WEB_URL = ''
    process.env.AP_ALLOW_OPEN_SIGN_UP = 'true'
    app = await setupTestEnvironment({ fresh: true })
}, SETUP_TIMEOUT_MS)

afterEach(() => {
    vi.restoreAllMocks()
})

describe('VirtuosoBuild chat', () => {
    it('answers a message, calls a tool and saves both turns', async () => {
        const user = await signUp('chat-one@vb.test')
        useModel([toolCall('vb_list_agents'), text('You have no saved agents yet.')])
        const conversation = await post({ url: `${CHAT}/conversations`, token: user.token, body: { projectId: user.projectId } })
        expect(conversation.statusCode).toBe(StatusCodes.CREATED)
        const id = conversation.json().id
        const sent = await post({ url: `${CHAT}/conversations/${id}/messages`, token: user.token, body: { text: 'What agents do we have?' } })
        expect(sent.statusCode).toBe(StatusCodes.OK)
        const body = sent.json()
        expect(body.title).toBe('What agents do we have?')
        expect(body.messages).toHaveLength(2)
        expect(body.messages[1]).toMatchObject({ role: 'assistant', text: 'You have no saved agents yet.', toolCalls: [{ tool: 'vb_list_agents', ok: true }] })
        const list = await app.inject({ method: 'GET', url: `${CHAT}/conversations?projectId=${user.projectId}`, headers: auth(user.token) })
        expect(list.json().map((row: { id: string }) => row.id)).toEqual([id])
    })

    it('says no model is set up when the platform has no AI provider', async () => {
        const user = await signUp('chat-two@vb.test')
        const conversation = await post({ url: `${CHAT}/conversations`, token: user.token, body: { projectId: user.projectId } })
        const sent = await post({ url: `${CHAT}/conversations/${conversation.json().id}/messages`, token: user.token, body: { text: 'hi' } })
        expect(sent.json().messages[1].text).toContain('No AI model is set up yet')
    })

    it('another user cannot read the conversation', async () => {
        const owner = await signUp('chat-owner@vb.test')
        const other = await signUp('chat-other@vb.test')
        const conversation = await post({ url: `${CHAT}/conversations`, token: owner.token, body: { projectId: owner.projectId } })
        const read = await app.inject({ method: 'GET', url: `${CHAT}/conversations/${conversation.json().id}`, headers: auth(other.token) })
        expect(read.statusCode).not.toBe(StatusCodes.OK)
    })

    it('saves an MCP server without sending its token back', async () => {
        const user = await signUp('chat-mcp@vb.test')
        const added = await post({ url: `${CHAT}/mcp-servers`, token: user.token, body: { projectId: user.projectId, name: 'Wiki', url: 'https://mcp.example.com/mcp', token: 'secret-token' } })
        expect(added.statusCode).toBe(StatusCodes.CREATED)
        expect(added.json()).toMatchObject({ name: 'Wiki', hasToken: true })
        expect(added.body).not.toContain('secret-token')
        const plainHttp = await post({ url: `${CHAT}/mcp-servers`, token: user.token, body: { projectId: user.projectId, name: 'Bad', url: 'http://mcp.example.com/mcp' } })
        expect(plainHttp.statusCode).toBe(StatusCodes.BAD_REQUEST)
    })

    it('the project MCP server offers chat and agents as tools', () => {
        const titles = activepiecesTools({ id: 'm1', created: '', updated: '', projectId: 'p1', platformId: null, type: 'PROJECT', disabledTools: [], token: 't' }, 'u1', app.log).map((tool) => tool.title)
        expect(titles).toEqual(expect.arrayContaining(['vb_ask', 'vb_list_agents', 'vb_start_agent_run', 'vb_get_agent_run']))
    })
})

async function signUp(email: string): Promise<{ token: string, projectId: string }> {
    const response = await app.inject({
        method: 'POST',
        url: '/api/v1/authentication/sign-up',
        body: { email, password: 'Password1234!', firstName: 'Chat', lastName: 'User', trackEvents: false, newsLetter: false },
    })
    expect(response.statusCode).toBe(StatusCodes.OK)
    return { token: response.json().token, projectId: response.json().projectId }
}

function post({ url, token, body }: { url: string, token: string, body: Record<string, unknown> }) {
    return app.inject({ method: 'POST', url, headers: auth(token), body })
}

function auth(token: string): Record<string, string> {
    return { authorization: `Bearer ${token}` }
}

function useModel(results: LanguageModelV4GenerateResult[]): void {
    vi.spyOn(vbLocalModel, 'forProject').mockResolvedValue(new MockLanguageModelV4({ doGenerate: results }))
}

function toolCall(name: string): LanguageModelV4GenerateResult {
    return {
        content: [{ type: 'tool-call', toolCallId: `call_${name}`, toolName: name, input: '{}' }],
        finishReason: { unified: 'tool-calls', raw: undefined },
        usage: USAGE,
        warnings: [],
    }
}

function text(value: string): LanguageModelV4GenerateResult {
    return { content: [{ type: 'text', text: value }], finishReason: { unified: 'stop', raw: undefined }, usage: USAGE, warnings: [] }
}

const USAGE = {
    inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 1, text: 1, reasoning: undefined },
}
