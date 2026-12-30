import { apId } from '@activepieces/core-utils'
import { PropertyType } from '@activepieces/pieces-framework'
import { PackageType, PieceType } from '@activepieces/shared'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { databaseConnection } from '../../src/app/database/database-connection'
import { MCP_OAUTH_REDIRECT_URI, mcpOAuthTestHelpers } from '../helpers/mcp-oauth'
import { setupTestEnvironment } from '../helpers/test-setup'

const SETUP_TIMEOUT_MS = 120_000
const CONNECT = 'https://automations.virtuosobuild.com/mcp/connect'
const TIMER = '@activepieces/piece-schedule'

let app: FastifyInstance
let user: Account

beforeAll(async () => {
    process.env.AP_VB_WEB_URL = ''
    process.env.AP_ALLOW_OPEN_SIGN_UP = 'true'
    app = await setupTestEnvironment({ fresh: true })
    await savePiece()
    const response = await app.inject({ method: 'POST', url: '/api/v1/authentication/sign-up', payload: { email: 'connect@vb.test', password: 'Password1234!', firstName: 'Ada', lastName: 'Test', trackEvents: false, newsLetter: false } })
    user = response.json<Account>()
}, SETUP_TIMEOUT_MS)

describe('The limited MCP server', () => {
    it('tells AI apps where to sign in', async () => {
        const refused = await app.inject({ method: 'POST', url: '/mcp/connect', payload: {} })
        expect(refused.statusCode).toBe(401)
        expect(refused.headers['www-authenticate']).toContain('/.well-known/oauth-protected-resource/mcp/connect')
        const metadata = await app.inject({ method: 'GET', url: '/.well-known/oauth-protected-resource/mcp/connect' })
        expect(metadata.json<{ resource: string }>().resource).toMatch(/\/mcp\/connect$/)
    })

    it('meets the directory rules for every tool', async () => {
        const token = await signIn(CONNECT)
        const { tools } = await listTools({ url: '/mcp/connect', token })
        expect(tools).toHaveLength(25)
        for (const tool of tools) {
            expect(tool.name).toMatch(/^[a-z_]{1,64}$/)
            expect(tool.title).toMatch(/^[A-Z][A-Za-z ]+$/)
            expect(tool.description.length).toBeGreaterThan(20)
            expect(tool.annotations.readOnlyHint).toBe(!WRITES.includes(tool.name))
            expect(tool.annotations.destructiveHint).toBe(WRITES.includes(tool.name) && !CREATES.includes(tool.name))
        }
        const text = JSON.stringify(tools)
        expect(text).not.toMatch(/\bap_[a-z]/)
        expect(text.replaceAll('@activepieces/', '')).not.toContain('Activepieces')
    })

    it('has no way to run, publish or act in an app', async () => {
        const token = await signIn(CONNECT)
        for (const name of ['ap_run_action', 'ap_test_flow', 'ap_lock_and_publish', 'ap_retry_run', 'vb_ask', 'vb_start_agent_run']) {
            expect((await callTool({ token, name, args: {} })).isError).toBe(true)
        }
    })

    it('keeps its sign-in away from the full server', async () => {
        const limited = await signIn(CONNECT)
        const refused = await send({ url: '/mcp', token: limited, method: 'tools/list', params: {} })
        expect(refused.statusCode).toBe(401)
        const full = await signIn(CONNECT.replace('/connect', ''))
        const { tools } = await listTools({ url: '/mcp', token: full })
        expect(tools.map((tool) => tool.name)).toContain('ap_run_action')
    })

    it('builds a draft, reads it back and can only turn it off', async () => {
        const token = await signIn(CONNECT)
        const built = await callTool({ token, name: 'build_automation', args: { flowName: 'Monday check', trigger: { pieceName: TIMER, triggerName: 'every_week', input: {} }, steps: [{ type: 'CODE', displayName: 'Say hi', sourceCode: 'export const code = async () => "hi"' }] } })
        expect(built.content[0].text).toContain('Monday check')
        expect(built.content[0].text).not.toMatch(/\bap_[a-z]/)
        const listed = await callTool({ token, name: 'list_automations', args: {} })
        expect(listed.content[0].text).toContain('Monday check')
        const flow = await databaseConnection().getRepository('flow').findOneByOrFail({ projectId: user.projectId })
        expect(flow.status).toBe('DISABLED')
        const off = await callTool({ token, name: 'turn_off_automation', args: { flowId: flow.id, status: 'ENABLED' } })
        expect(off.content[0].text).toContain('already disabled')
    })

    it('adds, changes and deletes table records', async () => {
        const token = await signIn(CONNECT)
        await callTool({ token, name: 'create_table', args: { name: 'Leads', fields: [{ name: 'Name', type: 'TEXT' }] } })
        const table = await databaseConnection().getRepository('table').findOneByOrFail({ projectId: user.projectId })
        const added = await callTool({ token, name: 'add_table_records', args: { tableId: table.id, records: [{ Name: 'uses ap_custom_name' }] } })
        const recordId = /IDs: (\w+)/.exec(added.content[0].text)?.[1] ?? ''
        const found = await callTool({ token, name: 'find_table_records', args: { tableId: table.id } })
        expect(found.content[0].text).toContain('uses ap_custom_name')
        const changed = await callTool({ token, name: 'update_table_record', args: { tableId: table.id, recordId, fields: { Name: 'Bo' } } })
        expect(changed.content[0].text).toContain('Bo')
        const deleted = await callTool({ token, name: 'delete_table_records', args: { tableId: table.id, recordIds: [recordId] } })
        expect(deleted.content[0].text).toContain('Deleted 1')
    })

    it('answers every lookup without an error', async () => {
        const token = await signIn(CONNECT)
        const flow = await databaseConnection().getRepository('flow').findOneByOrFail({ projectId: user.projectId })
        const calls = [
            { name: 'get_automation', args: { flowId: flow.id } },
            { name: 'get_step_settings', args: { flowId: flow.id, stepName: 'step_1' } },
            { name: 'check_automation', args: { flowId: flow.id } },
            { name: 'list_runs', args: {} },
            { name: 'find_apps', args: { searchQuery: 'schedule' } },
            { name: 'get_app_fields', args: { pieceName: TIMER, actionOrTriggerName: 'every_week', type: 'trigger' } },
            { name: 'list_connected_apps', args: {} },
            { name: 'list_ai_models', args: {} },
            { name: 'get_setup_steps', args: { topic: 'connection' } },
            { name: 'list_tables', args: {} },
            { name: 'update_step', args: { flowId: flow.id, stepName: 'step_1', displayName: 'Say hello' } },
            { name: 'add_step', args: { flowId: flow.id, parentStepName: 'step_1', stepLocationRelativeToParent: 'AFTER', stepType: 'CODE', displayName: 'Second', sourceCode: 'export const code = async () => 1' } },
            { name: 'update_trigger', args: { flowId: flow.id, pieceName: TIMER, triggerName: 'every_week' } },
            { name: 'delete_step', args: { flowId: flow.id, stepName: 'step_2' } },
        ]
        for (const { name, args } of calls) {
            const result = await callTool({ token, name, args })
            expect(result.isError ?? false, `${name}: ${result.content[0].text}`).toBe(false)
            expect(result.content[0].text, name).not.toMatch(/\bap_[a-z]|❌/)
        }
    })

    it('works with a standard MCP client', async () => {
        const token = await signIn(CONNECT)
        const address = await app.listen({ port: 0, host: '127.0.0.1' })
        const client = new Client({ name: 'check', version: '1.0.0' })
        await client.connect(new StreamableHTTPClientTransport(new URL('/mcp/connect', address), { requestInit: { headers: { authorization: `Bearer ${token}` } } }))
        expect(client.getServerVersion()?.name).toBe('VirtuosoBuild')
        expect((await client.listTools()).tools).toHaveLength(25)
        expect((await client.callTool({ name: 'list_tables', arguments: {} })).isError ?? false).toBe(false)
        await client.close()
    })

    it('hides a tool an admin switched off', async () => {
        const token = await signIn(CONNECT)
        await app.inject({ method: 'POST', url: `/api/v1/projects/${user.projectId}/mcp-server`, headers: { authorization: `Bearer ${user.token}` }, payload: { disabledTools: ['ap_delete_records'] } })
        const { tools } = await listTools({ url: '/mcp/connect', token })
        expect(tools.map((tool) => tool.name)).not.toContain('delete_table_records')
    })
})

async function signIn(resource: string): Promise<string> {
    const { client_id: clientId } = await mcpOAuthTestHelpers.registerClient({ app, tokenEndpointAuthMethod: 'none' })
    const { verifier, challenge } = mcpOAuthTestHelpers.generatePkce()
    const consent = await app.inject({ method: 'GET', url: '/authorize?' + new URLSearchParams({ client_id: clientId, redirect_uri: MCP_OAUTH_REDIRECT_URI, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', resource }).toString() })
    const authRequestId = new URL(String(consent.headers.location), MCP_OAUTH_REDIRECT_URI).searchParams.get('authRequestId') ?? ''
    const approved = await app.inject({ method: 'POST', url: '/api/v1/mcp-oauth/approve', headers: { authorization: `Bearer ${user.token}` }, payload: { authRequestId, projectId: user.projectId } })
    const code = new URL(approved.json<{ redirectUrl: string }>().redirectUrl).searchParams.get('code') ?? ''
    const granted = await app.inject({ method: 'POST', url: '/token', headers: { 'content-type': 'application/x-www-form-urlencoded' }, payload: new URLSearchParams({ grant_type: 'authorization_code', code, code_verifier: verifier, client_id: clientId, redirect_uri: MCP_OAUTH_REDIRECT_URI }).toString() })
    return granted.json<{ access_token: string }>().access_token
}

function send({ url, token, method, params }: { url: string, token: string, method: string, params: Record<string, unknown> }): ReturnType<FastifyInstance['inject']> {
    return app.inject({
        method: 'POST',
        url,
        headers: { authorization: `Bearer ${token}`, accept: 'application/json, text/event-stream', 'content-type': 'application/json' },
        payload: { jsonrpc: '2.0', id: 1, method, params },
    })
}

async function listTools({ url, token }: { url: string, token: string }): Promise<z.infer<typeof toolsReply>> {
    return toolsReply.parse(resultOf((await send({ url, token, method: 'tools/list', params: {} })).body))
}

async function callTool({ token, name, args }: { token: string, name: string, args: Record<string, unknown> }): Promise<z.infer<typeof callReply>> {
    return callReply.parse(resultOf((await send({ url: '/mcp/connect', token, method: 'tools/call', params: { name, arguments: args } })).body))
}

function resultOf(body: string): unknown {
    const line = body.split('\n').find((row) => row.startsWith('data: '))
    return z.object({ result: z.unknown() }).parse(JSON.parse(line?.slice('data: '.length) ?? body)).result
}

async function savePiece(): Promise<void> {
    await databaseConnection().getRepository('piece_metadata').save({
        id: apId(),
        name: TIMER,
        displayName: 'Schedule',
        logoUrl: 'https://cdn.example.com/schedule.png',
        description: 'Run on a schedule',
        version: '0.1.0',
        minimumSupportedRelease: '0.0.0',
        maximumSupportedRelease: '999.0.0',
        authors: [],
        categories: [],
        actions: {},
        triggers: {
            every_week: { name: 'every_week', displayName: 'Every Week', description: 'Runs weekly', props: { hour: { type: PropertyType.NUMBER, displayName: 'Hour', required: false } }, type: 'POLLING', sampleData: {}, handshakeConfiguration: { strategy: 'NONE' }, requireAuth: false },
        },
        pieceType: PieceType.OFFICIAL,
        packageType: PackageType.REGISTRY,
        projectUsage: 0,
        i18n: {},
    })
}

const CREATES = ['build_automation', 'create_table', 'add_table_records']
const WRITES = [...CREATES, 'add_step', 'update_step', 'update_trigger', 'delete_step', 'turn_off_automation', 'update_table_record', 'delete_table_records']
const toolsReply = z.object({ tools: z.array(z.object({
    name: z.string(),
    title: z.string(),
    description: z.string(),
    annotations: z.object({ readOnlyHint: z.boolean(), destructiveHint: z.boolean() }),
})) })
const callReply = z.object({ isError: z.boolean().optional(), content: z.array(z.object({ type: z.string(), text: z.string() })).min(1) })

type Account = {
    token: string
    projectId: string
}
