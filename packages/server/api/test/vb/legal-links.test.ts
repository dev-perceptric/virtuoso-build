import { ApFlagId } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { setupTestEnvironment } from '../helpers/test-setup'

const SETUP_TIMEOUT_MS = 120_000
const TERMS = 'https://virtuosobuild.com/terms/'
const PRIVACY = 'https://virtuosobuild.com/privacy/'

let app: FastifyInstance

beforeAll(async () => {
    app = await setupTestEnvironment({ fresh: true })
}, SETUP_TIMEOUT_MS)

afterEach(() => {
    delete process.env.AP_VB_TERMS_URL
    delete process.env.AP_VB_PRIVACY_URL
})

describe('Terms and privacy links', () => {
    it('are empty until our own pages are set', async () => {
        expect(await links()).toEqual({ terms: null, privacy: null })
        process.env.AP_VB_TERMS_URL = ''
        process.env.AP_VB_PRIVACY_URL = ''
        expect(await links()).toEqual({ terms: null, privacy: null })
    })

    it('point to our own pages once they are set', async () => {
        process.env.AP_VB_TERMS_URL = TERMS
        process.env.AP_VB_PRIVACY_URL = PRIVACY
        expect(await links()).toEqual({ terms: TERMS, privacy: PRIVACY })
    })
})

async function links(): Promise<{ terms: unknown, privacy: unknown }> {
    const flags = (await app.inject({ method: 'GET', url: '/api/v1/flags' })).json<Record<string, unknown>>()
    return { terms: flags[ApFlagId.TERMS_OF_SERVICE_URL], privacy: flags[ApFlagId.PRIVACY_POLICY_URL] }
}
