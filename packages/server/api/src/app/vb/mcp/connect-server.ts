import { isNil } from '@activepieces/core-utils'
import { McpToolDefinition, PopulatedMcpServer } from '@activepieces/shared'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { resolveMcpPermissionChecker } from '../../mcp/mcp-permissions'
import { MCP_MAX_TOOL_INPUT_ELEMENTS } from '../../mcp/mcp-server-builder'
import { mcpServerService } from '../../mcp/mcp-service'
import { mcpUsageTracker, withCallBilling } from '../../mcp/mcp-usage-tracker'
import { activepiecesTools, ALL_CONTROLLABLE_TOOL_NAMES, LOCKED_TOOL_NAMES } from '../../mcp/tools'
import { CONNECT_TOOLS, connectWords } from './connect-tools'

const CONNECT_PATH = 'mcp/connect'
const CONNECT_SCOPE = 'mcp:connect'
const INTERNAL_NAMES = new Set<string>([...LOCKED_TOOL_NAMES, ...ALL_CONTROLLABLE_TOOL_NAMES])
const INSTRUCTIONS = `VirtuosoBuild turns a plain description of a job into an automation across business apps.

This connection can look up automations, runs, connected apps and tables, build and edit automation drafts, turn an automation off, and manage table records. It does not publish or run automations, and it does not act in connected apps. A person tests and publishes a draft in VirtuosoBuild.

To build an automation: find_apps, then get_app_fields and list_connected_apps, then build_automation, then check_automation.`

export const vbConnectServer = {
    path: CONNECT_PATH,
    isConnectResource(resource: string | null): boolean {
        return resource?.replace(/\/+$/, '').endsWith(`/${CONNECT_PATH}`) ?? false
    },
    limitScopes({ scopes, resource }: { scopes: string[], resource: string | null }): string[] {
        const others = scopes.filter((scope) => scope !== CONNECT_SCOPE)
        return vbConnectServer.isConnectResource(resource) ? [...others, CONNECT_SCOPE] : others
    },
    isLimited(scopes: string[] | undefined): boolean {
        return scopes?.includes(CONNECT_SCOPE) ?? false
    },
    async build({ mcp, projectId, userId, platformId, clientId, log }: BuildParams): Promise<McpServer> {
        const [platformDisabledTools, permissions, billing] = await Promise.all([
            mcpServerService(log).listPlatformDisabledTools({ platformId }),
            resolveMcpPermissionChecker({ userId, projectId, log }),
            mcpUsageTracker(log).resolveCallBilling({ mcp, clientId }),
        ])
        const disabledTools = [...(mcp.disabledTools ?? []), ...platformDisabledTools]
        const definitions = new Map(activepiecesTools({ ...mcp, projectId, disabledTools }, userId, log).map((tool) => [tool.title, tool]))
        const server = new McpServer({
            name: 'VirtuosoBuild',
            title: 'VirtuosoBuild',
            version: '1.0.0',
            websiteUrl: 'https://virtuosobuild.com',
            description: 'Build and look after automations across your business apps.',
        }, { instructions: INSTRUCTIONS, maxToolInputElements: MCP_MAX_TOOL_INPUT_ELEMENTS })

        const listed = CONNECT_TOOLS.flatMap((tool) => {
            const definition = definitions.get(tool.source)
            const isOff = !LOCKED_TOOL_NAMES.includes(tool.source) && disabledTools.includes(tool.source)
            if (isNil(definition) || isOff) {
                return []
            }
            const { name, title, description, annotations, fixedArgs = {} } = tool
            const inputSchema = Object.fromEntries(Object.entries(definition.inputSchema).filter(([field]) => !(field in fixedArgs)))
            const run = permissions.wrapExecute({
                execute: withCallBilling({ execute: definition.execute, toolName: tool.source, projectId, billing }),
                permission: definition.permission,
                toolTitle: name,
            })
            server.registerTool(name, { title, description, inputSchema, annotations }, async (args: Record<string, unknown>) => {
                const result = await run({ ...args, ...fixedArgs })
                return { ...result, content: result.content.map((part) => ({ ...part, text: publicText(part.text) })) }
            })
            return [{ name, title, description, annotations, inputSchema: publicSchema(inputSchema) }]
        })
        server.server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: listed }))
        return server
    },
}

function publicSchema(shape: McpToolDefinition['inputSchema']): PublicSchema {
    const { $schema: _, ...schema } = z.toJSONSchema(z.object(shape), { io: 'input', target: 'draft-7', unrepresentable: 'any' })
    return publicSchemaShape.parse(JSON.parse(publicText(JSON.stringify(schema))))
}

function publicText(text: string): string {
    return connectWords.publicText({ text, internalNames: INTERNAL_NAMES })
}

const publicSchemaShape = z.looseObject({
    type: z.literal('object'),
    properties: z.record(z.string(), z.looseObject({})).optional(),
    required: z.array(z.string()).optional(),
})

type PublicSchema = z.infer<typeof publicSchemaShape>

type BuildParams = {
    mcp: PopulatedMcpServer
    projectId: string
    userId: string
    platformId: string
    clientId: string
    log: FastifyBaseLogger
}
