import { ActivepiecesError, apId, ErrorCode, isNil, tryCatch } from '@activepieces/core-utils'
import { generateText, ModelMessage, stepCountIs } from 'ai'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../../core/db/repo-factory'
import { encryptUtils } from '../../helper/encryption'
import { projectRepo } from '../../project/project-service'
import { vbLocalModel } from '../ai/local-model'
import { vbChatTools } from './chat-tools'
import { ChatConversationSummary, ChatMcpServerInput, ChatMessage, ChatTurnResult, VbChatConversation, VbChatMcpServer } from './chat-types'
import { VbChatConversationEntity, VbChatMcpServerEntity } from './chat.entity'

const conversationRepo = repoFactory(VbChatConversationEntity)
const mcpServerRepo = repoFactory(VbChatMcpServerEntity)

export const vbChatService = (log: FastifyBaseLogger) => ({
    async list({ projectId, userId }: Owner): Promise<ChatConversationSummary[]> {
        return conversationRepo().find({
            select: ['id', 'created', 'updated', 'projectId', 'userId', 'title'],
            where: { projectId, userId },
            order: { updated: 'DESC' },
            take: CONVERSATION_LIST_LIMIT,
        })
    },
    async getOrThrow({ id, projectId, userId }: Owner & { id: string }): Promise<VbChatConversation> {
        const conversation = await conversationRepo().findOneBy({ id, projectId, userId })
        if (isNil(conversation)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'chat_conversation', entityId: id } })
        }
        return conversation
    },
    async create({ projectId, userId }: Owner): Promise<VbChatConversation> {
        return conversationRepo().save({ id: apId(), projectId, userId, title: '', messages: [] })
    },
    async delete({ id, projectId, userId }: Owner & { id: string }): Promise<void> {
        await this.getOrThrow({ id, projectId, userId })
        await conversationRepo().delete({ id, projectId, userId })
    },
    async send({ id, projectId, userId, text }: Owner & { id: string, text: string }): Promise<VbChatConversation> {
        const conversation = await this.getOrThrow({ id, projectId, userId })
        const question: ChatMessage = { role: 'user', text, toolCalls: [], created: dayjs().toISOString() }
        const history = [...conversation.messages, question]
        const result = await runTurn({ projectId, userId, history, log })
        const answer: ChatMessage = { role: 'assistant', text: result.text, toolCalls: result.toolCalls, created: dayjs().toISOString() }
        const title = conversation.title.length > 0 ? conversation.title : titleFrom(text)
        return conversationRepo().save({ ...conversation, title, messages: [...history, answer] })
    },
    async ask({ projectId, userId, question }: Owner & { question: string }): Promise<ChatTurnResult> {
        return runTurn({ projectId, userId, history: [{ role: 'user', text: question, toolCalls: [], created: dayjs().toISOString() }], log })
    },
    async listMcpServers({ projectId }: { projectId: string }): Promise<VbChatMcpServer[]> {
        const servers = await mcpServerRepo().find({ where: { projectId }, order: { created: 'ASC' } })
        return servers.map(({ token, project: _project, ...server }) => ({ ...server, hasToken: !isNil(token) }))
    },
    async addMcpServer({ projectId, input }: { projectId: string, input: ChatMcpServerInput }): Promise<VbChatMcpServer> {
        const token = isNil(input.token) || input.token.length === 0 ? null : await encryptUtils.encryptString(input.token)
        const saved = await mcpServerRepo().save({ id: apId(), projectId, name: input.name, url: input.url, token })
        return { id: saved.id, created: saved.created, updated: saved.updated, projectId, name: saved.name, url: saved.url, hasToken: !isNil(token) }
    },
    async deleteMcpServer({ id, projectId }: { id: string, projectId: string }): Promise<void> {
        await mcpServerRepo().delete({ id, projectId })
    },
})

async function runTurn({ projectId, userId, history, log }: Owner & { history: ChatMessage[], log: FastifyBaseLogger }): Promise<ChatTurnResult> {
    const project = await projectRepo().findOneByOrFail({ id: projectId })
    const { data: model, error: modelError } = await tryCatch(() => vbLocalModel.forProject({ platformId: project.platformId, projectId, tier: 'smart', log }))
    if (!isNil(modelError) || isNil(model)) {
        return { text: NO_MODEL_TEXT, toolCalls: [] }
    }
    const box = await vbChatTools.forTurn({ projectId, userId, log })
    const { data: response, error } = await tryCatch(() => generateText({
        model,
        system: SYSTEM_PROMPT,
        messages: history.slice(-HISTORY_LIMIT).map(toModelMessage),
        tools: box.tools,
        stopWhen: stepCountIs(MAX_STEPS),
    }))
    await box.close()
    if (!isNil(error) || isNil(response)) {
        log.warn({ error, project: { id: projectId } }, '[vbChatService#runTurn] Model call failed')
        return { text: MODEL_FAILED_TEXT, toolCalls: box.calls() }
    }
    const text = response.text.trim()
    return { text: text.length > 0 ? text : EMPTY_ANSWER_TEXT, toolCalls: box.calls() }
}

function toModelMessage(message: ChatMessage): ModelMessage {
    return message.role === 'user' ? { role: 'user', content: message.text } : { role: 'assistant', content: message.text }
}

function titleFrom(text: string): string {
    const line = text.trim().split('\n')[0] ?? ''
    return line.length > TITLE_LENGTH ? `${line.slice(0, TITLE_LENGTH - 1)}…` : line
}

const SYSTEM_PROMPT = [
    'You are the VirtuosoBuild assistant for this company. You can look things up and get work done in the apps the company has connected.',
    'To work with an app: call ap_list_connections to see which apps are connected, ap_research_pieces to find the right action, ap_get_piece_props to see its inputs, then ap_run_action to run it.',
    'Saved agents can do whole jobs: use vb_list_agents and vb_run_agent when one fits the request.',
    'When the user wants something to happen again and again, offer to build a flow with ap_build_flow.',
    'Before an action that sends, creates, changes or deletes something in an outside app, say what you will do and ask the user to confirm, unless they already asked for exactly that.',
    'Say which apps your answer came from. Never make up data that a tool did not return. Keep answers short and plain.',
].join('\n\n')
const NO_MODEL_TEXT = 'No AI model is set up yet. A platform admin can add one under Platform Admin, then AI.'
const MODEL_FAILED_TEXT = 'Something went wrong while I was working on that. Please try again.'
const EMPTY_ANSWER_TEXT = 'I finished, but I have nothing to add.'
const CONVERSATION_LIST_LIMIT = 100
const HISTORY_LIMIT = 40
const MAX_STEPS = 25
const TITLE_LENGTH = 60

type Owner = {
    projectId: string
    userId: string
}
