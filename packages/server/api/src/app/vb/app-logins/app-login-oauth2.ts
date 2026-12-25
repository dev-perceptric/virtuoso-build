import { AppConnectionType, OAuth2ConnectionValueWithApp, PlatformOAuth2ConnectionValue } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { OAuth2Service } from '../../app-connection/app-connection-service/oauth2/oauth2-service'
import { oauth2Util } from '../../app-connection/app-connection-service/oauth2/oauth2-util'
import { credentialsOauth2Service } from '../../app-connection/app-connection-service/oauth2/services/credentials-oauth2-service'
import { vbAppLoginService } from './app-login.service'

export const vbAppLoginOAuth2 = (log: FastifyBaseLogger): OAuth2Service<PlatformOAuth2ConnectionValue> => ({
    async claim({ request, ...scope }) {
        const { tokenUrl, clientId } = request
        const clientSecret = await vbAppLoginService(log).secretFor({ tokenUrl, clientId })
        return withoutSecret(await credentialsOauth2Service(log).claim({ ...scope, request: { ...request, clientSecret } }))
    },
    async refresh({ connectionValue, ...scope }) {
        if (!oauth2Util(log).isExpired(connectionValue)) {
            return connectionValue
        }
        const clientSecret = await vbAppLoginService(log).secretFor({ tokenUrl: connectionValue.token_url, clientId: connectionValue.client_id })
        return withoutSecret(await credentialsOauth2Service(log).refresh({
            ...scope,
            connectionValue: { ...connectionValue, type: AppConnectionType.OAUTH2, client_secret: clientSecret },
        }))
    },
})

function withoutSecret({ client_secret: _secret, ...value }: OAuth2ConnectionValueWithApp): PlatformOAuth2ConnectionValue {
    return { ...value, type: AppConnectionType.PLATFORM_OAUTH2 }
}
