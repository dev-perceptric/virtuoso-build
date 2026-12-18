import { ActivepiecesError, ErrorCode, isNil } from '@activepieces/core-utils'
import { Principal, PrincipalType } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { nanoid } from 'nanoid'
import { accessTokenManager } from '../../../../authentication/lib/access-token-manager'

export const authenticateOrThrow = async (log: FastifyBaseLogger, rawToken: string | null): Promise<Principal> => {
    // VB-SEAM: API keys are a paid feature upstream; VirtuosoBuild signs requests with its own tokens.
    if (!isNil(rawToken) && rawToken.startsWith('Bearer sk-')) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHENTICATION,
            params: { message: 'API keys are not supported' },
        })
    }
    if (!isNil(rawToken) && rawToken.startsWith('Bearer ')) {
        const trimBearerPrefix = rawToken.replace('Bearer ', '')
        return accessTokenManager(log).verifyPrincipal(trimBearerPrefix)
    }
    return {
        id: nanoid(),
        type: PrincipalType.UNKNOWN,
    }
}
