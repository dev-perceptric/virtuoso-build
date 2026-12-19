import { expect, Page, test } from '@playwright/test'

test.skip(process.env.VB_E2E_MODE !== 'standalone', 'set VB_E2E_MODE=standalone to run against a fork with no VirtuosoBuild app')

test('a new user signs up and gets a private project', async ({ page, request }) => {
    const first = await signUpInBrowser({ page, email: uniqueEmail('cara') })
    await expect(page.getByText('Personal Project').first()).toBeVisible({ timeout: 30_000 })

    const second = await signUpByApi({ request, email: uniqueEmail('ben') })
    expect(second.projectId).not.toBe(first.projectId)
    const crossRead = await request.get(`${APP_URL}/api/v1/projects/${first.projectId}`, { headers: { authorization: `Bearer ${second.token}` } })
    expect(crossRead.ok()).toBeFalsy()
})

test('pieces that need the VirtuosoBuild app are hidden, and the AI piece shows', async ({ request }) => {
    const user = await signUpByApi({ request, email: uniqueEmail('pia') })
    const response = await request.get(`${APP_URL}/api/v1/pieces?projectId=${user.projectId}`, { headers: { authorization: `Bearer ${user.token}` } })
    expect(response.ok()).toBeTruthy()
    const names: string[] = (await response.json()).map((piece: { name: string }) => piece.name)
    expect(names).toContain('@activepieces/piece-slack')
    expect(names.filter((name) => name.startsWith('@activepieces/piece-vb-'))).toEqual(['@activepieces/piece-vb-ai'])
})

test('a published webhook flow answers its caller', async ({ page, request }) => {
    const user = await signUpInBrowser({ page, email: uniqueEmail('wes') })
    const auth = { authorization: `Bearer ${user.token}` }
    const displayName = `E2E webhook ${Date.now()}`
    const created = await request.post(`${APP_URL}/api/v1/flows`, { headers: auth, data: { displayName, projectId: user.projectId } })
    expect(created.ok()).toBeTruthy()
    const flow = await created.json()
    const imported = await request.post(`${APP_URL}/api/v1/flows/${flow.id}`, {
        headers: auth,
        data: { type: 'IMPORT_FLOW', request: { displayName, schemaVersion: null, notes: null, trigger: webhookTrigger() } },
    })
    expect(imported.ok()).toBeTruthy()
    await page.goto(`/flows/${flow.id}`)
    await page.getByRole('button', { name: 'Publish', exact: true }).click()
    await expect.poll(async () => (await (await request.get(`${APP_URL}/api/v1/flows/${flow.id}`, { headers: auth })).json()).status, { timeout: 60_000 }).toBe('ENABLED')

    const answer = await request.post(`${APP_URL}/api/v1/webhooks/${flow.id}/sync`, { data: { hello: 'world' }, timeout: 60_000 })
    expect(answer.ok()).toBeTruthy()
    expect(await answer.json()).toEqual({ echoed: 'world' })
    await request.delete(`${APP_URL}/api/v1/flows/${flow.id}`, { headers: auth })
})

async function signUpInBrowser({ page, email }: { page: Page, email: string }): Promise<SignedUp> {
    const tokenSeen = page.waitForRequest((req) => req.url().includes('/api/v1/') && (req.headers()['authorization'] ?? '').startsWith('Bearer '), { timeout: 60_000 })
    await page.goto('/sign-up')
    await expect(page.getByPlaceholder('email@example.com')).toBeVisible({ timeout: 60_000 })
    if (await page.getByPlaceholder('John').count() === 0) {
        await page.getByText('Sign up', { exact: true }).click()
    }
    await page.getByPlaceholder('John').fill('Test')
    await page.getByPlaceholder('Doe').fill('User')
    await page.getByPlaceholder('email@example.com').fill(email)
    await page.locator('input[type=password]').fill(PASSWORD)
    await page.getByRole('button', { name: 'Sign up' }).click()
    await page.waitForURL((url) => url.pathname.includes('/projects/'), { timeout: 60_000 })
    const token = ((await tokenSeen).headers()['authorization'] ?? '').replace('Bearer ', '')
    const projectId = new URL(page.url()).pathname.split('/projects/')[1].split('/')[0]
    return { token, projectId }
}

async function signUpByApi({ request, email }: { request: Parameters<Parameters<typeof test>[2]>[0]['request'], email: string }): Promise<SignedUp> {
    const response = await request.post(`${APP_URL}/api/v1/authentication/sign-up`, {
        data: { email, password: PASSWORD, firstName: 'Test', lastName: 'User', trackEvents: false, newsLetter: false },
    })
    expect(response.ok()).toBeTruthy()
    const body = await response.json()
    return { token: body.token, projectId: body.projectId }
}

function uniqueEmail(name: string): string {
    return `${name}${Date.now()}${Math.floor(Math.random() * 1000)}@example.test`
}

function webhookTrigger() {
    return {
        name: 'trigger',
        type: 'PIECE_TRIGGER',
        valid: true,
        displayName: 'Catch webhook',
        settings: {
            pieceName: '@activepieces/piece-webhook',
            pieceVersion: '0.3.1',
            triggerName: 'catch_webhook',
            input: { authType: 'none' },
            propertySettings: {},
        },
        nextAction: {
            name: 'step_1',
            type: 'PIECE',
            valid: true,
            displayName: 'Respond',
            settings: {
                pieceName: '@activepieces/piece-webhook',
                pieceVersion: '0.3.1',
                actionName: 'return_response',
                input: { responseType: 'json', fields: { status: 200, headers: {}, body: { echoed: "{{trigger['body']['hello']}}" } }, respond: 'stop' },
                propertySettings: {},
                errorHandlingOptions: { continueOnFailure: { value: false }, retryOnFailure: { value: false } },
            },
        },
    }
}

type SignedUp = { token: string, projectId: string }

const APP_URL = process.env.VB_E2E_APP_URL ?? 'http://localhost:4200'
const PASSWORD = 'Str0ngPassw0rd!'
