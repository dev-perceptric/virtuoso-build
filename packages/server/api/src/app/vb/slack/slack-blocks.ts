import { isNil } from '@activepieces/core-utils'
import { ApprovalStatus, ApprovalView } from '../approvals/approval-types'
import { ChatMessage } from '../chat/chat-types'
import { SlackBlock } from './slack-api'
import { SLACK_ACTIONS } from './slack-types'

export const slackBlocks = {
    escape(text: string): string {
        return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    },
    note({ text, link }: { text: string, link?: { url: string, label: string } }): SlackMessage {
        const plain = slackBlocks.escape(text)
        const section: SlackBlock = { type: 'section', text: { type: 'mrkdwn', text: plain } }
        if (isNil(link)) {
            return { text: plain, blocks: [section] }
        }
        return {
            text: plain,
            blocks: [section, { type: 'actions', elements: [{ type: 'button', action_id: SLACK_ACTIONS.open, style: 'primary', url: link.url, text: { type: 'plain_text', text: link.label } }] }],
        }
    },
    answer({ message, chatUrl, isPrivate }: { message: Pick<ChatMessage, 'text' | 'sources'>, chatUrl: string, isPrivate: boolean }): SlackMessage {
        const isCut = message.text.length > MAX_ANSWER
        const text = withoutAlerts(isCut ? `${message.text.slice(0, MAX_ANSWER)}…` : message.text)
        const sources = message.sources.map((source) => {
            const label = `${source.number}. ${slackBlocks.escape(short({ text: source.title, max: 60 }))}`
            return isNil(source.url) || !source.url.startsWith('https://') ? label : `<${source.url.replace(/[<>|]/g, encodeURIComponent)}|${label}>`
        })
        const rest = Math.max(0, sources.length - MAX_SOURCES)
        const footer = [
            ...(sources.length === 0 ? [] : [`Sources: ${sources.slice(0, MAX_SOURCES).join('  ·  ')}${rest > 0 ? `  ·  and ${rest} more` : ''}`]),
            ...(isPrivate || isCut ? [`<${chatUrl}|${isCut ? 'Read the whole answer' : 'Open'} in VirtuosoBuild>`] : []),
        ]
        return {
            text: slackBlocks.escape(short({ text: message.text, max: MAX_PREVIEW })),
            blocks: [
                { type: 'markdown', text },
                ...footer.map((line): SlackBlock => ({ type: 'context', elements: [{ type: 'mrkdwn', text: line }] })),
            ],
        }
    },
    approval({ approval, status, approvalsUrl }: { approval: Pick<ApprovalView, 'id' | 'title' | 'connectionName' | 'agentName' | 'details'>, status: ApprovalStatus, approvalsUrl: string }): SlackMessage {
        const title = short({ text: approval.title, max: 150 })
        const about = [isNil(approval.agentName) ? null : `Agent: ${approval.agentName}`, isNil(approval.connectionName) ? null : `Login: ${approval.connectionName}`].filter((line) => !isNil(line))
        const shown = approval.details.slice(0, MAX_DETAILS)
        const isCut = approval.details.length > MAX_DETAILS || shown.some((detail) => detail.value.length > MAX_DETAIL)
        const details = shown.map((detail): SlackBlock => ({
            type: 'section',
            text: { type: 'mrkdwn', text: `*${slackBlocks.escape(short({ text: detail.label, max: 80 }))}*\n${slackBlocks.escape(short({ text: detail.value, max: MAX_DETAIL }))}` },
        }))
        const buttons: SlackBlock = {
            type: 'actions',
            elements: [
                { type: 'button', action_id: SLACK_ACTIONS.approve, style: 'primary', value: approval.id, text: { type: 'plain_text', text: 'Approve' } },
                { type: 'button', action_id: SLACK_ACTIONS.decline, value: approval.id, text: { type: 'plain_text', text: 'Decline' } },
            ],
        }
        return {
            text: slackBlocks.escape(`${status === 'pending' ? 'Needs your approval' : STATUS_WORDS[status]}: ${title}`),
            blocks: [
                { type: 'section', text: { type: 'mrkdwn', text: `${status === 'pending' ? 'Needs your approval' : STATUS_WORDS[status]}\n*${slackBlocks.escape(title)}*` } },
                ...(about.length === 0 ? [] : [{ type: 'context', elements: [{ type: 'plain_text', text: short({ text: about.join('  ·  '), max: 300 }) }] }]),
                ...details,
                ...(isCut ? [{ type: 'context', elements: [{ type: 'mrkdwn', text: `This is not all of it. <${approvalsUrl}|See the whole action in VirtuosoBuild>` }] }] : []),
                ...(status === 'pending' ? [buttons] : []),
            ],
        }
    },
}

function withoutAlerts(text: string): string {
    return text.replace(/<(?=[!@#])/g, '<\u200b')
}

function short({ text, max }: { text: string, max: number }): string {
    return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

const MAX_ANSWER = 11_000
const MAX_PREVIEW = 300
const MAX_SOURCES = 8
const MAX_DETAILS = 12
const MAX_DETAIL = 600
const STATUS_WORDS: Record<ApprovalStatus, string> = {
    pending: 'Needs your approval',
    running: 'Approved, working on it…',
    done: 'Approved and done',
    failed: 'Approved, but it did not work',
    declined: 'Declined, nothing was done',
    expired: 'Not answered in time, nothing was done',
}

export type SlackMessage = { text: string, blocks: SlackBlock[] }
