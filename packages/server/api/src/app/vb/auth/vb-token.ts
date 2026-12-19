import { ActivepiecesError, ErrorCode, tryCatch, tryCatchSync } from '@activepieces/core-utils'
import { createRemoteJWKSet, decodeJwt, decodeProtectedHeader, jwtVerify, JWTVerifyGetKey } from 'jose'
import { z } from 'zod'

const remoteKeySets = new Map<string, JWTVerifyGetKey>()

export const vbToken = {
    isVbToken(rawToken: string): boolean {
        const { data: header } = tryCatchSync(() => decodeProtectedHeader(rawToken))
        const { data: payload } = tryCatchSync(() => decodeJwt(rawToken))
        return header?.alg === VB_TOKEN_ALGORITHM && payload?.iss === VB_TOKEN_ISSUER
    },
    async verify({ token, keySet }: VerifyParams): Promise<VbClaims> {
        const { data, error } = await tryCatch(() => jwtVerify(token, keySet, {
            issuer: VB_TOKEN_ISSUER,
            audience: VB_TOKEN_AUDIENCE,
            algorithms: [VB_TOKEN_ALGORITHM],
        }))
        if (error !== null) {
            throw invalidToken()
        }
        const parsed = VbClaims.safeParse(data.payload)
        if (!parsed.success) {
            throw invalidToken()
        }
        return parsed.data
    },
    remoteKeySet(jwksUrl: string): JWTVerifyGetKey {
        const existing = remoteKeySets.get(jwksUrl)
        if (existing !== undefined) {
            return existing
        }
        const created = createRemoteJWKSet(new URL(jwksUrl), { cacheMaxAge: JWKS_CACHE_MS, cooldownDuration: JWKS_COOLDOWN_MS })
        remoteKeySets.set(jwksUrl, created)
        return created
    },
}

function invalidToken(): ActivepiecesError {
    return new ActivepiecesError({
        code: ErrorCode.INVALID_BEARER_TOKEN,
        params: { message: 'Sign in again' },
    })
}

const JWKS_CACHE_MS = 60 * 60 * 1000
const JWKS_COOLDOWN_MS = 30 * 1000

export const VB_TOKEN_ISSUER = 'vb-web'
export const VB_TOKEN_AUDIENCE = 'vb-automations'
export const VB_TOKEN_ALGORITHM = 'EdDSA'

export const VbClaims = z.object({
    sub: z.string().min(1),
    wid: z.string().min(1),
    wname: z.string().min(1),
    email: z.email(),
    name: z.string().nullable(),
    role: z.enum(['owner', 'editor']),
    per: z.array(z.string()),
    exp: z.number(),
})
export type VbClaims = z.infer<typeof VbClaims>

type VerifyParams = {
    token: string
    keySet: JWTVerifyGetKey
}
