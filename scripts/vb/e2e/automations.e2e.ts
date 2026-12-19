import { expect, Page, test } from '@playwright/test'

test.skip(process.env.VB_E2E_MODE === 'standalone', 'needs the VirtuosoBuild stand-ins; unset VB_E2E_MODE')

const cleanups: (() => Promise<void>)[] = []

test.afterEach(async () => {
    await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()))
})

test('a new app record runs a published automation once', async ({ page, request }) => {
    const auth = { authorization: await signIn({ page, email: OWNER_EMAIL }) }
    const projectId = await projectIdOf({ page })
    const project = await (await request.get(`${APP_URL}/api/v1/projects/${projectId}`, { headers: auth })).json()
    const workspaceId: string = project.externalId
    expect(workspaceId).toBe(WORKSPACE_ID)
    await internalPost({ request, path: 'dev/plan', data: { workspaceId, plan: 'starter' } })

    const runTag = String(Date.now())
    const name = `Ana ${runTag}`
    const subject = `New customer ${runTag}`
    const displayName = `E2E record to email ${runTag}`
    await publishNewFlow({ page, request, auth, projectId, displayName, trigger: importRequest({ displayName, to: `usr_${workspaceId}@vb.test`, subject }).trigger })

    const record = await internalPost({ request, path: 'dev/records', data: { workspaceId, projectId: APP_PROJECT, entity: ENTITY, data: { name } } })
    expect(record.deliveries.length).toBeGreaterThan(0)
    expect(record.deliveries.every((status: number) => status === OK)).toBeTruthy()

    await expect.poll(async () => {
        const inbox = await internalGet({ request, path: `dev/emails/${workspaceId}` })
        return inbox.data.filter((email: { subject: string, html: string }) => email.subject === subject && email.html.includes(name)).length
    }, { timeout: 90_000 }).toBe(1)

    await page.goto('/runs')
    const row = page.getByRole('row').filter({ hasText: displayName })
    await expect(row.first()).toContainText('Succeeded', { timeout: 60_000 })
    await expect(row).toHaveCount(1)
})

test('an editor can publish an automation', async ({ page, request }) => {
    const auth = { authorization: await signIn({ page, email: EDITOR_EMAIL }) }
    const projectId = await projectIdOf({ page })
    const displayName = `E2E editor publish ${Date.now()}`
    const trigger = importRequest({ displayName, to: `usr_${WORKSPACE_ID}@vb.test`, subject: displayName }).trigger
    await publishNewFlow({ page, request, auth, projectId, displayName, trigger })
})

test('a designer sees the no-access message', async ({ page }) => {
    await openSignedIn({ page, email: DESIGNER_EMAIL })
    await expect(page.getByRole('heading', { name: 'You do not have access to automations' })).toBeVisible({ timeout: 60_000 })
    await expect(page.getByRole('link', { name: 'Back to VirtuosoBuild' })).toHaveAttribute('href', new RegExp(`^${ISSUER_URL}/`))
})

async function signIn({ page, email }: { page: Page, email: string }): Promise<string> {
    const apiCall = page.waitForRequest((req) => req.url().startsWith(`${APP_URL}/api/v1/`) && req.headers()['authorization']?.startsWith('Bearer ') === true, { timeout: 90_000 })
    await openSignedIn({ page, email })
    const request = await apiCall
    return request.headers()['authorization']
}

async function openSignedIn({ page, email }: { page: Page, email: string }): Promise<void> {
    await page.goto('/flows')
    await page.waitForURL((url) => url.port === ISSUER_PORT || url.pathname.includes('/projects/'), { timeout: 60_000 })
    if (new URL(page.url()).port === ISSUER_PORT) {
        await page.getByRole('radio', { name: new RegExp(email.replace('.', '\\.')) }).check()
        await page.getByRole('button').first().click()
    }
}

async function publishNewFlow({ page, request, auth, projectId, displayName, trigger }: PublishParams): Promise<string> {
    const created = await request.post(`${APP_URL}/api/v1/flows`, { headers: auth, data: { displayName, projectId } })
    expect(created.ok()).toBeTruthy()
    const flow = await created.json()
    cleanups.push(async () => {
        await request.delete(`${APP_URL}/api/v1/flows/${flow.id}`, { headers: auth })
    })
    const imported = await request.post(`${APP_URL}/api/v1/flows/${flow.id}`, {
        headers: auth,
        data: { type: 'IMPORT_FLOW', request: { displayName, schemaVersion: null, notes: null, trigger } },
    })
    expect(imported.ok()).toBeTruthy()
    await page.goto(`/flows/${flow.id}`)
    await page.getByRole('button', { name: 'Publish', exact: true }).click()
    await expect.poll(async () => {
        const current = await (await request.get(`${APP_URL}/api/v1/flows/${flow.id}`, { headers: auth })).json()
        return current.status
    }, { timeout: 60_000 }).toBe('ENABLED')
    return flow.id
}

async function projectIdOf({ page }: { page: Page }): Promise<string> {
    await page.waitForURL((url) => url.port === APP_PORT && url.pathname.includes('/projects/'), { timeout: 60_000 })
    return new URL(page.url()).pathname.split('/projects/')[1].split('/')[0]
}

async function internalPost({ request, path, data }: InternalCall & { data: unknown }) {
    const response = await request.post(`${ISSUER_URL}/api/internal/automations/${path}`, { headers: INTERNAL_HEADERS, data })
    expect(response.ok()).toBeTruthy()
    return response.json()
}

async function internalGet({ request, path }: InternalCall) {
    const response = await request.get(`${ISSUER_URL}/api/internal/automations/${path}`, { headers: INTERNAL_HEADERS })
    expect(response.ok()).toBeTruthy()
    return response.json()
}

function importRequest({ displayName, to, subject }: { displayName: string, to: string, subject: string }) {
    return {
        displayName,
        schemaVersion: null,
        notes: null,
        trigger: {
            name: 'trigger',
            type: 'PIECE_TRIGGER',
            valid: true,
            displayName: 'New record',
            settings: {
                pieceName: '@activepieces/piece-vb-app-data',
                pieceVersion: '0.1.0',
                triggerName: 'record_created',
                input: { project: APP_PROJECT, entity: ENTITY },
                propertySettings: {},
            },
            nextAction: {
                name: 'step_1',
                type: 'PIECE',
                valid: true,
                displayName: 'Email the owner',
                settings: {
                    pieceName: '@activepieces/piece-vb-email',
                    pieceVersion: '0.1.0',
                    actionName: 'send_email',
                    input: { to, subject, html: 'New customer: {{trigger.data.name}}' },
                    propertySettings: {},
                    errorHandlingOptions: { continueOnFailure: { value: false }, retryOnFailure: { value: false } },
                },
            },
        },
    }
}

type PublishParams = {
    page: Page
    request: InternalCall['request']
    auth: Record<string, string>
    projectId: string
    displayName: string
    trigger: ReturnType<typeof importRequest>['trigger']
}

type InternalCall = { request: Parameters<Parameters<typeof test>[2]>[0]['request'], path: string }

const APP_URL = process.env.VB_E2E_APP_URL ?? 'http://localhost:4200'
const ISSUER_URL = process.env.VB_E2E_ISSUER_URL ?? 'http://localhost:4300'
const APP_PORT = new URL(APP_URL).port
const ISSUER_PORT = new URL(ISSUER_URL).port
const INTERNAL_HEADERS = { authorization: `Bearer ${process.env.VB_E2E_INTERNAL_TOKEN ?? 'vb-dev-internal-token'}` }
const WORKSPACE_ID = 'ws_acme'
const OWNER_EMAIL = 'olive@acme.test'
const EDITOR_EMAIL = 'eddie@acme.test'
const DESIGNER_EMAIL = 'dana@acme.test'
const APP_PROJECT = 'app_crm'
const ENTITY = 'customers'
const OK = 200
