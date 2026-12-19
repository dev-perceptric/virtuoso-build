import { HttpError, httpClient, HttpMethod } from '@activepieces/pieces-common'
import { ServerContext } from '@activepieces/pieces-framework'

export const vbClient = (ctx: { server: ServerContext }) => ({
  async registerTrigger(params: VbTriggerScope & { kind: VbTriggerKind, flowId: string, webhookUrl: string }): Promise<VbTriggerSubscription> {
    return send<VbTriggerSubscription>({ server: ctx.server, method: HttpMethod.POST, segments: ['triggers'], body: params })
  },
  async unregisterTrigger(id: string): Promise<void> {
    await send<unknown>({ server: ctx.server, method: HttpMethod.DELETE, segments: ['triggers', id] })
  },
  async listProjects(kind: VbProjectKind): Promise<VbProject[]> {
    const response = await send<{ data: VbProject[] }>({ server: ctx.server, method: HttpMethod.GET, segments: ['projects'], query: { kind } })
    return response.data
  },
  async listEntities(projectId: string): Promise<VbEntity[]> {
    const response = await send<{ data: VbEntity[] }>({ server: ctx.server, method: HttpMethod.GET, segments: ['projects', projectId, 'entities'] })
    return response.data
  },
  async listForms(projectId: string): Promise<VbForm[]> {
    const response = await send<{ data: VbForm[] }>({ server: ctx.server, method: HttpMethod.GET, segments: ['projects', projectId, 'forms'] })
    return response.data
  },
  async samples({ kind, scope, limit }: { kind: VbTriggerKind, scope: VbTriggerScope, limit: number }): Promise<unknown[]> {
    const query = Object.fromEntries(Object.entries({ kind, ...scope, limit: String(limit) }).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
    const response = await send<{ data: unknown[] }>({ server: ctx.server, method: HttpMethod.GET, segments: ['samples'], query })
    return response.data
  },
  async createRecord({ projectId, entity, data, causedByFlowId }: RecordWrite): Promise<VbRecord> {
    return send<VbRecord>({ server: ctx.server, method: HttpMethod.POST, segments: recordPath({ projectId, entity }), body: { data, causedByFlowId } })
  },
  async updateRecord({ projectId, entity, recordId, data, causedByFlowId }: RecordWrite & { recordId: string }): Promise<VbRecord> {
    return send<VbRecord>({ server: ctx.server, method: HttpMethod.POST, segments: [...recordPath({ projectId, entity }), recordId], body: { data, causedByFlowId } })
  },
  async getRecord({ projectId, entity, recordId }: RecordRef): Promise<VbRecord> {
    return send<VbRecord>({ server: ctx.server, method: HttpMethod.GET, segments: [...recordPath({ projectId, entity }), recordId] })
  },
  async deleteRecord({ projectId, entity, recordId, causedByFlowId }: RecordRef & { causedByFlowId: string }): Promise<{ deleted: boolean }> {
    return send<{ deleted: boolean }>({ server: ctx.server, method: HttpMethod.DELETE, segments: [...recordPath({ projectId, entity }), recordId], query: { causedByFlowId } })
  },
  async findRecords({ projectId, entity, field, value, limit }: { projectId: string, entity: string, field?: string, value?: string, limit: number }): Promise<VbRecord[]> {
    const query: Record<string, string> = field && value !== undefined ? { field, value, limit: String(limit) } : { limit: String(limit) }
    const response = await send<{ data: VbRecord[] }>({ server: ctx.server, method: HttpMethod.GET, segments: recordPath({ projectId, entity }), query })
    return response.data
  },
  async getOrder(orderId: string): Promise<Record<string, unknown>> {
    return send<Record<string, unknown>>({ server: ctx.server, method: HttpMethod.GET, segments: ['orders', orderId] })
  },
  async getBooking(bookingId: string): Promise<Record<string, unknown>> {
    return send<Record<string, unknown>>({ server: ctx.server, method: HttpMethod.GET, segments: ['bookings', bookingId] })
  },
  async sendEmail({ to, subject, html, causedByFlowId }: { to: string, subject: string, html: string, causedByFlowId: string }): Promise<{ id: string }> {
    return send<{ id: string }>({ server: ctx.server, method: HttpMethod.POST, segments: ['email', 'send'], body: { to, subject, html, causedByFlowId } })
  },
  async listSocialChannels(): Promise<VbSocialChannel[]> {
    const response = await send<{ data: VbSocialChannel[] }>({ server: ctx.server, method: HttpMethod.GET, segments: ['social', 'channels'] })
    return response.data
  },
  async draftPost({ text, channels, imageUrl, causedByFlowId }: { text: string, channels: string[], imageUrl?: string, causedByFlowId: string }): Promise<VbSocialDraft> {
    return send<VbSocialDraft>({ server: ctx.server, method: HttpMethod.POST, segments: ['social', 'drafts'], body: { text, channels, imageUrl, status: 'draft', causedByFlowId } })
  },
  async ai<T>({ task, input, causedByFlowId }: { task: 'generate' | 'extract' | 'classify', input: Record<string, unknown>, causedByFlowId: string }): Promise<T> {
    return send<T>({ server: ctx.server, method: HttpMethod.POST, segments: ['ai', task], body: { ...input, causedByFlowId } })
  },
  async listAgents(): Promise<VbAgentOption[]> {
    return send<VbAgentOption[]>({ server: ctx.server, method: HttpMethod.GET, area: 'agents', segments: ['engine', 'agents'] })
  },
  async startAgentRun({ agentId, prompt, flowRunId, waitpointId }: { agentId: string, prompt: string, flowRunId: string, waitpointId: string }): Promise<{ id: string, status: string }> {
    return send<{ id: string, status: string }>({ server: ctx.server, method: HttpMethod.POST, area: 'agents', segments: ['engine', 'runs'], body: { agentId, prompt, flowRunId, waitpointId } })
  },
  async siteStats({ projectId, days }: { projectId: string, days: number }): Promise<Record<string, unknown>> {
    return send<Record<string, unknown>>({ server: ctx.server, method: HttpMethod.GET, segments: ['sites', projectId, 'stats'], query: { days: String(days) } })
  },
})

async function send<T>({ server, method, area = 'automations', segments, body, query }: SendParams): Promise<T> {
  const base = server.apiUrl.endsWith('/') ? server.apiUrl : `${server.apiUrl}/`
  try {
    const response = await httpClient.sendRequest<T>({
      method,
      url: `${base}v1/vb/${area}/${segments.map(encodeURIComponent).join('/')}`,
      headers: { Authorization: `Bearer ${server.token}` },
      queryParams: query,
      body,
    })
    return response.body
  }
  catch (error) {
    throw error instanceof HttpError ? vbErrorFrom(error) : error
  }
}

function vbErrorFrom(error: HttpError): VbError {
  const body = error.response.body
  const record = typeof body === 'object' && body !== null && !Array.isArray(body) ? Object.fromEntries(Object.entries(body)) : {}
  const code = typeof record['code'] === 'string' ? record['code'] : 'vb_request_failed'
  const message = typeof record['message'] === 'string' ? record['message'] : `VirtuosoBuild answered ${error.response.status} (${code})`
  return new VbError({ code, status: error.response.status, message })
}

export class VbError extends Error {
  readonly code: string
  readonly status: number

  constructor({ code, status, message }: { code: string, status: number, message: string }) {
    super(message)
    this.name = 'VbError'
    this.code = code
    this.status = status
  }
}

function recordPath({ projectId, entity }: { projectId: string, entity: string }): string[] {
  return ['projects', projectId, 'entities', entity, 'records']
}

type SendParams = {
  server: ServerContext
  method: HttpMethod
  area?: 'automations' | 'agents'
  segments: string[]
  body?: unknown
  query?: Record<string, string>
}

type RecordRef = { projectId: string, entity: string, recordId: string }
type RecordWrite = { projectId: string, entity: string, data: Record<string, unknown>, causedByFlowId: string }
type VbProjectKind = 'app' | 'site'

export type VbTriggerKind =
  | 'record.created' | 'record.updated' | 'record.deleted'
  | 'order.paid' | 'order.refunded' | 'order.shipped'
  | 'booking.created' | 'booking.canceled'
  | 'form.submitted'
  | 'site.published' | 'site.deploy_failed'
export type VbTriggerScope = { projectId?: string, entity?: string, form?: string }
export type VbTriggerSubscription = { id: string, secret: string }
export type VbAgentOption = { id: string, name: string, outputFields: string[] }
export type VbSocialChannel = { id: string, name: string, network: string }
export type VbSocialDraft = { id: string, status: 'draft', channels: string[], text: string }
export type VbProject = { id: string, name: string, kind: VbProjectKind }
export type VbEntity = { name: string, label: string }
export type VbForm = { name: string, label: string }
export type VbRecord = { id: string, entity: string, data: Record<string, unknown>, createdAt: string, updatedAt: string }
