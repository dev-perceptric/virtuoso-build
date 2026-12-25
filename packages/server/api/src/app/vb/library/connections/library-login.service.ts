import { ActivepiecesError, apId, ErrorCode, isNil, tryCatch } from '@activepieces/core-utils'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { EntityManager, IsNull, LessThan } from 'typeorm'
import { repoFactory } from '../../../core/db/repo-factory'
import { transaction } from '../../../core/db/transaction'
import { domainHelper } from '../../../helper/domain-helper'
import { encryptUtils } from '../../../helper/encryption'
import { userService } from '../../../user/user-service'
import { vbAppLoginService } from '../../app-logins/app-login.service'
import { ATLASSIAN_HOST, ConfluenceApi, confluenceApi, confluenceTokens } from '../confluence/confluence-api'
import { githubApi } from '../github/github-api'
import { vbGithubApps } from '../github/github-app.service'
import { LIBRARY_LIMITS } from '../library-settings'
import { LibraryReader } from '../library-types'
import { confluenceReader } from '../readers/confluence-reader'
import { githubReader } from '../readers/github-reader'
import { ConnectedKind, LibraryConnection, LibraryPlace, PlaceChoices, PlaceReader, ServiceTokens, SignedIn, VbLibraryLogin } from './connection-types'
import { VbLibraryLoginEntity } from './library-login.entity'
import { ServiceAccess, ServiceProblem } from './service-calls'

const loginRepo = repoFactory(VbLibraryLoginEntity)

export const vbLibraryLogins = (log: FastifyBaseLogger) => ({
    async connect({ reader, userId, kind, code }: ConnectParams): Promise<string> {
        const redirectUri = await domainHelper.getPublicUrl({ path: 'redirect' })
        const signedIn = await asProblem(() => SIGN_IN[kind]({ code, redirectUri, log }))
        if (isNil(signedIn)) {
            throw problem(`${kind}_not_connected`)
        }
        const id = apId()
        await loginRepo().insert({
            ...reader,
            id,
            userId,
            kind,
            sourceId: null,
            clientId: signedIn.clientId,
            accountName: signedIn.accountName,
            tokens: await encryptUtils.encryptObject(signedIn.tokens),
            places: [],
            lookedAt: null,
        })
        return id
    },
    async unfinishedOrThrow({ id, projectId, userId, kind }: { id: string, projectId: string, userId: string, kind: ConnectedKind }): Promise<VbLibraryLogin> {
        const login = await loginRepo().findOneBy({ id, projectId, userId, kind, sourceId: IsNull() })
        if (isNil(login)) {
            throw problem(`${kind}_not_connected`)
        }
        return login
    },
    async ofSource({ sourceId }: { sourceId: string }): Promise<VbLibraryLogin | null> {
        return loginRepo().findOneBy({ sourceId })
    },
    async choices({ login, chosen }: { login: VbLibraryLogin, chosen: LibraryPlace[] }): Promise<PlaceChoices> {
        const { places, isCutOff } = await asProblem(() => this.placesFor({ login }))
        const shown = new Set(places.map((place) => place.id))
        return {
            accountName: login.accountName,
            places: places.sort((a, b) => a.groupName.localeCompare(b.groupName) || a.title.localeCompare(b.title)),
            chosen: chosen.filter((place) => shown.has(place.id)).map((place) => place.id),
            isCutOff,
        }
    },
    async chosenFrom({ login, placeIds }: { login: VbLibraryLogin, placeIds: string[] }): Promise<LibraryPlace[]> {
        const { places } = await asProblem(() => this.placesFor({ login }))
        const wanted = new Set(placeIds)
        const chosen = places.filter((place) => wanted.has(place.id))
        if (chosen.length === 0) {
            throw problem('nothing_chosen')
        }
        return chosen
    },
    async placesFor({ login }: { login: VbLibraryLogin }): Promise<{ places: LibraryPlace[], isCutOff: boolean }> {
        const limit = LIBRARY_LIMITS.pagesToChooseFrom
        if (login.kind === 'github') {
            return githubApi(log).placesOf({ accessToken: (await tokensOf(login)).accessToken, limit })
        }
        const api = confluenceApi({ access: confluenceAccess({ login, log }), isPatient: false })
        return confluencePlaces({ api, limit })
    },
    async readerFor({ login }: { login: VbLibraryLogin }): Promise<PlaceReader> {
        if (login.kind === 'github') {
            const app = await vbGithubApps(log).byClientIdOrThrow({ clientId: login.clientId })
            return githubReader({ places: login.places, open: async (place) => githubApi(log).repositoryAt({ app, place, isPatient: true }) })
        }
        return confluenceReader({ api: confluenceApi({ access: confluenceAccess({ login, log }), isPatient: true }), places: login.places, lookedAt: login.lookedAt })
    },
    async viewOf({ login }: { login: VbLibraryLogin }): Promise<LibraryConnection> {
        const { data: person } = await tryCatch(() => userService(log).getMetaInformation({ id: login.userId }))
        return {
            kind: login.kind,
            accountName: login.accountName,
            connectedBy: isNil(person) ? null : `${person.firstName} ${person.lastName}`.trim(),
            places: login.places,
        }
    },
    async attach({ login, sourceId, places, manager }: { login: VbLibraryLogin, sourceId: string, places: LibraryPlace[], manager: EntityManager }): Promise<void> {
        const repo = loginRepo(manager)
        await repo.delete({ sourceId })
        await repo.update({ id: login.id }, { sourceId, places, ...(login.kind === 'github' ? { tokens: null } : {}) })
    },
    async lookedAt({ login, at }: { login: VbLibraryLogin, at: string }): Promise<void> {
        await loginRepo().update({ id: login.id }, { lookedAt: at })
    },
    async removeUnfinished(): Promise<void> {
        await loginRepo().delete({ sourceId: IsNull(), created: LessThan(dayjs().subtract(1, 'hour').toISOString()) })
    },
})

async function signInToConfluence({ code, redirectUri, log }: SignInParams): Promise<SignedIn | null> {
    const app = await vbAppLoginService(log).activeAt({ host: ATLASSIAN_HOST })
    if (isNil(app)) {
        throw new ServiceProblem({ kind: 'confluence', reason: 'not_set_up' })
    }
    const tokens = await confluenceTokens.ask({ clientId: app.clientId, body: { grant_type: 'authorization_code', code, redirect_uri: redirectUri }, log })
    if (isNil(tokens)) {
        return null
    }
    const sites = await confluenceApi({
        access: {
            async token() {
                return tokens.accessToken
            },
            async renew() {
                throw new ServiceProblem({ kind: 'confluence', reason: 'refused' })
            },
        },
        isPatient: false,
    }).sites()
    if (sites.length === 0) {
        throw new ServiceProblem({ kind: 'confluence', reason: 'no_access' })
    }
    return { clientId: app.clientId, accountName: sites.map((site) => site.name).join(', ').slice(0, MAX_NAME), tokens }
}

async function confluencePlaces({ api, limit }: { api: ConfluenceApi, limit: number }): Promise<{ places: LibraryPlace[], isCutOff: boolean }> {
    const places: LibraryPlace[] = []
    for (const site of await api.sites()) {
        places.push(...await api.spaces({ site, limit }))
    }
    return { places: places.slice(0, limit), isCutOff: places.length >= limit }
}

function confluenceAccess({ login, log }: { login: VbLibraryLogin, log: FastifyBaseLogger }): ServiceAccess {
    const state: { token: string | null } = { token: null }
    return {
        async token() {
            state.token ??= (await tokensOf(login)).accessToken
            return state.token
        },
        async renew({ stale }) {
            state.token = await transaction(async (manager) => {
                await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`vb-library-login:${login.id}`])
                const current = await loginRepo(manager).findOneBy({ id: login.id })
                const { accessToken, refreshToken } = await tokensOf(current ?? login)
                if (accessToken !== stale) {
                    return accessToken
                }
                const renewed = isNil(refreshToken) ? null : await confluenceTokens.ask({ clientId: login.clientId, body: { grant_type: 'refresh_token', refresh_token: refreshToken }, log })
                if (isNil(renewed)) {
                    throw new ServiceProblem({ kind: 'confluence', reason: 'sign_in' })
                }
                await loginRepo(manager).update({ id: login.id }, { tokens: await encryptUtils.encryptObject({ ...renewed, refreshToken: renewed.refreshToken ?? refreshToken }) })
                return renewed.accessToken
            })
        },
    }
}

async function tokensOf({ kind, tokens }: VbLibraryLogin): Promise<ServiceTokens> {
    if (isNil(tokens)) {
        throw new ServiceProblem({ kind, reason: 'sign_in' })
    }
    return ServiceTokens.parse(await encryptUtils.decryptObject(tokens))
}

async function asProblem<T>(work: () => Promise<T>): Promise<T> {
    try {
        return await work()
    }
    catch (error) {
        throw error instanceof ServiceProblem ? problem(error.code) : error
    }
}

function problem(code: string): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: code } })
}

const MAX_NAME = 300
const SIGN_IN: Record<ConnectedKind, (params: SignInParams) => Promise<SignedIn | null>> = {
    github: ({ code, redirectUri, log }) => githubApi(log).signIn({ code, redirectUri }),
    confluence: signInToConfluence,
}

type SignInParams = {
    code: string
    redirectUri: string
    log: FastifyBaseLogger
}

type ConnectParams = {
    reader: LibraryReader
    userId: string
    kind: ConnectedKind
    code: string
}
