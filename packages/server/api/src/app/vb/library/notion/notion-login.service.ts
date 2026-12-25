import { ActivepiecesError, apId, ErrorCode, isNil, tryCatch } from '@activepieces/core-utils'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { EntityManager, IsNull, LessThan } from 'typeorm'
import { z } from 'zod'
import { repoFactory } from '../../../core/db/repo-factory'
import { transaction } from '../../../core/db/transaction'
import { domainHelper } from '../../../helper/domain-helper'
import { encryptUtils } from '../../../helper/encryption'
import { userService } from '../../../user/user-service'
import { vbAppLoginService } from '../../app-logins/app-login.service'
import { LIBRARY_LIMITS } from '../library-settings'
import { LibraryReader } from '../library-types'
import { notionReader } from '../readers/notion-reader'
import { NotionAccess, notionApi, NotionApi, notionHttp, NotionItem, NotionProblem } from './notion-api'
import { VbNotionLoginEntity } from './notion-login.entity'
import { notionText } from './notion-text'
import { NOTION_HOST, NotionChoices, NotionConnection, NotionRoot, NotionTokens, VbNotionLogin } from './notion-types'

const loginRepo = repoFactory(VbNotionLoginEntity)

export const vbNotionLogins = (log: FastifyBaseLogger) => ({
    async connect({ reader, userId, code }: { reader: LibraryReader, userId: string, code: string }): Promise<string> {
        const app = await vbAppLoginService(log).activeAt({ host: NOTION_HOST })
        if (isNil(app)) {
            throw problem('notion_not_set_up')
        }
        const redirectUri = await domainHelper.getPublicUrl({ path: 'redirect' })
        const answer = await asProblem(() => askForTokens({ clientId: app.clientId, body: { grant_type: 'authorization_code', code, redirect_uri: redirectUri }, log }))
        if (isNil(answer)) {
            throw problem('notion_not_connected')
        }
        const id = apId()
        const tokens = await encrypted(answer)
        await loginRepo().insert({
            ...reader,
            id,
            userId,
            sourceId: null,
            clientId: app.clientId,
            botId: answer.bot_id,
            workspaceId: answer.workspace_id,
            workspaceName: answer.workspace_name ?? 'Notion',
            tokens,
            roots: [],
        })
        await loginRepo().update({ clientId: app.clientId, botId: answer.bot_id }, { tokens })
        return id
    },
    async unfinishedOrThrow({ id, projectId, userId }: { id: string, projectId: string, userId: string }): Promise<VbNotionLogin> {
        const login = await loginRepo().findOneBy({ id, projectId, userId, sourceId: IsNull() })
        if (isNil(login)) {
            throw problem('notion_not_connected')
        }
        return login
    },
    async ofSource({ sourceId }: { sourceId: string }): Promise<VbNotionLogin | null> {
        return loginRepo().findOneBy({ sourceId })
    },
    async ofSourceAndUserOrThrow({ sourceId, userId }: { sourceId: string, userId: string }): Promise<VbNotionLogin> {
        const login = await loginRepo().findOneBy({ sourceId, userId })
        if (isNil(login)) {
            throw new ActivepiecesError({ code: ErrorCode.AUTHORIZATION, params: { message: 'Only the person who connected Notion can see all of its pages' } })
        }
        return login
    },
    async choices({ login }: { login: VbNotionLogin }): Promise<NotionChoices> {
        const api = this.apiFor({ login, isPatient: false })
        return asProblem(async () => {
            const { items, isCutOff } = await api.everything({ limit: LIBRARY_LIMITS.pagesToChooseFrom })
            const pages = await topLevel({ items, api })
            const shown = new Set(pages.map((page) => page.id))
            const kept = login.roots.filter((root) => !shown.has(root.id))
            return { workspaceName: login.workspaceName, pages: [...pages, ...kept], chosen: login.roots.map((root) => root.id), isCutOff }
        })
    },
    async rootsFrom({ login, pageIds }: { login: VbNotionLogin, pageIds: string[] }): Promise<NotionRoot[]> {
        const api = this.apiFor({ login, isPatient: false })
        return asProblem(async () => {
            const { items } = await api.everything({ limit: LIBRARY_LIMITS.pagesToChooseFrom })
            const listed = new Map(items.map((item) => [item.id, rootOf(item)]))
            const roots: NotionRoot[] = []
            for (const id of new Set(pageIds)) {
                const root = listed.get(id) ?? login.roots.find((known) => known.id === id)
                roots.push(...(isNil(root) ? [] : [root]))
            }
            if (roots.length === 0) {
                throw problem('nothing_chosen')
            }
            return roots
        })
    },
    async viewOf({ login, userId }: { login: VbNotionLogin, userId: string }): Promise<NotionConnection> {
        const { data: person } = await tryCatch(() => userService(log).getMetaInformation({ id: login.userId }))
        return {
            workspaceName: login.workspaceName,
            connectedBy: isNil(person) ? null : `${person.firstName} ${person.lastName}`.trim(),
            isMine: login.userId === userId,
            pages: login.roots,
        }
    },
    async attach({ login, sourceId, roots, manager }: { login: VbNotionLogin, sourceId: string, roots: NotionRoot[], manager: EntityManager }): Promise<void> {
        const repo = loginRepo(manager)
        if (login.sourceId !== sourceId) {
            await repo.delete({ sourceId })
        }
        await repo.update({ id: login.id }, { sourceId, roots })
    },
    async removeUnfinished(): Promise<void> {
        await loginRepo().delete({ sourceId: IsNull(), created: LessThan(dayjs().subtract(1, 'hour').toISOString()) })
    },
    apiFor({ login, isPatient }: { login: VbNotionLogin, isPatient: boolean }): NotionApi {
        return notionApi({ access: accessOf({ login, log }), isPatient })
    },
})

function accessOf({ login, log }: { login: VbNotionLogin, log: FastifyBaseLogger }): NotionAccess {
    const state: { token: string | null } = { token: null }
    return {
        async token() {
            state.token ??= (await decrypted(login)).accessToken
            return state.token
        },
        async renew({ stale }) {
            state.token = await transaction(async (manager) => {
                await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`vb-notion:${login.clientId}:${login.botId}`])
                const current = await loginRepo(manager).findOneBy({ id: login.id })
                const { accessToken, refreshToken } = await decrypted(current ?? login)
                if (accessToken !== stale) {
                    return accessToken
                }
                const answer = isNil(refreshToken) ? null : await askForTokens({ clientId: login.clientId, body: { grant_type: 'refresh_token', refresh_token: refreshToken }, log })
                if (isNil(answer)) {
                    throw new NotionProblem('notion_sign_in')
                }
                await loginRepo(manager).update({ clientId: login.clientId, botId: login.botId }, { tokens: await encrypted(answer) })
                return answer.access_token
            })
        },
    }
}

async function askForTokens({ clientId, body, log }: { clientId: string, body: Record<string, string>, log: FastifyBaseLogger }): Promise<TokenAnswer | null> {
    const { data: secret } = await tryCatch(() => vbAppLoginService(log).secretFor({ tokenUrl: `https://${NOTION_HOST}/v1/oauth/token`, clientId }))
    if (isNil(secret)) {
        throw new NotionProblem('notion_not_set_up')
    }
    const basic = Buffer.from(`${clientId}:${secret}`).toString('base64')
    const { data: answer, error } = await tryCatch(() => notionHttp.send({ method: 'POST', path: 'oauth/token', headers: { Authorization: `Basic ${basic}` }, body }))
    if (isNil(answer)) {
        log.warn({ error }, '[vbNotionLogins] Notion could not be reached for a sign-in')
        throw new NotionProblem('notion_unreachable')
    }
    const tokens = TokenAnswer.safeParse(answer.body)
    if (answer.status < 300 && tokens.success) {
        return tokens.data
    }
    const { data: refusal } = TokenRefusal.safeParse(answer.body)
    log.warn({ notion: { status: answer.status, code: refusal?.error ?? refusal?.code } }, '[vbNotionLogins] Notion refused a sign-in')
    if (refusal?.error === 'invalid_grant') {
        return null
    }
    throw new NotionProblem(answer.status === 401 || refusal?.error === 'invalid_client' ? 'notion_not_set_up' : 'notion_unreachable')
}

async function topLevel({ items, api }: { items: NotionItem[], api: NotionApi }): Promise<NotionRoot[]> {
    const ids = new Set(items.map((item) => item.id))
    const ownerOf = notionReader.ownerFinder({ api, maxLookups: MAX_PARENT_LOOKUPS })
    const roots: NotionRoot[] = []
    for (const item of items) {
        const owner = await ownerOf(notionReader.parentOf(item))
        if (isNil(owner) || !ids.has(owner)) {
            roots.push(rootOf(item))
        }
    }
    return roots.sort((a, b) => a.title.localeCompare(b.title))
}

function rootOf(item: NotionItem): NotionRoot {
    return { id: item.id, type: item.object, title: item.object === 'page' ? notionText.titleOf(item) : notionText.titleFrom(item.title) }
}

async function asProblem<T>(work: () => Promise<T>): Promise<T> {
    try {
        return await work()
    }
    catch (error) {
        if (error instanceof NotionProblem) {
            throw problem(error.code === 'notion_not_understood' ? 'notion_unreachable' : error.code)
        }
        throw error
    }
}

async function encrypted({ access_token: accessToken, refresh_token: refreshToken }: TokenAnswer): Promise<VbNotionLogin['tokens']> {
    return encryptUtils.encryptObject({ accessToken, refreshToken: refreshToken ?? null })
}

async function decrypted({ tokens }: VbNotionLogin): Promise<NotionTokens> {
    return NotionTokens.parse(await encryptUtils.decryptObject(tokens))
}

function problem(code: string): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: code } })
}

const MAX_PARENT_LOOKUPS = 30
const TokenAnswer = z.object({
    access_token: z.string().min(1),
    refresh_token: z.string().nullish(),
    bot_id: z.string(),
    workspace_id: z.string(),
    workspace_name: z.string().nullish(),
})
type TokenAnswer = z.infer<typeof TokenAnswer>
const TokenRefusal = z.object({ error: z.string().optional(), code: z.string().optional() })
