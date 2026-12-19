import { isNil } from '@activepieces/core-utils'
import { ActionBase, PiecePropertyMap, PropertyType } from '@activepieces/pieces-framework'
import { AgentOutputField, AgentTool, ToolSpec } from './agent-types'

export const agentTools = {
    toolName({ pieceName, actionName }: { pieceName: string, actionName: string }): string {
        const shortPiece = pieceName.replace('@activepieces/piece-', '')
        return `${sanitize(shortPiece)}__${sanitize(actionName)}`.slice(0, TOOL_NAME_MAX_LENGTH)
    },
    buildSpec({ tool, action }: { tool: AgentTool, action: ActionBase }): ToolSpec {
        const open = openProps({ props: action.props, fixed: tool.fixed })
        const properties = Object.fromEntries(open.map(([name, prop]) => [name, propSchema(prop)]))
        const required = open.filter(([, prop]) => prop.required).map(([name]) => name)
        return {
            name: agentTools.toolName({ pieceName: tool.pieceName, actionName: tool.actionName }),
            description: action.description.length > 0 ? action.description : action.displayName,
            inputSchema: { type: 'object', properties, required, additionalProperties: false },
        }
    },
    finishSpec(outputFields: AgentOutputField[]): ToolSpec {
        const properties = outputFields.length === 0
            ? { answer: { type: 'string', description: 'The final answer' } }
            : Object.fromEntries(outputFields.map((field) => [field.name, { type: OUTPUT_FIELD_TYPES[field.type], description: field.description }]))
        return {
            name: FINISH_TOOL_NAME,
            description: 'Call this once the task is done, with the final result',
            inputSchema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
        }
    },
    mergeInput({ tool, action, input }: { tool: AgentTool, action: ActionBase, input: Record<string, unknown> }): Record<string, unknown> {
        const allowed = new Set(openProps({ props: action.props, fixed: tool.fixed }).map(([name]) => name))
        const fromAgent = Object.fromEntries(Object.entries(input).filter(([name]) => allowed.has(name)))
        return { ...fromAgent, ...tool.fixed }
    },
    censor(value: unknown): unknown {
        return censorValue({ value, depth: 0 })
    },
}

function openProps({ props, fixed }: { props: PiecePropertyMap, fixed: Record<string, unknown> }): [string, PiecePropertyMap[string]][] {
    return Object.entries(props).filter(([name, prop]) => !(name in fixed) && !HIDDEN_TYPES.has(prop.type) && !CONNECTION_TYPES.has(prop.type))
}

function propSchema(prop: PiecePropertyMap[string]): Record<string, unknown> {
    const base = { description: [prop.displayName, prop.description].filter((part) => !isNil(part) && part.length > 0).join(': ') }
    const choices = staticChoices(prop)
    if (!isNil(choices) && MULTI_TYPES.has(prop.type)) {
        return { ...base, type: 'array', items: { enum: choices } }
    }
    if (!isNil(choices)) {
        return { ...base, enum: choices }
    }
    return { ...base, ...(JSON_TYPES[prop.type] ?? { type: 'string' }) }
}

function staticChoices(prop: PiecePropertyMap[string]): unknown[] | null {
    if (prop.type !== PropertyType.STATIC_DROPDOWN && prop.type !== PropertyType.STATIC_MULTI_SELECT_DROPDOWN) {
        return null
    }
    return prop.options.options.map((option) => option.value)
}

function censorValue({ value, depth }: { value: unknown, depth: number }): unknown {
    if (depth > CENSOR_MAX_DEPTH) {
        return '[truncated]'
    }
    if (typeof value === 'string') {
        return value.length > CENSOR_MAX_STRING ? `${value.slice(0, CENSOR_MAX_STRING)}…` : value
    }
    if (Array.isArray(value)) {
        return value.slice(0, CENSOR_MAX_ITEMS).map((item) => censorValue({ value: item, depth: depth + 1 }))
    }
    if (typeof value === 'object' && value !== null) {
        return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, isSecretKey(key) ? '[redacted]' : censorValue({ value: inner, depth: depth + 1 })]))
    }
    return value
}

function isSecretKey(key: string): boolean {
    const lower = key.toLowerCase().replace(/[^a-z]/g, '')
    return SECRET_KEY_PARTS.some((part) => lower.includes(part))
}

function sanitize(value: string): string {
    return value.replace(/[^a-zA-Z0-9_-]/g, '_')
}

const TOOL_NAME_MAX_LENGTH = 64
const CENSOR_MAX_DEPTH = 6
const CENSOR_MAX_STRING = 4000
const CENSOR_MAX_ITEMS = 50
const SECRET_KEY_PARTS = ['password', 'secret', 'token', 'apikey', 'authorization', 'accesskey', 'privatekey', 'cookie']

const HIDDEN_TYPES = new Set<PropertyType>([PropertyType.MARKDOWN, PropertyType.FILE, PropertyType.CUSTOM, PropertyType.DYNAMIC])
const CONNECTION_TYPES = new Set<PropertyType>([PropertyType.OAUTH2, PropertyType.SECRET_TEXT, PropertyType.BASIC_AUTH, PropertyType.CUSTOM_AUTH, PropertyType.OIDC])
const MULTI_TYPES = new Set<PropertyType>([PropertyType.STATIC_MULTI_SELECT_DROPDOWN, PropertyType.MULTI_SELECT_DROPDOWN])

const JSON_TYPES: Partial<Record<PropertyType, Record<string, unknown>>> = {
    [PropertyType.NUMBER]: { type: 'number' },
    [PropertyType.CHECKBOX]: { type: 'boolean' },
    [PropertyType.ARRAY]: { type: 'array', items: {} },
    [PropertyType.OBJECT]: { type: 'object' },
    [PropertyType.JSON]: { type: 'object' },
    [PropertyType.MULTI_SELECT_DROPDOWN]: { type: 'array', items: { type: 'string' } },
    [PropertyType.DATE_TIME]: { type: 'string', format: 'date-time' },
}

const OUTPUT_FIELD_TYPES: Record<AgentOutputField['type'], string> = {
    text: 'string',
    number: 'number',
    boolean: 'boolean',
}

export const FINISH_TOOL_NAME = 'finish'
