import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { vbToken } from '../../../src/app/vb/auth/vb-token'

const claims = {
    wid: 'ws_1',
    wname: 'Acme Builders',
    email: 'owner@acme.test',
    name: 'Olive Owner',
    role: 'owner',
    per: ['automations:read'],
}

async function setup() {
    const { privateKey, publicKey } = await generateKeyPair('EdDSA', { extractable: true })
    const jwk = await exportJWK(publicKey)
    const keySet = createLocalJWKSet({ keys: [{ ...jwk, kid: 'k1', alg: 'EdDSA' }] })
    const sign = async ({ payload = claims, aud = 'vb-automations', iss = 'vb-web', exp = '10m' }: SignParams = {}) =>
        new SignJWT(payload)
            .setProtectedHeader({ alg: 'EdDSA', kid: 'k1' })
            .setSubject('usr_1')
            .setIssuer(iss)
            .setAudience(aud)
            .setIssuedAt()
            .setExpirationTime(exp)
            .sign(privateKey)
    return { keySet, sign }
}

describe('vbToken', () => {
    it('accepts a valid token and returns its claims', async () => {
        const { keySet, sign } = await setup()
        const result = await vbToken.verify({ token: await sign(), keySet })
        expect(result.sub).toBe('usr_1')
        expect(result.wid).toBe('ws_1')
        expect(result.role).toBe('owner')
    })

    it('spots VirtuosoBuild tokens by alg and issuer', async () => {
        const { sign } = await setup()
        expect(vbToken.isVbToken(await sign())).toBe(true)
        expect(vbToken.isVbToken(await sign({ iss: 'someone-else' }))).toBe(false)
        expect(vbToken.isVbToken('not-a-jwt')).toBe(false)
    })

    it('refuses an expired token', async () => {
        const { keySet, sign } = await setup()
        const token = await sign({ exp: Math.floor(Date.now() / 1000) - 60 })
        await expect(vbToken.verify({ token, keySet })).rejects.toThrow()
    })

    it('refuses the wrong audience', async () => {
        const { keySet, sign } = await setup()
        await expect(vbToken.verify({ token: await sign({ aud: 'other' }), keySet })).rejects.toThrow()
    })

    it('refuses an HS256 token', async () => {
        const { keySet } = await setup()
        const token = await new SignJWT(claims)
            .setProtectedHeader({ alg: 'HS256' })
            .setSubject('usr_1')
            .setIssuer('vb-web')
            .setAudience('vb-automations')
            .setExpirationTime('10m')
            .sign(new TextEncoder().encode('a-shared-secret-that-is-long-enough'))
        await expect(vbToken.verify({ token, keySet })).rejects.toThrow()
    })

    it('refuses a token signed by another key', async () => {
        const { keySet } = await setup()
        const other = await setup()
        await expect(vbToken.verify({ token: await other.sign(), keySet })).rejects.toThrow()
    })

    it('refuses bad claims', async () => {
        const { keySet, sign } = await setup()
        const token = await sign({ payload: { ...claims, role: 'viewer' } })
        await expect(vbToken.verify({ token, keySet })).rejects.toThrow()
    })
})

type SignParams = {
    payload?: Record<string, unknown>
    aud?: string
    iss?: string
    exp?: string | number
}
