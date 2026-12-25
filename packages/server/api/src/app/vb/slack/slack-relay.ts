import { isNil, Permission, tryCatch } from '@activepieces/core-utils'
import { FastifyBaseLogger } from 'fastify'
import { domainHelper } from '../../helper/domain-helper'
import { vbAgentService } from '../agents/agent.service'
import { vbApprovalDecisions } from '../approvals/approval-decisions'
import { VbApproval } from '../approvals/approval-types'
import { vbApprovalService } from '../approvals/approval.service'
import { ChatMessage } from '../chat/chat-types'
import { vbChatService } from '../chat/chat.service'
import { SlackApi } from './slack-api'
import { slackBlocks } from './slack-blocks'
import { vbSlackLogins } from './slack-logins'
import { vbSlackMembers } from './slack-members'
import { vbSlackThreads } from './slack-threads'
import { SLACK_DIRECT_CHAT, SLACK_PATHS, SlackDecision, SlackJob, SlackQuestion, VbSlackThread, VbSlackWorkspace } from './slack-types'

export const vbSlackRelay = (log: FastifyBaseLogger) => ({
    async handle({ job, onStarted }: { job: SlackJob, onStarted: (placeholderTs: string) => Promise<void> }): Promise<void> {
        switch (job.type) {
            case 'question':
                return this.answer({ question: job, onStarted })
            case 'decision':
                return this.decide(job)
            case 'card':
                return this.refreshCard(job)
            case 'say':
                return this.say(job)
            case 'run':
                return this.reportRun(job)
        }
    },
    async answer({ question, onStarted }: { question: SlackQuestion, onStarted: (placeholderTs: string) => Promise<void> }): Promise<void> {
        const workspace = await vbSlackLogins(log).workspaceById({ id: question.workspaceId })
        if (isNil(workspace)) {
            return
        }
        const api = await vbSlackLogins(log).apiForWorkspace(workspace)
        const { channelId, slackUserId, isPrivate } = question
        const replyTs = isPrivate ? question.threadTs : question.threadTs ?? question.ts
        const asker = await vbSlackMembers(log).who({ workspace, slackUserId, permission: Permission.WRITE_FLOW })
        const problem = question.isSharedOutside ? { text: SHARED_TEXT } : asker.type === 'unknown'
            ? { text: UNKNOWN_TEXT, link: { url: await slackPage({ workspace }), label: 'Connect my Slack' } }
            : asker.type === 'not_allowed' ? { text: NOT_ALLOWED_TEXT } : null
        if (!isNil(problem) || asker.type !== 'member') {
            await tellPrivately({ api, question, note: problem ?? { text: NOT_ALLOWED_TEXT } })
            return
        }
        const placeholderTs = await api.post({ channelId, threadTs: replyTs, ...slackBlocks.note({ text: WORKING_TEXT }) })
        await onStarted(placeholderTs)
        const thread = await vbSlackThreads(log).getOrStart({ workspace, userId: asker.userId, channelId, threadTs: replyTs ?? SLACK_DIRECT_CHAT, isPrivate })
        const names = nameBook({ api })
        const text = await names.fill(question.text)
        const message = await vbChatService(log).answerInSlack({
            thread,
            projectId: workspace.projectId,
            text: text.length === 0 ? EMPTY_QUESTION : text,
            earlier: isNil(question.threadTs) ? null : await threadText({ api, question, names, threadTs: question.threadTs, botUserId: workspace.botUserId, placeholderTs }),
        })
        await api.update({ channelId, ts: placeholderTs, ...await answerMessage({ message, thread, projectId: workspace.projectId }) })
        await postCards({ api, workspace, thread, approvalIds: message.approvals, log })
    },
    async decide({ workspaceId, slackUserId, channelId, threadTs, approvalId, isApproved }: SlackDecision): Promise<void> {
        const workspace = await vbSlackLogins(log).workspaceById({ id: workspaceId })
        const approval = isNil(workspace) ? null : await vbApprovalService(log).getOne({ id: approvalId, projectId: workspace.projectId })
        const thread = isNil(approval?.slackThreadId) ? null : await vbSlackThreads(log).getOne({ id: approval.slackThreadId })
        if (isNil(workspace) || isNil(approval) || thread?.workspaceId !== workspace.id || thread.channelId !== channelId) {
            return
        }
        const api = await vbSlackLogins(log).apiForWorkspace(workspace)
        const asker = await vbSlackMembers(log).who({ workspace, slackUserId, permission: Permission.WRITE_RUN })
        if (asker.type !== 'member' || asker.userId !== approval.userId) {
            await api.whisper({ slackUserId, channelId, threadTs, ...slackBlocks.note({ text: asker.type === 'not_allowed' ? NOT_ALLOWED_TEXT : NOT_YOURS_TEXT }) })
            return
        }
        const decision = { id: approval.id, projectId: workspace.projectId, userId: asker.userId }
        if (isApproved && approval.status === 'pending') {
            await updateCard({ api, thread, approval: { ...approval, status: 'running' }, projectId: workspace.projectId })
        }
        await (isApproved ? vbApprovalDecisions(log).approve(decision) : vbApprovalDecisions(log).decline(decision))
        await this.refreshCard({ approvalId, projectId: workspace.projectId })
    },
    async refreshCard({ approvalId, projectId }: { approvalId: string, projectId: string }): Promise<void> {
        const approval = await vbApprovalService(log).getOne({ id: approvalId, projectId })
        const place = await placeOf({ threadId: approval?.slackThreadId ?? null, projectId, log })
        if (!isNil(approval) && !isNil(place)) {
            await updateCard({ ...place, approval, projectId })
        }
    },
    async say({ threadId, projectId, messageAt }: { threadId: string, projectId: string, messageAt: string }): Promise<void> {
        const place = await placeOf({ threadId, projectId, log })
        if (isNil(place)) {
            return
        }
        const { api, thread, workspace } = place
        const conversation = await vbChatService(log).getOrThrow({ id: thread.conversationId, projectId, userId: thread.userId })
        const message = conversation.messages.find((candidate) => candidate.role === 'assistant' && candidate.created === messageAt)
        if (isNil(message)) {
            return
        }
        await api.post({ channelId: thread.channelId, threadTs: threadTsOf(thread), ...await answerMessage({ message, thread, projectId }) })
        await postCards({ api, workspace, thread, approvalIds: message.approvals, log })
    },
    async reportRun({ runId, projectId }: { runId: string, projectId: string }): Promise<void> {
        const approvals = await vbApprovalService(log).listByRun({ projectId, runId })
        const place = await placeOf({ threadId: approvals.find((approval) => !isNil(approval.slackMessageTs))?.slackThreadId ?? null, projectId, log })
        if (isNil(place)) {
            return
        }
        const { api, thread, workspace } = place
        const run = await vbAgentService(log).getRunOrThrow({ id: runId, projectId })
        if (run.status === 'waiting') {
            const approvalIds = approvals.filter((approval) => approval.status === 'pending' && isNil(approval.slackMessageTs)).map((approval) => approval.id)
            await vbApprovalService(log).showInSlack({ ids: approvalIds, projectId, threadId: thread.id })
            await postCards({ api, workspace, thread, approvalIds, log })
            return
        }
        if (run.status === 'running') {
            return
        }
        const last = run.transcript.flatMap((entry) => entry.type === 'text' ? [entry.text] : []).at(-1)
        const text = run.status !== 'succeeded' ? RUN_FAILED_TEXT : last ?? outputText(run.output)
        await api.post({ channelId: thread.channelId, threadTs: threadTsOf(thread), ...await answerMessage({ message: { text, sources: [] }, thread, projectId }) })
    },
    async sayFailed(job: SlackJob): Promise<void> {
        const workspace = job.type === 'question' ? await vbSlackLogins(log).workspaceById({ id: job.workspaceId }) : null
        if (job.type !== 'question' || isNil(workspace) || isNil(job.placeholderTs)) {
            return
        }
        const api = await vbSlackLogins(log).apiForWorkspace(workspace)
        await api.update({ channelId: job.channelId, ts: job.placeholderTs, ...slackBlocks.note({ text: FAILED_TEXT }) })
    },
})

async function placeOf({ threadId, projectId, log }: { threadId: string | null, projectId: string, log: FastifyBaseLogger }): Promise<SlackPlace | null> {
    const thread = isNil(threadId) ? null : await vbSlackThreads(log).getOne({ id: threadId })
    const workspace = isNil(thread) ? null : await vbSlackLogins(log).workspaceById({ id: thread.workspaceId })
    if (isNil(thread) || workspace?.projectId !== projectId) {
        return null
    }
    return { thread, workspace, api: await vbSlackLogins(log).apiForWorkspace(workspace) }
}

async function postCards({ api, workspace, thread, approvalIds, log }: SlackPlace & { approvalIds: string[], log: FastifyBaseLogger }): Promise<void> {
    const { projectId } = workspace
    const service = vbApprovalService(log)
    for (const id of approvalIds) {
        const approval = await service.getOne({ id, projectId })
        if (isNil(approval) || !isNil(approval.slackMessageTs)) {
            continue
        }
        const ts = await api.post({ channelId: thread.channelId, threadTs: threadTsOf(thread), ...await cardMessage({ approval, projectId }) })
        await service.rememberSlackMessage({ id, projectId, ts })
        const latest = await service.getOne({ id, projectId })
        if (!isNil(latest) && latest.status !== approval.status) {
            await updateCard({ api, thread, approval: latest, projectId })
        }
    }
}

async function updateCard({ api, thread, approval, projectId }: { api: SlackApi, thread: VbSlackThread, approval: VbApproval, projectId: string }): Promise<void> {
    if (isNil(approval.slackMessageTs)) {
        return
    }
    await api.update({ channelId: thread.channelId, ts: approval.slackMessageTs, ...await cardMessage({ approval, projectId }) })
}

async function cardMessage({ approval, projectId }: { approval: VbApproval, projectId: string }) {
    return slackBlocks.approval({ approval, status: approval.status, approvalsUrl: await domainHelper.getPublicUrl({ path: `projects/${projectId}/approvals` }) })
}

async function answerMessage({ message, thread, projectId }: { message: Pick<ChatMessage, 'text' | 'sources'>, thread: VbSlackThread, projectId: string }) {
    return slackBlocks.answer({ message, isPrivate: thread.isPrivate, chatUrl: await domainHelper.getPublicUrl({ path: `projects/${projectId}/chat/${thread.conversationId}` }) })
}

async function tellPrivately({ api, question, note }: { api: SlackApi, question: SlackQuestion, note: Parameters<typeof slackBlocks.note>[0] }): Promise<void> {
    const { channelId, slackUserId, threadTs, isPrivate } = question
    const message = slackBlocks.note(note)
    if (isPrivate) {
        await api.post({ channelId, threadTs, ...message })
        return
    }
    await api.whisper({ slackUserId, channelId, threadTs, ...message })
}

async function threadText({ api, question, threadTs, botUserId, placeholderTs, names }: ThreadTextParams): Promise<string | null> {
    const { data: replies } = await tryCatch(() => api.replies({ channelId: question.channelId, threadTs, limit: MAX_THREAD_READ }))
    const others = (replies ?? []).filter((reply) => reply.ts !== question.ts && reply.ts !== placeholderTs && reply.user !== botUserId && reply.text.trim().length > 0).slice(-MAX_THREAD_MESSAGES)
    if (others.length === 0) {
        return null
    }
    const lines = await Promise.all(others.map(async (reply) => `${isNil(reply.user) ? 'Someone' : await names.of(reply.user)}: ${(await names.fill(reply.text)).slice(0, MAX_THREAD_MESSAGE)}`))
    return lines.join('\n')
}

function nameBook({ api }: { api: SlackApi }): NameBook {
    const known = new Map<string, Promise<string>>()
    const lookUp = async (slackUserId: string): Promise<string> => {
        const { data: name } = await tryCatch(() => api.nameOf(slackUserId))
        return name ?? 'Someone'
    }
    const of = (slackUserId: string): Promise<string> => {
        const name = known.get(slackUserId) ?? (known.size < MAX_NAMES ? lookUp(slackUserId) : Promise.resolve('Someone'))
        known.set(slackUserId, name)
        return name
    }
    return {
        of,
        async fill(text) {
            const ids = [...new Set([...text.matchAll(MENTION)].map((match) => match[1]))]
            const names = new Map(await Promise.all(ids.map(async (id): Promise<[string, string]> => [id, await of(id)])))
            return text
                .replace(MENTION, (_whole, id: string) => `@${names.get(id) ?? 'someone'}`)
                .replace(/<#[A-Z0-9]+\|([^>]*)>/g, '#$1')
                .replace(/<(https?:[^>|]+)(?:\|[^>]*)?>/g, '$1')
                .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
                .trim()
        },
    }
}

async function slackPage({ workspace }: { workspace: VbSlackWorkspace }): Promise<string> {
    return domainHelper.getPublicUrl({ path: `projects/${workspace.projectId}/${SLACK_PATHS.page}` })
}

function threadTsOf(thread: VbSlackThread): string | null {
    return thread.threadTs === SLACK_DIRECT_CHAT ? null : thread.threadTs
}

function outputText(output: unknown): string {
    if (typeof output !== 'object' || output === null) {
        return RUN_DONE_TEXT
    }
    const lines = Object.entries(output).map(([name, value]) => `**${name}:** ${typeof value === 'string' ? value : JSON.stringify(value)}`)
    return lines.length === 0 ? RUN_DONE_TEXT : lines.join('\n\n')
}

const MENTION = /<@([A-Z0-9]+)(?:\|[^>]*)?>/g
const MAX_NAMES = 15
const MAX_THREAD_READ = 100
const MAX_THREAD_MESSAGES = 30
const MAX_THREAD_MESSAGE = 1500
const EMPTY_QUESTION = 'Help with this thread.'
const WORKING_TEXT = 'Working on it…'
const FAILED_TEXT = 'Something went wrong while I was working on that. Please try again.'
const SHARED_TEXT = 'I can\'t answer in a channel that is shared with another company. Send me a direct message instead.'
const UNKNOWN_TEXT = 'I don\'t know who you are in VirtuosoBuild yet. Connect your Slack once, then ask me again.'
const NOT_ALLOWED_TEXT = 'You don\'t have access to this in VirtuosoBuild. Ask your team admin.'
const NOT_YOURS_TEXT = 'Only the person who asked can answer this.'
const RUN_FAILED_TEXT = 'The agent could not finish the job. You can see what happened in VirtuosoBuild.'
const RUN_DONE_TEXT = 'The agent finished the job.'

type SlackPlace = { api: SlackApi, workspace: VbSlackWorkspace, thread: VbSlackThread }
type NameBook = { of: (slackUserId: string) => Promise<string>, fill: (text: string) => Promise<string> }
type ThreadTextParams = {
    api: SlackApi
    question: SlackQuestion
    threadTs: string
    botUserId: string
    placeholderTs: string
    names: NameBook
}
