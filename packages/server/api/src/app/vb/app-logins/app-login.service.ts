import { ActivepiecesError, apId, ErrorCode, isNil } from '@activepieces/core-utils'
import { OAuth2Property, OAuth2Props, PieceMetadataModelSummary, PropertyType } from '@activepieces/pieces-framework'
import { OAuth2GrantType } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { repoFactory } from '../../core/db/repo-factory'
import { transaction } from '../../core/db/transaction'
import { encryptUtils } from '../../helper/encryption'
import { pieceMetadataService } from '../../pieces/metadata/piece-metadata-service'
import { VbAppLoginEntity } from './app-login.entity'
import { ownServices } from './own-services'
import { tokenHost } from './token-host'

const loginRepo = repoFactory(VbAppLoginEntity)

export const vbAppLoginService = (log: FastifyBaseLogger) => ({
    async listServices({ platformId }: { platformId: string }): Promise<AppLoginService[]> {
        const [appsOfPieces, logins] = await Promise.all([appsByHost({ platformId, log }), activeLogins()])
        const apps = [...ownServices.on(), ...appsOfPieces]
        const hosts = [...new Set(apps.map((app) => app.host))]
        return hosts.map((host) => {
            const own = apps.filter((app) => app.host === host)
            return {
                host,
                name: SERVICE_NAMES[host] ?? (own.length === 1 ? own[0]?.displayName : undefined) ?? host,
                apps: own.map(({ displayName, logoUrl }) => ({ displayName, logoUrl })),
                clientId: logins.get(host) ?? null,
            }
        }).sort((a, b) => b.apps.length - a.apps.length || a.name.localeCompare(b.name))
    },
    async clients({ platformId }: { platformId: string }): Promise<Record<string, { clientId: string }>> {
        const logins = await activeLogins()
        if (logins.size === 0) {
            return {}
        }
        const apps = await appsByHost({ platformId, log })
        return Object.fromEntries(apps.flatMap((app) => {
            const clientId = logins.get(app.host)
            return isNil(clientId) ? [] : [[app.pieceName, { clientId }]]
        }))
    },
    async save({ platformId, host, clientId, clientSecret }: SaveParams): Promise<void> {
        const apps = [...ownServices.on(), ...await appsByHost({ platformId, log })]
        if (!apps.some((app) => app.host === host)) {
            throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'No app signs in at this address' } })
        }
        const secret = await encryptUtils.encryptString(clientSecret)
        await transaction(async (manager) => {
            const repo = loginRepo(manager)
            await repo.update({ tokenHost: host, active: true }, { active: false })
            const known = await repo.findOneBy({ tokenHost: host, clientId })
            await repo.save({ ...(known ?? { id: apId(), tokenHost: host, clientId }), clientSecret: secret, active: true })
        })
        log.info({ appLogin: { host } }, '[vbAppLoginService#save] App login saved')
    },
    async retire({ host }: { host: string }): Promise<void> {
        await loginRepo().update({ tokenHost: host, active: true }, { active: false })
        log.info({ appLogin: { host } }, '[vbAppLoginService#retire] New sign-ins stop using this app login')
    },
    async activeAt({ host }: { host: string }): Promise<ActiveLogin | null> {
        const login = await loginRepo().findOneBy({ tokenHost: host, active: true })
        return isNil(login) ? null : { id: login.id, clientId: login.clientId, lastEventAt: login.lastEventAt, isListening: !isNil(login.eventsKey) }
    },
    async secretFor({ tokenUrl, clientId }: { tokenUrl: string, clientId: string }): Promise<string> {
        const host = tokenHost.of(tokenUrl)
        const login = isNil(host) ? null : await loginRepo().findOneBy({ tokenHost: host, clientId })
        if (isNil(login)) {
            throw new ActivepiecesError({ code: ErrorCode.INVALID_APP_CONNECTION, params: { error: 'This app login is no longer set up. Connect the app again.' } })
        }
        return encryptUtils.decryptString(login.clientSecret)
    },
})

async function activeLogins(): Promise<Map<string, string>> {
    const logins = await loginRepo().find({ select: { id: true, tokenHost: true, clientId: true }, where: { active: true } })
    return new Map(logins.map((login) => [login.tokenHost, login.clientId]))
}

async function appsByHost({ platformId, log }: { platformId: string, log: FastifyBaseLogger }): Promise<AppAtHost[]> {
    const pieces = await pieceMetadataService(log).list({ platformId, includeHidden: false })
    return pieces.flatMap((piece) => {
        const auth = oauthOf(piece)
        const host = isNil(auth) ? null : tokenHost.of(auth.tokenUrl)
        return isNil(host) ? [] : [{ host, pieceName: piece.name, displayName: piece.displayName, logoUrl: piece.logoUrl }]
    })
}

function oauthOf(piece: PieceMetadataModelSummary): OAuth2Property<OAuth2Props> | null {
    const methods = Array.isArray(piece.auth) ? piece.auth : [piece.auth]
    const oauth = methods.find((method) => method?.type === PropertyType.OAUTH2)
    if (oauth?.type !== PropertyType.OAUTH2 || oauth.grantType === OAuth2GrantType.CLIENT_CREDENTIALS) {
        return null
    }
    return oauth
}

const SERVICE_NAMES: Record<string, string> = {
    'oauth2.googleapis.com': 'Google',
    'accounts.google.com': 'Google',
    'login.microsoftonline.com': 'Microsoft',
    'graph.facebook.com': 'Facebook and Instagram',
    'auth.atlassian.com': 'Atlassian',
    'slack.com': 'Slack',
    'api.notion.com': 'Notion',
    'oauth.platform.intuit.com': 'Intuit QuickBooks',
    'github.com': 'GitHub',
}

export const AppLoginService = z.object({
    host: z.string(),
    name: z.string(),
    apps: z.array(z.object({ displayName: z.string(), logoUrl: z.string() })),
    clientId: z.string().nullable(),
})
export type AppLoginService = z.infer<typeof AppLoginService>

type ActiveLogin = {
    id: string
    clientId: string
    lastEventAt: string | Date | null
    isListening: boolean
}

type AppAtHost = {
    host: string
    pieceName: string
    displayName: string
    logoUrl: string
}

type SaveParams = {
    platformId: string
    host: string
    clientId: string
    clientSecret: string
}
