import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { afterEach, vi } from 'vitest'
import { databaseConnection } from '../../src/app/database/database-connection'
import { signUpSource } from '../../src/app/vb/sign-up-source/sign-up-source'
import { VbSignUpSourceEntity } from '../../src/app/vb/sign-up-source/sign-up-source.entity'
import { setupTestEnvironment } from '../helpers/test-setup'

const SETUP_TIMEOUT_MS = 120_000
const FROM_PAGE = { utm_source: 'automation-page', utm_content: 'hubspot-page', gclid: 'not-kept' }

let app: FastifyInstance

beforeAll(async () => {
    process.env.AP_ALLOW_OPEN_SIGN_UP = 'true'
    app = await setupTestEnvironment({ fresh: true })
}, SETUP_TIMEOUT_MS)

afterEach(() => {
    vi.restoreAllMocks()
})

afterAll(() => {
    delete process.env.AP_ALLOW_OPEN_SIGN_UP
})

describe('where a sign-up came from', () => {
    it('keeps the source and the page, and nothing else', async () => {
        const account = await signUp({ email: 'first@vb.test', attribution: FROM_PAGE })
        await vi.waitFor(async () => {
            expect(await rowsOf(account.id)).toHaveLength(1)
        })
        const [row] = await rowsOf(account.id)
        expect(row).toMatchObject({ source: 'automation-page', page: 'hubspot-page' })
        expect(JSON.stringify(row)).not.toContain('not-kept')
    })

    it('saves nothing for a sign-up with no source', async () => {
        const save = vi.spyOn(signUpSource, 'save')
        const account = await signUp({ email: 'plain@vb.test' })
        await Promise.all(save.mock.results.map((result) => result.value))
        expect(save).toHaveBeenCalledTimes(1)
        expect(await rowsOf(account.id)).toEqual([])
    })

    it('keeps the first source when saved twice', async () => {
        const account = await signUp({ email: 'twice@vb.test' })
        await signUpSource.save({ userId: account.id, attribution: FROM_PAGE })
        await signUpSource.save({ userId: account.id, attribution: { utm_source: 'other' } })
        const rows = await rowsOf(account.id)
        expect(rows).toHaveLength(1)
        expect(rows[0]).toMatchObject({ source: 'automation-page' })
    })

    it('still signs people up when saving fails', async () => {
        vi.spyOn(signUpSource, 'save').mockRejectedValue(new Error('database is busy'))
        const account = await signUp({ email: 'busy@vb.test', attribution: FROM_PAGE })
        expect(account.id).toBeTruthy()
    })
})

async function signUp({ email, attribution }: { email: string, attribution?: Record<string, string> }): Promise<{ id: string }> {
    const res = await app.inject({
        method: 'POST',
        url: '/api/v1/authentication/sign-up',
        body: { email, password: 'Password1234!', firstName: 'Ada', lastName: 'Test', trackEvents: false, newsLetter: false, attribution },
    })
    expect(res.statusCode).toBe(StatusCodes.OK)
    return res.json<{ id: string }>()
}

function rowsOf(userId: string) {
    return databaseConnection().getRepository(VbSignUpSourceEntity).findBy({ userId })
}
