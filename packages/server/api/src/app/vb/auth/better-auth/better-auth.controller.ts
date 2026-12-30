import { ActivepiecesError, ErrorCode, isNil } from '@activepieces/core-utils'
import { AttributionParams, PrincipalType, UserIdentityProvider } from '@activepieces/shared'
import { fromNodeHeaders } from 'better-auth/node'
import { FastifyReply, FastifyRequest } from 'fastify'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { authenticationSideEffects } from '../../../authentication/authentication-side-effects'
import { authenticationService } from '../../../authentication/authentication.service'
import { turnstile } from '../../../authentication/lib/turnstile'
import { userIdentityService } from '../../../authentication/user-identity/user-identity-service'
import { securityAccess } from '../../../core/security/authorization/fastify-security'
import { authnRateLimit } from '../../../core/security/rate-limit'
import { networkUtils } from '../../../helper/network-utils'
import { rejectedPromiseHandler } from '../../../helper/promise-handler'
import { platformUtils } from '../../../platform/platform.utils'
import { userService } from '../../../user/user-service'
import { signUpSource } from '../../sign-up-source/sign-up-source'
import { betterAuthServer } from './better-auth'

export const betterAuthController: FastifyPluginAsyncZod = async (app) => {
    app.addHook('onRequest', async () => {
        if (!betterAuthServer.isEnabled()) {
            throw notFound()
        }
    })

    app.post('/token', TokenRequest, async (request) => {
        const session = await readSession(request)
        const identity = isNil(session) ? null : await userIdentityService(request.log).getOneOrFail({ id: session.user.id })
        if (isNil(session) || isNil(identity) || (session.session.tokenVersion ?? null) !== (identity.tokenVersion ?? null)) {
            throw new ActivepiecesError({ code: ErrorCode.SESSION_EXPIRED, params: { message: 'Sign in again' } })
        }
        const { response, signedUp } = await authenticationService(request.log).signInWithProvenIdentity({
            identity,
            predefinedPlatformId: await platformUtils.getPlatformIdForRequest(request),
        })
        if (signedUp && !isNil(response.platformId)) {
            rejectedPromiseHandler(signUpSource.save({ userId: response.id, attribution: request.body?.attribution }), request.log)
        }
        authenticationSideEffects(request.log).onSignIn({ response, signedUp, method: identity.provider, ip: networkUtils.clientIp(request) })
        return response
    })

    app.get('/account', AccountRequest, async (request) => {
        const user = await userService(request.log).getOneOrFail({ id: request.principal.id })
        const identity = await userIdentityService(request.log).getOneOrFail({ id: user.identityId })
        return {
            hasPassword: identity.provider === UserIdentityProvider.EMAIL,
            twoStepLogin: identity.twoFactorEnabled === true,
            googleAvailable: betterAuthServer.isGoogleConfigured(),
            googleConnected: await betterAuthServer.isGoogleConnected({ identityId: identity.id }),
        }
    })

    app.get('/*', ReadRequest, async (request, reply) => forward({ request, reply, path: request.params['*'], allowed: GET_PATHS }))

    app.post('/*', WriteRequest, async (request, reply) => {
        const path = request.params['*']
        if (CAPTCHA_PATHS.includes(path)) {
            await turnstile.assertSolved({ token: request.body?.captchaToken, remoteIp: networkUtils.clientIp(request), log: request.log })
        }
        if (PASSWORD_PATHS.includes(path)) {
            await refreshPassword({ request, email: request.body?.email })
        }
        return forward({ request, reply, path, allowed: POST_PATHS })
    })
}

async function forward({ request, reply, path, allowed }: ForwardParams): Promise<FastifyReply> {
    if (!allowed.includes(path)) {
        throw notFound()
    }
    const { search } = new URL(request.url, betterAuthServer.origin())
    const server = await betterAuthServer.get()
    const response = await server.handler(new Request(`${betterAuthServer.origin()}${betterAuthServer.BASE_PATH}/${path}${search}`, {
        method: request.method,
        headers: headersFor(request),
        ...(request.method === 'POST' ? { body: JSON.stringify(request.body ?? {}) } : {}),
    }))
    response.headers.forEach((value, key) => reply.header(key, value))
    return reply.status(response.status).send(await response.text())
}

async function readSession(request: FastifyRequest) {
    const server = await betterAuthServer.get()
    return server.api.getSession({ headers: headersFor(request) })
}

async function refreshPassword({ request, email }: { request: FastifyRequest, email: string | undefined }): Promise<void> {
    const identity = isNil(email)
        ? await signedInIdentity(request)
        : await userIdentityService(request.log).getIdentityByEmail(email)
    if (!isNil(identity)) {
        await betterAuthServer.copyPasswordToBetterAuth(identity)
    }
}

async function signedInIdentity(request: FastifyRequest) {
    const session = await readSession(request)
    return isNil(session) ? null : userIdentityService(request.log).getOneOrFail({ id: session.user.id })
}

function headersFor(request: FastifyRequest): Headers {
    const headers = fromNodeHeaders(request.headers)
    headers.delete('content-length')
    headers.delete('transfer-encoding')
    headers.set(betterAuthServer.CLIENT_IP_HEADER, networkUtils.clientIp(request))
    return headers
}

function notFound(): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'route', message: 'Not found' } })
}

const GET_PATHS = ['get-session', 'list-accounts', 'callback/google']
const POST_PATHS = [
    'sign-in/email',
    'sign-in/social',
    'sign-out',
    'link-social',
    'request-password-reset',
    'reset-password',
    'two-factor/enable',
    'two-factor/disable',
    'two-factor/verify-totp',
    'two-factor/verify-backup-code',
    'two-factor/generate-backup-codes',
]
const CAPTCHA_PATHS = ['sign-in/email', 'request-password-reset', 'reset-password']
const PASSWORD_PATHS = ['sign-in/email', 'two-factor/enable', 'two-factor/disable', 'two-factor/generate-backup-codes']

const WildcardParams = z.object({ '*': z.string() })

const TokenRequest = {
    config: {
        security: securityAccess.public(),
        rateLimit: authnRateLimit,
    },
    schema: {
        body: z.object({ attribution: AttributionParams.optional() }).nullish(),
    },
}

const AccountRequest = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER]),
    },
}

const ReadRequest = {
    config: {
        security: securityAccess.public(),
    },
    schema: {
        params: WildcardParams,
    },
}

const WriteRequest = {
    config: {
        security: securityAccess.public(),
        rateLimit: authnRateLimit,
    },
    schema: {
        params: WildcardParams,
        body: z.looseObject({ email: z.string().optional(), captchaToken: z.string().optional() }).nullish(),
    },
}

type ForwardParams = {
    request: FastifyRequest
    reply: FastifyReply
    path: string
    allowed: string[]
}
