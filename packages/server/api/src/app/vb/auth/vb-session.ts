import { ActivepiecesError, ErrorCode, isNil } from '@activepieces/core-utils'
import { UserPrincipal } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { system } from '../../helper/system/system'
import { AppSystemProp } from '../../helper/system/system-props'
import { vbProvision } from './provision'
import { vbToken } from './vb-token'

export const vbSession = {
    async authenticate({ log, token }: { log: FastifyBaseLogger, token: string }): Promise<UserPrincipal> {
        const jwksUrl = vbSession.jwksUrl()
        if (isNil(jwksUrl)) {
            throw new ActivepiecesError({
                code: ErrorCode.AUTHENTICATION,
                params: { message: 'VirtuosoBuild sign-in is not set up' },
            })
        }
        const claims = await vbToken.verify({ token, keySet: vbToken.remoteKeySet(jwksUrl) })
        return vbProvision(log).principalFromVb(claims)
    },
    jwksUrl(): string | undefined {
        const configured = system.get(AppSystemProp.VB_JWKS_URL)
        if (!isNil(configured) && configured.length > 0) {
            return configured
        }
        const webUrl = system.get(AppSystemProp.VB_WEB_URL)
        if (isNil(webUrl) || webUrl.length === 0) {
            return undefined
        }
        return `${webUrl.replace(/\/$/, '')}/api/automations/jwks.json`
    },
}
