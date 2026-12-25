import { ActivepiecesError, apId, ErrorCode, isNil, Permission, tryCatch } from '@activepieces/core-utils'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { repoFactory } from '../../core/db/repo-factory'
import { transaction } from '../../core/db/transaction'
import { distributedStore } from '../../database/redis-connections'
import { domainHelper } from '../../helper/domain-helper'
import { encryptUtils } from '../../helper/encryption'
import { userService } from '../../user/user-service'
import { vbAppLoginService } from '../app-logins/app-login.service'
import { SlackApi, slackApi, slackHttp, SlackProblem } from './slack-api'
import { vbSlackMembers } from './slack-members'
import { vbSlackSettings } from './slack-settings'
import { SLACK_BOT_SCOPES, SLACK_HOST, SLACK_PATHS, SLACK_PERSON_SCOPES, SlackSignInKind, SlackStatus, SlackTokens, VbSlackPerson, VbSlackWorkspace } from './slack-types'
import { VbSlackPersonEntity, VbSlackWorkspaceEntity } from './slack.entity'

const workspaceRepo = repoFactory(VbSlackWorkspaceEntity)
const personRepo = repoFactory(VbSlackPersonEntity)

export const vbSlackLogins = (log: FastifyBaseLogger) => ({
    async status({ platformId, projectId, userId, canManage }: Member & { canManage: boolean }): Promise<SlackStatus> {
        const app = vbSlackSettings.enabledFor(platformId) ? await vbAppLoginService(log).activeAt({ host: SLACK_HOST }) : null
        const [me, workspace] = await Promise.all([personRepo().findOneBy({ userId }), workspaceRepo().findOneBy({ projectId })])
        return {
            isReady: !isNil(app),
            canReply: app?.isListening ?? false,
            canManage,
            me: isNil(me) ? null : { teamName: me.slackTeamName },
            workspace: isNil(workspace) ? null : { teamName: workspace.slackTeamName, connectedBy: await nameOf({ userId: workspace.connectedByUserId, log }) },
        }
    },
    async startSignIn({ platformId, projectId, userId, kind }: Member & { kind: SlackSignInKind }): Promise<string> {
        const app = await readyApp({ platformId, log })
        const workspace = await workspaceRepo().findOneBy({ projectId })
        const state = `${apId()}${apId()}`
        await distributedStore.put(stateKey(state), { projectId, userId, kind }, STATE_TTL_S)
        const url = new URL(`https://${SLACK_HOST}/oauth/v2/authorize`)
        url.searchParams.set('client_id', app.clientId)
        url.searchParams.set('scope', kind === 'workspace' ? SLACK_BOT_SCOPES.join(',') : '')
        url.searchParams.set('user_scope', SLACK_PERSON_SCOPES.join(','))
        url.searchParams.set('redirect_uri', await domainHelper.getPublicUrl({ path: SLACK_PATHS.signedIn }))
        url.searchParams.set('state', state)
        if (!isNil(workspace)) {
            url.searchParams.set('team', workspace.slackTeamId)
        }
        return url.toString()
    },
    async finishSignIn({ platformId, userId, code, state }: { platformId: string, userId: string, code: string, state: string }): Promise<FinishedSignIn> {
        const started = StartedSignIn.safeParse(await distributedStore.get(stateKey(state)))
        if (!started.success || started.data.userId !== userId || await distributedStore.delete(stateKey(state)) !== 1) {
            throw problem('slack_sign_in_expired')
        }
        const { projectId, kind } = started.data
        const isAllowed = await vbSlackMembers(log).may({ projectId, userId, permission: kind === 'workspace' ? Permission.WRITE_PROJECT : Permission.WRITE_FLOW })
        if (!isAllowed) {
            throw problem('slack_not_connected')
        }
        const app = await readyApp({ platformId, log })
        const answer = await asProblem(async () => askForTokens({
            clientId: app.clientId,
            params: { grant_type: 'authorization_code', code, redirect_uri: await domainHelper.getPublicUrl({ path: SLACK_PATHS.signedIn }) },
            log,
        }))
        const signedIn = SignedIn.safeParse(answer)
        if (answer.is_enterprise_install === true) {
            throw problem('slack_whole_organization')
        }
        if (!signedIn.success) {
            throw problem('slack_not_connected')
        }
        const { team, authed_user: person } = signedIn.data
        const place = { clientId: app.clientId, slackTeamId: team.id, slackTeamName: team.name ?? 'Slack' }
        if (kind === 'workspace') {
            const bot = BotSignedIn.safeParse(answer)
            if (!bot.success) {
                throw problem('slack_not_connected')
            }
            await saveWorkspace({ ...place, platformId, projectId, connectedByUserId: userId, botUserId: bot.data.bot_user_id, tokens: tokensOf(bot.data) })
        }
        await savePerson({ ...place, userId, platformId, slackUserId: person.id, tokens: tokensOf(person) })
        log.info({ slack: { kind, team: { id: team.id } }, project: { id: projectId } }, '[vbSlackLogins#finishSignIn] Slack connected')
        return { kind, projectId, teamName: place.slackTeamName }
    },
    async disconnectMe({ userId }: { userId: string }): Promise<void> {
        await personRepo().delete({ userId })
    },
    async disconnectWorkspace({ projectId }: { projectId: string }): Promise<void> {
        await workspaceRepo().delete({ projectId })
    },
    async forget({ clientId, slackTeamId, slackUserIds }: { clientId: string, slackTeamId: string, slackUserIds: string[] | 'everyone' }): Promise<void> {
        const place = { clientId, slackTeamId }
        if (slackUserIds === 'everyone') {
            await workspaceRepo().delete(place)
            await personRepo().delete(place)
            return
        }
        await Promise.all(slackUserIds.map((slackUserId) => personRepo().delete({ ...place, slackUserId })))
    },
    async forgetBot({ clientId, slackTeamId }: { clientId: string, slackTeamId: string }): Promise<void> {
        await workspaceRepo().delete({ clientId, slackTeamId })
    },
    async workspaceAt({ clientId, slackTeamId }: { clientId: string, slackTeamId: string }): Promise<VbSlackWorkspace | null> {
        const workspace = await workspaceRepo().findOneBy({ clientId, slackTeamId })
        return isNil(workspace) || !vbSlackSettings.enabledFor(workspace.platformId) ? null : workspace
    },
    async workspaceById({ id }: { id: string }): Promise<VbSlackWorkspace | null> {
        const workspace = await workspaceRepo().findOneBy({ id })
        return isNil(workspace) || !vbSlackSettings.enabledFor(workspace.platformId) ? null : workspace
    },
    async personIn({ workspace, slackUserId }: { workspace: VbSlackWorkspace, slackUserId: string }): Promise<VbSlackPerson | null> {
        const { clientId, slackTeamId, platformId } = workspace
        return personRepo().findOneBy({ clientId, slackTeamId, slackUserId, user: { platformId } })
    },
    async personOf({ userId }: { userId: string }): Promise<VbSlackPerson | null> {
        return personRepo().findOneBy({ userId })
    },
    async apiForWorkspace(workspace: VbSlackWorkspace): Promise<SlackApi> {
        return slackApi({ token: await freshToken({ table: 'workspace', login: workspace, log }) })
    },
    async apiForPerson(person: VbSlackPerson): Promise<SlackApi> {
        return slackApi({ token: await freshToken({ table: 'person', login: person, log }) })
    },
})

async function readyApp({ platformId, log }: { platformId: string, log: FastifyBaseLogger }): Promise<{ clientId: string }> {
    const app = vbSlackSettings.enabledFor(platformId) ? await vbAppLoginService(log).activeAt({ host: SLACK_HOST }) : null
    if (isNil(app)) {
        throw problem('slack_not_set_up')
    }
    return app
}

async function saveWorkspace({ tokens, ...workspace }: Omit<VbSlackWorkspace, 'id' | 'created' | 'updated' | 'tokens'> & { tokens: SlackTokens }): Promise<void> {
    const { clientId, slackTeamId, projectId } = workspace
    const encrypted = await encryptUtils.encryptObject(tokens)
    await transaction(async (manager) => {
        const repo = workspaceRepo(manager)
        const known = await repo.findOneBy({ clientId, slackTeamId })
        if (!isNil(known) && known.projectId !== projectId) {
            throw problem('slack_workspace_taken')
        }
        if (isNil(known)) {
            await repo.delete({ projectId })
            await repo.insert({ id: apId(), ...workspace, tokens: encrypted })
            return
        }
        await repo.update({ id: known.id }, { ...workspace, tokens: encrypted })
    })
}

async function savePerson({ tokens, platformId, ...person }: Omit<VbSlackPerson, 'id' | 'created' | 'updated' | 'tokens'> & { tokens: SlackTokens, platformId: string }): Promise<void> {
    const encrypted = await encryptUtils.encryptObject(tokens)
    await transaction(async (manager) => {
        await manager.query(`
            DELETE FROM "vb_slack_person" WHERE "userId" = $1
            OR ("clientId" = $2 AND "slackTeamId" = $3 AND "slackUserId" = $4 AND "userId" IN (SELECT "id" FROM "user" WHERE "platformId" = $5))
        `, [person.userId, person.clientId, person.slackTeamId, person.slackUserId, platformId])
        await personRepo(manager).insert({ id: apId(), ...person, tokens: encrypted })
    })
}

async function freshToken({ table, login, log }: { table: 'workspace' | 'person', login: Login, log: FastifyBaseLogger }): Promise<string> {
    const tokens = await decrypted(login)
    if (!isRunningOut(tokens)) {
        return tokens.accessToken
    }
    const repo = table === 'workspace' ? workspaceRepo : personRepo
    return transaction(async (manager) => {
        await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`vb-slack:${login.id}`])
        const current = await repo(manager).findOneBy({ id: login.id })
        if (isNil(current)) {
            throw new SlackProblem('token_revoked')
        }
        const latest = await decrypted(current)
        if (!isRunningOut(latest) || isNil(latest.refreshToken)) {
            return latest.accessToken
        }
        const answer = await askForTokens({ clientId: login.clientId, params: { grant_type: 'refresh_token', refresh_token: latest.refreshToken }, log })
        const renewed = table === 'person' && !isNil(answer.authed_user?.access_token) ? answer.authed_user : answer
        const usable = TokenPart.safeParse(renewed)
        if (!usable.success) {
            throw new SlackProblem('token_expired')
        }
        const fresh = tokensOf(usable.data)
        await repo(manager).update({ id: login.id }, { tokens: await encryptUtils.encryptObject(fresh) })
        return fresh.accessToken
    })
}

async function askForTokens({ clientId, params, log }: { clientId: string, params: Record<string, string>, log: FastifyBaseLogger }): Promise<TokenAnswer> {
    const { data: secret } = await tryCatch(() => vbAppLoginService(log).secretFor({ tokenUrl: `https://${SLACK_HOST}/api/oauth.v2.access`, clientId }))
    if (isNil(secret)) {
        throw new SlackProblem('bad_client_secret')
    }
    const { data: answer } = await tryCatch(() => slackHttp.send({
        method: 'oauth.v2.access',
        headers: { Authorization: `Basic ${Buffer.from(`${clientId}:${secret}`).toString('base64')}` },
        params,
    }))
    const body = TokenAnswer.safeParse(answer?.body)
    if (!body.success) {
        throw new SlackProblem('unreachable')
    }
    if (!body.data.ok) {
        log.warn({ slack: { code: body.data.error } }, '[vbSlackLogins] Slack refused a sign-in')
        throw new SlackProblem(body.data.error === 'invalid_refresh_token' ? 'token_expired' : body.data.error ?? 'unknown')
    }
    return body.data
}

async function asProblem<T>(work: () => Promise<T>): Promise<T> {
    try {
        return await work()
    }
    catch (error) {
        if (error instanceof SlackProblem) {
            throw problem(APP_PROBLEMS.includes(error.code) ? 'slack_not_set_up' : error.code === 'unreachable' ? 'slack_unreachable' : 'slack_not_connected')
        }
        throw error
    }
}

async function nameOf({ userId, log }: { userId: string, log: FastifyBaseLogger }): Promise<string | null> {
    const { data: person } = await tryCatch(() => userService(log).getMetaInformation({ id: userId }))
    return isNil(person) ? null : `${person.firstName} ${person.lastName}`.trim()
}

async function decrypted({ tokens }: Login): Promise<SlackTokens> {
    return SlackTokens.parse(await encryptUtils.decryptObject(tokens))
}

function tokensOf({ access_token: accessToken, refresh_token: refreshToken, expires_in: expiresIn }: TokenPart): SlackTokens {
    return { accessToken, refreshToken: refreshToken ?? null, expiresAt: isNil(expiresIn) ? null : dayjs().add(expiresIn, 'second').toISOString() }
}

function isRunningOut({ refreshToken, expiresAt }: SlackTokens): boolean {
    return !isNil(refreshToken) && !isNil(expiresAt) && dayjs(expiresAt).isBefore(dayjs().add(RENEW_BEFORE_MIN, 'minute'))
}

function stateKey(state: string): string {
    return `vb:slack:sign-in:${state}`
}

function problem(code: string): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: code } })
}

const STATE_TTL_S = 15 * 60
const RENEW_BEFORE_MIN = 10
const APP_PROBLEMS = ['invalid_client_id', 'bad_client_secret', 'bad_redirect_uri']
const StartedSignIn = z.object({ projectId: z.string(), userId: z.string(), kind: SlackSignInKind })
const TokenPart = z.object({
    access_token: z.string().min(1),
    refresh_token: z.string().nullish(),
    expires_in: z.number().nullish(),
})
type TokenPart = z.infer<typeof TokenPart>
const TokenAnswer = z.looseObject({
    ok: z.boolean(),
    error: z.string().optional(),
    is_enterprise_install: z.boolean().nullish(),
    authed_user: z.looseObject({ access_token: z.string().optional() }).nullish(),
})
type TokenAnswer = z.infer<typeof TokenAnswer>
const SignedIn = z.object({
    team: z.object({ id: z.string(), name: z.string().nullish() }),
    authed_user: TokenPart.extend({ id: z.string() }),
})
const BotSignedIn = TokenPart.extend({ bot_user_id: z.string() })

type Login = Pick<VbSlackPerson, 'id' | 'clientId' | 'tokens'>
type Member = { platformId: string, projectId: string, userId: string }
type FinishedSignIn = { kind: SlackSignInKind, projectId: string, teamName: string }
