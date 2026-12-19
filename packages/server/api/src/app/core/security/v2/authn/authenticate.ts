import { ActivepiecesError, ErrorCode, isNil } from '@activepieces/core-utils'
import { Principal, PrincipalType } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { nanoid } from 'nanoid'
import { accessTokenManager } from '../../../../authentication/lib/access-token-manager'
import { system } from '../../../../helper/system/system'
import { AppSystemProp } from '../../../../helper/system/system-props'
import { vbProvision } from '../../../../vb/auth/provision'
import { vbToken } from '../../../../vb/auth/vb-token'

export const authenticateOrThrow = async (log: FastifyBaseLogger, rawToken: string | null): Promise<Principal> => {
    // VB-SEAM: people sign in with VirtuosoBuild tokens; API keys are a paid feature upstream and are refused.
    if (!isNil(rawToken) && rawToken.startsWith('Bearer sk-')) {
        throw authenticationError('API keys are not supported')
    }
    if (!isNil(rawToken) && rawToken.startsWith('Bearer ')) {
        const token = rawToken.replace('Bearer ', '')
        if (vbToken.isVbToken(token)) {
            return authenticateVbToken({ log, token })
        }
        const principal = await accessTokenManager(log).verifyPrincipal(token)
        if (vbOnly() && principal.type !== PrincipalType.ENGINE && principal.type !== PrincipalType.WORKER) {
            throw authenticationError('Sign in again')
        }
        return principal
    }
    return {
        id: nanoid(),
        type: PrincipalType.UNKNOWN,
    }
}

async function authenticateVbToken({ log, token }: { log: FastifyBaseLogger, token: string }): Promise<Principal> {
    const jwksUrl = system.get(AppSystemProp.VB_JWKS_URL)
    if (isNil(jwksUrl) || jwksUrl.length === 0) {
        throw authenticationError('VirtuosoBuild sign-in is not set up')
    }
    const claims = await vbToken.verify({ token, keySet: vbToken.remoteKeySet(jwksUrl) })
    return vbProvision(log).principalFromVb(claims)
}

function vbOnly(): boolean {
    return system.get(AppSystemProp.VB_AUTH_MODE) === 'vb_only'
}

function authenticationError(message: string): ActivepiecesError {
    return new ActivepiecesError({
        code: ErrorCode.AUTHENTICATION,
        params: { message },
    })
}
