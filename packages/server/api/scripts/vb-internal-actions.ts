import { randomUUID } from 'crypto'
import { StatusCodes } from 'http-status-codes'

export function createVbWorkspaceActions({ planAiTiers }: { planAiTiers: (workspaceId: string) => string[] }): VbWorkspaceActions {
    const emailLists = new Map<string, string[]>()
    const sentEmails: SentEmail[] = []
    const drafts: SocialDraft[] = []
    const credits = new Map<string, number>()
    const ledger: CreditEntry[] = []

    function allowedRecipients(workspaceId: string): string[] {
        return [`usr_${workspaceId}@vb.test`, ...(emailLists.get(workspaceId) ?? [])].map((address) => address.toLowerCase())
    }

    function sendEmail({ workspaceId, body }: { workspaceId: string, body: Record<string, unknown> }): Reply {
        const to = String(body['to'] ?? '').trim().toLowerCase()
        if (!allowedRecipients(workspaceId).includes(to)) {
            return { status: StatusCodes.FORBIDDEN, body: { code: 'recipient_not_allowed', message: 'You can only send to workspace members, the owner, or addresses on your workspace email list.' } }
        }
        const today = new Date().toISOString().slice(0, DATE_LENGTH)
        const sentToday = sentEmails.filter((email) => email.workspaceId === workspaceId && email.sentAt.startsWith(today)).length
        if (sentToday >= EMAILS_PER_DAY) {
            return { status: StatusCodes.TOO_MANY_REQUESTS, body: { code: 'email_daily_limit', message: `Your workspace can send ${EMAILS_PER_DAY} emails a day.` } }
        }
        const email: SentEmail = { id: `em_${randomUUID()}`, workspaceId, to, subject: String(body['subject'] ?? ''), html: String(body['html'] ?? ''), sentAt: new Date().toISOString() }
        sentEmails.push(email)
        return { status: StatusCodes.OK, body: { id: email.id } }
    }

    function draftPost({ workspaceId, body }: { workspaceId: string, body: Record<string, unknown> }): Reply {
        const channels = Array.isArray(body['channels']) ? body['channels'].map(String) : []
        const draft: SocialDraft = { id: `dr_${randomUUID()}`, workspaceId, status: 'draft', text: String(body['text'] ?? ''), channels, requestedStatus: String(body['status'] ?? '') }
        drafts.push(draft)
        return { status: StatusCodes.CREATED, body: { id: draft.id, status: draft.status, channels: draft.channels, text: draft.text } }
    }

    function runAi({ workspaceId, task, body }: { workspaceId: string, task: string, body: Record<string, unknown> }): Reply {
        const tier = String(body['tier'] ?? 'fast')
        if (!planAiTiers(workspaceId).includes(tier)) {
            return { status: StatusCodes.PAYMENT_REQUIRED, body: { code: 'ai_tier_locked', message: `The ${tier} model needs a paid plan.` } }
        }
        const balance = credits.get(workspaceId) ?? DEFAULT_CREDITS
        if (balance < CREDITS_PER_ACTION) {
            return { status: StatusCodes.PAYMENT_REQUIRED, body: { code: 'insufficient_credits', message: 'Your workspace is out of AI credits.' } }
        }
        credits.set(workspaceId, balance - CREDITS_PER_ACTION)
        ledger.push({ workspaceId, action: 'automation.ai', delta: -CREDITS_PER_ACTION })
        const answer = AI_TASKS[task]?.(body)
        if (answer === undefined || JSON.stringify(body).includes(FAIL_MARKER)) {
            credits.set(workspaceId, (credits.get(workspaceId) ?? 0) + CREDITS_PER_ACTION)
            ledger.push({ workspaceId, action: 'automation.ai.refund', delta: CREDITS_PER_ACTION })
            return { status: StatusCodes.BAD_GATEWAY, body: { code: 'ai_model_error', message: 'The AI model failed. Your credit was refunded.' } }
        }
        return { status: StatusCodes.OK, body: { ...answer, creditsUsed: CREDITS_PER_ACTION, creditsLeft: credits.get(workspaceId) } }
    }

    function handle({ workspaceId, method, segments, body }: HandleParams): Reply | null {
        const route = `${method} ${segments.join('/')}`
        const handlers: Record<string, () => Reply> = {
            'POST email/send': () => sendEmail({ workspaceId, body }),
            'GET social/channels': () => ({ status: StatusCodes.OK, body: { data: SAMPLE_CHANNELS } }),
            'POST social/drafts': () => draftPost({ workspaceId, body }),
            'POST ai/generate': () => runAi({ workspaceId, task: 'generate', body }),
            'POST ai/extract': () => runAi({ workspaceId, task: 'extract', body }),
            'POST ai/classify': () => runAi({ workspaceId, task: 'classify', body }),
        }
        return handlers[route]?.() ?? null
    }

    return {
        handle,
        setEmailList: ({ workspaceId, addresses }) => {
            emailLists.set(workspaceId, addresses.slice(0, EMAIL_LIST_MAX))
        },
        setCredits: ({ workspaceId, credits: amount }) => {
            credits.set(workspaceId, amount)
        },
        credits: (workspaceId) => credits.get(workspaceId) ?? DEFAULT_CREDITS,
        ledger: () => [...ledger],
        spend: ({ workspaceId, action, amount }) => {
            const balance = credits.get(workspaceId) ?? DEFAULT_CREDITS
            if (balance < amount) {
                return false
            }
            credits.set(workspaceId, balance - amount)
            ledger.push({ workspaceId, action, delta: -amount })
            return true
        },
        refund: ({ workspaceId, action, amount }) => {
            credits.set(workspaceId, (credits.get(workspaceId) ?? DEFAULT_CREDITS) + amount)
            ledger.push({ workspaceId, action: `${action}.refund`, delta: amount })
        },
        sentEmails: () => [...sentEmails],
        drafts: () => [...drafts],
    }
}

function generate(body: Record<string, unknown>): Record<string, unknown> {
    return { text: `Draft: ${String(body['prompt'] ?? '')}` }
}

function extract(body: Record<string, unknown>): Record<string, unknown> {
    const text = String(body['text'] ?? '')
    const names = Array.isArray(body['fields']) ? body['fields'].map((field) => typeof field === 'object' && field !== null && 'name' in field ? String(field.name) : '') : []
    const lines = text.split('\n').map((line) => line.split(':')).filter((parts) => parts.length > 1)
    const values = Object.fromEntries(lines.map(([key, ...rest]) => [key.trim().toLowerCase(), rest.join(':').trim()]))
    return { fields: Object.fromEntries(names.filter((name) => name.length > 0).map((name) => [name, values[name.toLowerCase()] ?? null])) }
}

function classify(body: Record<string, unknown>): Record<string, unknown> | undefined {
    const text = String(body['text'] ?? '').toLowerCase()
    const categories = Array.isArray(body['categories']) ? body['categories'].map(String) : []
    if (categories.length === 0) {
        return undefined
    }
    return { category: categories.find((category) => text.includes(category.toLowerCase())) ?? categories[0] }
}

const AI_TASKS: Record<string, (body: Record<string, unknown>) => Record<string, unknown> | undefined> = { generate, extract, classify }
const EMAILS_PER_DAY = 100
const EMAIL_LIST_MAX = 20
const DATE_LENGTH = 10
const DEFAULT_CREDITS = 50
const CREDITS_PER_ACTION = 1
const FAIL_MARKER = '[fail]'
const SAMPLE_CHANNELS = [
    { id: 'ch_linkedin', name: 'Acme', network: 'linkedin' },
    { id: 'ch_instagram', name: 'acme.studio', network: 'instagram' },
]

type Reply = { status: number, body: unknown }
type SentEmail = { id: string, workspaceId: string, to: string, subject: string, html: string, sentAt: string }
type SocialDraft = { id: string, workspaceId: string, status: 'draft', text: string, channels: string[], requestedStatus: string }
type CreditEntry = { workspaceId: string, action: string, delta: number }
type CreditChange = { workspaceId: string, action: string, amount: number }
type HandleParams = { workspaceId: string, method: string, segments: string[], body: Record<string, unknown> }

export type VbWorkspaceActions = {
    handle(params: HandleParams): Reply | null
    setEmailList(params: { workspaceId: string, addresses: string[] }): void
    setCredits(params: { workspaceId: string, credits: number }): void
    credits(workspaceId: string): number
    ledger(): CreditEntry[]
    spend(params: CreditChange): boolean
    refund(params: CreditChange): void
    sentEmails(): SentEmail[]
    drafts(): SocialDraft[]
}
