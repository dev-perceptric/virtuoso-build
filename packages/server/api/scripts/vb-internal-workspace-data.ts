import { createHmac, randomBytes, randomUUID } from 'crypto'
import { StatusCodes } from 'http-status-codes'

export function createVbWorkspaceData(): VbWorkspaceData {
    const subscriptions = new Map<string, Subscription>()
    const records = new Map<string, StoredRecord>()

    function registerTrigger({ workspaceId, body }: { workspaceId: string, body: Record<string, unknown> }): Reply {
        const kind = stringOf(body['kind'])
        const webhookUrl = stringOf(body['webhookUrl'])
        const flowId = stringOf(body['flowId'])
        if (!kind || !webhookUrl || !flowId) {
            return { status: StatusCodes.BAD_REQUEST, body: { error: 'kind, flowId and webhookUrl are required' } }
        }
        const subscription: Subscription = {
            id: `sub_${randomUUID()}`,
            secret: `whsec_${randomBytes(SECRET_BYTES).toString('hex')}`,
            workspaceId,
            kind,
            flowId,
            webhookUrl,
            projectId: stringOf(body['projectId']),
            entity: stringOf(body['entity']),
            form: stringOf(body['form']),
        }
        subscriptions.set(subscription.id, subscription)
        return { status: StatusCodes.CREATED, body: { id: subscription.id, secret: subscription.secret } }
    }

    function unregisterTrigger({ workspaceId, id }: { workspaceId: string, id: string }): Reply {
        const subscription = subscriptions.get(id)
        if (subscription?.workspaceId === workspaceId) {
            subscriptions.delete(id)
        }
        return { status: StatusCodes.OK, body: { deleted: true } }
    }

    function recordsOf({ workspaceId, projectId, entity }: { workspaceId: string, projectId: string, entity: string }): StoredRecord[] {
        return [...records.values()].filter((record) => record.workspaceId === workspaceId && record.projectId === projectId && record.entity === entity)
    }

    function writeRecord({ workspaceId, projectId, entity, recordId, body }: { workspaceId: string, projectId: string, entity: string, recordId?: string, body: Record<string, unknown> }): Reply {
        const now = new Date().toISOString()
        const existing = recordId === undefined ? undefined : records.get(recordId)
        if (recordId !== undefined && (existing === undefined || existing.workspaceId !== workspaceId)) {
            return { status: StatusCodes.NOT_FOUND, body: { error: 'record not found' } }
        }
        const data = objectOf(body['data'])
        const record: StoredRecord = {
            id: existing?.id ?? `rec_${randomUUID()}`,
            workspaceId,
            projectId,
            entity,
            data: { ...(existing?.data ?? {}), ...data },
            createdAt: existing?.createdAt ?? now,
            updatedAt: now,
            causedByFlowId: stringOf(body['causedByFlowId']),
        }
        records.set(record.id, record)
        return { status: existing === undefined ? StatusCodes.CREATED : StatusCodes.OK, body: publicRecord(record) }
    }

    function handle({ workspaceId, method, segments, query, body }: HandleParams): Reply {
        const [head, id, , entity, , recordId] = segments
        const projectId = id
        const route = `${method} ${segments.map((segment, index) => DYNAMIC_POSITIONS[head]?.includes(index) ? ':' : segment).join('/')}`
        const handlers: Record<string, () => Reply> = {
            'GET projects': () => ({ status: StatusCodes.OK, body: { data: SAMPLE_PROJECTS.filter((project) => query['kind'] === undefined || project.kind === query['kind']) } }),
            'GET projects/:/entities': () => ({ status: StatusCodes.OK, body: { data: SAMPLE_ENTITIES } }),
            'GET projects/:/forms': () => ({ status: StatusCodes.OK, body: { data: SAMPLE_FORMS } }),
            'GET samples': () => ({ status: StatusCodes.OK, body: { data: [SAMPLE_EVENT_DATA[query['kind'] ?? ''] ?? {}] } }),
            'POST triggers': () => registerTrigger({ workspaceId, body }),
            'DELETE triggers/:': () => unregisterTrigger({ workspaceId, id }),
            'GET projects/:/entities/:/records': () => ({ status: StatusCodes.OK, body: { data: recordsOf({ workspaceId, projectId, entity }).filter((record) => query['field'] === undefined || String(record.data[query['field']]) === query['value']).slice(0, Number(query['limit'] ?? DEFAULT_LIMIT)).map(publicRecord) } }),
            'POST projects/:/entities/:/records': () => writeRecord({ workspaceId, projectId, entity, body }),
            'GET projects/:/entities/:/records/:': () => {
                const record = records.get(recordId)
                return record?.workspaceId === workspaceId ? { status: StatusCodes.OK, body: publicRecord(record) } : { status: StatusCodes.NOT_FOUND, body: { error: 'record not found' } }
            },
            'POST projects/:/entities/:/records/:': () => writeRecord({ workspaceId, projectId, entity, recordId, body }),
            'DELETE projects/:/entities/:/records/:': () => {
                const record = records.get(recordId)
                const deleted = record?.workspaceId === workspaceId && records.delete(recordId)
                return { status: StatusCodes.OK, body: { deleted } }
            },
            'GET orders/:': () => ({ status: StatusCodes.OK, body: { ...SAMPLE_EVENT_DATA['order.paid'], id } }),
            'GET bookings/:': () => ({ status: StatusCodes.OK, body: { ...SAMPLE_EVENT_DATA['booking.created'], id } }),
            'GET sites/:/stats': () => ({ status: StatusCodes.OK, body: { siteId: projectId, days: Number(query['days'] ?? DEFAULT_STATS_DAYS), views: SAMPLE_VIEWS, visitors: SAMPLE_VISITORS } }),
        }
        return handlers[route]?.() ?? { status: StatusCodes.NOT_FOUND, body: { error: 'not found' } }
    }

    async function emit({ workspaceId, kind, data, projectId, entity, form }: EmitParams): Promise<number[]> {
        const targets = [...subscriptions.values()].filter((subscription) => subscription.workspaceId === workspaceId
            && subscription.kind === kind
            && (subscription.projectId === undefined || subscription.projectId === projectId)
            && (subscription.entity === undefined || subscription.entity === entity)
            && (subscription.form === undefined || subscription.form === form))
        return Promise.all(targets.map(async (subscription) => {
            const body = JSON.stringify({ event: { id: `evt_${randomUUID()}`, kind, occurredAt: new Date().toISOString(), data } })
            const timestamp = String(Math.floor(Date.now() / MS_PER_SECOND))
            const signature = createHmac('sha256', subscription.secret).update(`${timestamp}.${body}`).digest('hex')
            const response = await fetch(subscription.webhookUrl, {
                method: 'POST',
                headers: { 'content-type': 'application/json', 'x-vb-timestamp': timestamp, 'x-vb-signature': signature },
                body,
            })
            return response.status
        }))
    }

    return {
        handle,
        emit,
        subscriptions: () => [...subscriptions.values()],
        records: () => [...records.values()],
    }
}

function publicRecord(record: StoredRecord): Record<string, unknown> {
    return { id: record.id, entity: record.entity, data: record.data, createdAt: record.createdAt, updatedAt: record.updatedAt }
}

function stringOf(value: unknown): string | undefined {
    return typeof value === 'string' && value.length > 0 ? value : undefined
}

function objectOf(value: unknown): Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : {}
}

const SECRET_BYTES = 24
const MS_PER_SECOND = 1000
const DEFAULT_LIMIT = 10
const DEFAULT_STATS_DAYS = 30
const SAMPLE_VIEWS = 1280
const SAMPLE_VISITORS = 734
const DYNAMIC_POSITIONS: Record<string, number[]> = { projects: [1, 3, 5], triggers: [1], orders: [1], bookings: [1], sites: [1] }
const SAMPLE_PROJECTS = [
    { id: 'app_crm', name: 'Client CRM', kind: 'app' },
    { id: 'site_main', name: 'Marketing site', kind: 'site' },
]
const SAMPLE_ENTITIES = [
    { name: 'customers', label: 'Customers' },
    { name: 'deals', label: 'Deals' },
]
const SAMPLE_FORMS = [
    { name: 'contact', label: 'Contact us' },
    { name: 'newsletter', label: 'Newsletter' },
]
const SAMPLE_EVENT_DATA: Record<string, Record<string, unknown>> = {
    'record.created': { id: 'rec_1', entity: 'customers', data: { name: 'Ada Lovelace' }, createdAt: '2026-12-18T10:00:00Z', updatedAt: '2026-12-18T10:00:00Z' },
    'order.paid': { id: 'ord_1', number: '1001', status: 'paid', currency: 'USD', totalCents: 4900 },
    'booking.created': { id: 'bkg_1', status: 'confirmed', service: 'Intro call', startsAt: '2026-12-20T15:00:00Z' },
    'form.submitted': { id: 'sub_1', form: 'contact', fields: { email: 'ada@example.com' } },
    'site.published': { siteId: 'site_main', deployId: 'dep_1', url: 'https://example.com' },
}

type Reply = { status: number, body: unknown }

type Subscription = {
    id: string
    secret: string
    workspaceId: string
    kind: string
    flowId: string
    webhookUrl: string
    projectId?: string
    entity?: string
    form?: string
}

type StoredRecord = {
    id: string
    workspaceId: string
    projectId: string
    entity: string
    data: Record<string, unknown>
    createdAt: string
    updatedAt: string
    causedByFlowId?: string
}

type HandleParams = {
    workspaceId: string
    method: string
    segments: string[]
    query: Record<string, string>
    body: Record<string, unknown>
}

type EmitParams = {
    workspaceId: string
    kind: string
    data: unknown
    projectId?: string
    entity?: string
    form?: string
}

export type VbWorkspaceData = {
    handle(params: HandleParams): Reply
    emit(params: EmitParams): Promise<number[]>
    subscriptions(): Subscription[]
    records(): StoredRecord[]
}
