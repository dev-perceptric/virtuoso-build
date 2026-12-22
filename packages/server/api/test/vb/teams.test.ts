import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { setupTestEnvironment } from '../helpers/test-setup'

const PASSWORD = 'Password1234!'
const SETUP_TIMEOUT_MS = 120_000

let app: FastifyInstance
let ada: Account
let grace: Account
let teamProjectId: string

beforeAll(async () => {
    process.env.AP_ALLOW_OPEN_SIGN_UP = 'true'
    process.env.AP_VB_COMPANY_SPACES = 'true'
    app = await setupTestEnvironment({ fresh: true })
    await signUp({ email: 'operator@vb.test' })
    ada = await signUp({ email: 'ada@acme.test' })
    grace = await signUp({ email: 'grace@globex.test' })
    const project = await call({ account: ada, method: 'POST', url: '/api/v1/projects', body: { displayName: 'Marketing' } })
    expect(project.statusCode).toBe(StatusCodes.CREATED)
    teamProjectId = project.json<{ id: string }>().id
}, SETUP_TIMEOUT_MS)

afterAll(() => {
    delete process.env.AP_ALLOW_OPEN_SIGN_UP
    delete process.env.AP_VB_COMPANY_SPACES
})

describe('teams', () => {
    it('turns roles and team projects on for every company', async () => {
        const platform = await call({ account: ada, method: 'GET', url: `/api/v1/platforms/${ada.platformId}` })
        expect(platform.json<{ plan: Record<string, unknown> }>().plan).toMatchObject({ projectRolesEnabled: true, billedTeamProjectsLimit: null, customPiecesEnabled: false })
        const roles = await call({ account: ada, method: 'GET', url: '/api/v1/project-roles' })
        expect(roles.json<{ data: { name: string }[] }>().data.map((role) => role.name)).toEqual(['Admin', 'Editor', 'Viewer'])
        const flags = await app.inject({ method: 'GET', url: '/api/v1/flags' })
        expect(flags.json()).toMatchObject({ SHOW_PROJECT_MEMBERS: true, VB_COMPANY_SPACES: true })
    })

    it('lets a new person join by signing up with the invitation link', async () => {
        const token = await invite({ email: 'bob@acme.test', role: 'Viewer' })
        const opened = await accept({ token })
        expect(opened.json()).toMatchObject({ registered: false, joined: false })
        const bob = await signUp({ email: 'bob@acme.test', invitationToken: token })
        expect(bob.platformId).toBe(ada.platformId)
        expect(bob.platformRole).toBe('MEMBER')
        const platforms = await call({ account: bob, method: 'GET', url: '/api/v1/platforms' })
        expect(platforms.json<unknown[]>()).toHaveLength(1)
        const projects = await call({ account: bob, method: 'GET', url: '/api/v1/projects' })
        expect(projects.body).toContain(teamProjectId)
        expect(projects.body).not.toContain(ada.projectId)
    })

    it('does not pull a new person in when the inviter opens the link', async () => {
        const token = await invite({ email: 'carol@other.test', role: 'Editor' })
        await accept({ token, account: ada })
        const carol = await signUp({ email: 'carol@other.test' })
        expect(carol.platformId).not.toBe(ada.platformId)
    })

    it('refuses an invitation sent to a different email', async () => {
        const token = await invite({ email: 'dave@acme.test', role: 'Editor' })
        const res = await signUpRequest({ email: 'mallory@evil.test', invitationToken: token })
        expect(res.statusCode).toBeGreaterThanOrEqual(StatusCodes.BAD_REQUEST)
        const again = await signUpRequest({ email: 'mallory@evil.test' })
        expect(again.statusCode).toBe(StatusCodes.OK)
    })

    it('adds someone with a login only after they accept while signed in', async () => {
        const token = await invite({ email: 'grace@globex.test', role: 'Editor' })
        const byInviter = await accept({ token, account: ada })
        expect(byInviter.json()).toMatchObject({ registered: true, joined: false })
        const signedOut = await accept({ token })
        expect(signedOut.json()).toMatchObject({ registered: true, joined: false })
        expect((await signIn('grace@globex.test')).platformId).toBe(grace.platformId)

        const accepted = await accept({ token, account: grace })
        expect(accepted.json()).toMatchObject({ registered: true, joined: true })
        const switched = await call({ account: grace, method: 'POST', url: '/api/v1/authentication/switch-platform', body: { platformId: ada.platformId } })
        expect(switched.statusCode).toBe(StatusCodes.OK)
        const inAcme = switched.json<Account>()
        expect(inAcme.platformId).toBe(ada.platformId)
        const stillOwns = await call({ account: grace, method: 'GET', url: `/api/v1/platforms/${grace.platformId}` })
        expect(stillOwns.statusCode).toBe(StatusCodes.OK)
    })

    it('enforces roles, changes them and removes members', async () => {
        const bob = await signIn('bob@acme.test')
        const asViewer = await createFlow(bob)
        expect(asViewer.statusCode).toBe(StatusCodes.FORBIDDEN)

        const memberId = await memberIdOf('bob@acme.test')
        const byBob = await call({ account: bob, method: 'POST', url: `/api/v1/project-members/${memberId}`, body: { role: 'Admin' } })
        expect(byBob.statusCode).toBe(StatusCodes.FORBIDDEN)
        const promoted = await call({ account: ada, method: 'POST', url: `/api/v1/project-members/${memberId}`, body: { role: 'Editor' } })
        expect(promoted.statusCode).toBe(StatusCodes.OK)
        expect((await createFlow(bob)).statusCode).toBe(StatusCodes.CREATED)

        const byGrace = await call({ account: grace, method: 'DELETE', url: `/api/v1/project-members/${memberId}` })
        expect(byGrace.statusCode).toBeGreaterThanOrEqual(StatusCodes.BAD_REQUEST)
        const removed = await call({ account: ada, method: 'DELETE', url: `/api/v1/project-members/${memberId}` })
        expect(removed.statusCode).toBe(StatusCodes.NO_CONTENT)
        expect((await createFlow(bob)).statusCode).toBe(StatusCodes.FORBIDDEN)
    })

    it('ends the session and keeps the login when someone is removed from the company', async () => {
        const bob = await signIn('bob@acme.test')
        const removed = await call({ account: ada, method: 'DELETE', url: `/api/v1/users/${bob.id}` })
        expect(removed.statusCode).toBe(StatusCodes.NO_CONTENT)
        const stale = await call({ account: bob, method: 'GET', url: '/api/v1/projects' })
        expect(stale.statusCode).toBeGreaterThanOrEqual(StatusCodes.UNAUTHORIZED)
        const back = await signIn('bob@acme.test')
        expect(back.platformId).not.toBe(ada.platformId)
        expect(back.platformRole).toBe('ADMIN')
    })

    it('keeps sign-up closed to strangers when open sign-up is off', async () => {
        process.env.AP_ALLOW_OPEN_SIGN_UP = 'false'
        const stranger = await signUpRequest({ email: 'stranger@else.test' })
        const token = await invite({ email: 'frank@acme.test', role: 'Editor' })
        const invited = await signUpRequest({ email: 'frank@acme.test', invitationToken: token })
        process.env.AP_ALLOW_OPEN_SIGN_UP = 'true'
        expect(stranger.statusCode).toBe(StatusCodes.FORBIDDEN)
        expect(invited.statusCode).toBe(StatusCodes.OK)
    })

    it('lets someone who only joined other companies start their own', async () => {
        const token = await invite({ email: 'erin@acme.test', role: 'Editor' })
        const erin = await signUp({ email: 'erin@acme.test', invitationToken: token })
        const created = await call({ account: erin, method: 'POST', url: '/api/v1/platforms', body: { name: 'Erin Studio' } })
        expect(created.statusCode).toBeLessThan(StatusCodes.BAD_REQUEST)
        expect(created.json<Account>().platformId).not.toBe(ada.platformId)
    })
})

async function signUpRequest({ email, invitationToken }: { email: string, invitationToken?: string }) {
    return app.inject({
        method: 'POST',
        url: '/api/v1/authentication/sign-up',
        body: { email, password: PASSWORD, firstName: 'Test', lastName: 'Person', trackEvents: false, newsLetter: false, invitationToken },
    })
}

async function signUp(params: { email: string, invitationToken?: string }): Promise<Account> {
    const res = await signUpRequest(params)
    expect(res.statusCode).toBe(StatusCodes.OK)
    return res.json<Account>()
}

async function signIn(email: string): Promise<Account> {
    const res = await app.inject({ method: 'POST', url: '/api/v1/authentication/sign-in', body: { email, password: PASSWORD } })
    expect(res.statusCode).toBe(StatusCodes.OK)
    return res.json<Account>()
}

async function invite({ email, role }: { email: string, role: string }): Promise<string> {
    const res = await call({ account: ada, method: 'POST', url: '/api/v1/user-invitations', body: { type: 'PROJECT', email, projectId: teamProjectId, projectRole: role } })
    expect(res.statusCode).toBe(StatusCodes.CREATED)
    const token = new URL(res.json<{ link: string }>().link).searchParams.get('token')
    expect(token).not.toBeNull()
    return token ?? ''
}

async function accept({ token, account }: { token: string, account?: Account }) {
    return app.inject({
        method: 'POST',
        url: '/api/v1/user-invitations/accept',
        headers: account === undefined ? {} : { authorization: `Bearer ${account.token}` },
        body: { invitationToken: token },
    })
}

async function memberIdOf(email: string): Promise<string> {
    const res = await call({ account: ada, method: 'GET', url: `/api/v1/project-members?projectId=${teamProjectId}` })
    const member = res.json<{ data: { id: string, user: { email: string } }[] }>().data.find((item) => item.user.email === email)
    expect(member).toBeDefined()
    return member?.id ?? ''
}

async function createFlow(account: Account) {
    return call({ account, method: 'POST', url: '/api/v1/flows', body: { displayName: 'Flow', projectId: teamProjectId } })
}

async function call({ account, method, url, body }: { account: Account, method: 'GET' | 'POST' | 'DELETE', url: string, body?: Record<string, unknown> }) {
    return app.inject({ method, url, headers: { authorization: `Bearer ${account.token}` }, ...(body === undefined ? {} : { body }) })
}

type Account = {
    id: string
    token: string
    platformId: string
    projectId: string
    platformRole: string
}
