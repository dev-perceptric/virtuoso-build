import { ActivepiecesError, apId, ErrorCode, isNil, tryCatch, tryCatchSync } from '@activepieces/core-utils'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { repoFactory } from '../../../core/db/repo-factory'
import { transaction } from '../../../core/db/transaction'
import { domainHelper } from '../../../helper/domain-helper'
import { encryptUtils } from '../../../helper/encryption'
import { platformService } from '../../../platform/platform.service'
import { serviceHttp, ServiceProblem } from '../connections/service-calls'
import { VbGithubApp, VbGithubAppEntity } from './github-app.entity'
import { GITHUB_API, GITHUB_HEADERS, GITHUB_READS } from './github-types'

const appRepo = repoFactory(VbGithubAppEntity)

export const vbGithubApps = (log: FastifyBaseLogger) => ({
    async active(): Promise<VbGithubApp | null> {
        return appRepo().findOneBy({ active: true })
    },
    async byClientIdOrThrow({ clientId }: { clientId: string }): Promise<VbGithubApp> {
        const app = await appRepo().findOneBy({ clientId })
        if (isNil(app)) {
            throw new ServiceProblem({ kind: 'github', reason: 'not_set_up' })
        }
        return app
    },
    async secretsOf(app: VbGithubApp): Promise<GithubAppSecrets> {
        return GithubAppSecrets.parse(await encryptUtils.decryptObject(app.secrets))
    },
    async passFor(app: VbGithubApp): Promise<string> {
        const { privateKey } = await this.secretsOf(app)
        const now = dayjs().unix()
        const { data: pass, error } = tryCatchSync(() => jwt.sign({ iat: now - CLOCK_DIFFERENCE_SECONDS, exp: now + PASS_SECONDS, iss: app.appId }, privateKey, { algorithm: 'RS256' }))
        if (isNil(pass)) {
            log.error({ error, githubApp: { id: app.id } }, '[vbGithubApps#passFor] The key of our GitHub App does not work')
            throw new ServiceProblem({ kind: 'github', reason: 'not_set_up' })
        }
        return pass
    },
    async startSetup({ platformId, organization }: { platformId: string, organization: string | null }): Promise<GithubAppForm> {
        const [{ name }, home, back, events] = await Promise.all([
            platformService(log).getOneOrThrow(platformId),
            domainHelper.getPublicUrl({ path: '' }),
            domainHelper.getPublicUrl({ path: 'redirect' }),
            domainHelper.getPublicApiUrl({ path: 'v1/vb/library/github/events' }),
        ])
        const owner = isNil(organization) ? '' : `organizations/${encodeURIComponent(organization)}/`
        return {
            address: `https://github.com/${owner}settings/apps/new`,
            manifest: JSON.stringify({
                name: `${name.slice(0, MAX_OWN_NAME).trim()} Knowledge`,
                url: home,
                hook_attributes: { url: events, active: true },
                redirect_url: back,
                callback_urls: [back],
                public: true,
                request_oauth_on_install: false,
                default_permissions: GITHUB_READS,
                default_events: EVENTS,
            }),
        }
    },
    async finishSetup({ code }: { code: string }): Promise<void> {
        const { data: answer, error } = await tryCatch(() => serviceHttp.send({ method: 'POST', url: `${GITHUB_API}/app-manifests/${encodeURIComponent(code)}/conversions`, headers: GITHUB_HEADERS }))
        const { data: created } = NewApp.safeParse(answer?.body)
        if (isNil(created)) {
            log.warn({ error, github: { status: answer?.status } }, '[vbGithubApps#finishSetup] GitHub did not hand over the new app')
            throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'github_app_not_created' } })
        }
        const secrets: GithubAppSecrets = { clientSecret: created.client_secret, privateKey: created.pem, eventsKey: created.webhook_secret }
        const encrypted = await encryptUtils.encryptObject(secrets)
        await transaction(async (manager) => {
            const repo = appRepo(manager)
            await repo.update({ active: true }, { active: false })
            await repo.insert({ id: apId(), appId: String(created.id), clientId: created.client_id, slug: created.slug, name: created.name, secrets: encrypted, active: true, lastEventAt: null })
        })
        log.info({ githubApp: { slug: created.slug } }, '[vbGithubApps#finishSetup] Our GitHub App is set up')
    },
    async retire(): Promise<void> {
        await appRepo().update({ active: true }, { active: false })
        log.info('[vbGithubApps#retire] New sign-ins stop using this GitHub App')
    },
    async view(): Promise<GithubAppView | null> {
        const app = await this.active()
        return isNil(app) ? null : {
            name: app.name,
            address: this.addressOf(app),
            lastEventAt: isNil(app.lastEventAt) ? null : dayjs(app.lastEventAt).toISOString(),
        }
    },
    addressOf({ slug }: { slug: string }): string {
        return `https://github.com/apps/${encodeURIComponent(slug)}`
    },
    async all(): Promise<VbGithubApp[]> {
        return appRepo().find({ order: { active: 'DESC', created: 'DESC' } })
    },
    async heardFrom({ id }: { id: string }): Promise<void> {
        await appRepo().createQueryBuilder().update()
            .set({ lastEventAt: dayjs().toISOString() })
            .where('"id" = :id AND ("lastEventAt" IS NULL OR "lastEventAt" < now() - interval \'1 minute\')', { id })
            .execute()
    },
})

const CLOCK_DIFFERENCE_SECONDS = 60
const PASS_SECONDS = 8 * 60
const MAX_OWN_NAME = 24
const EVENTS = ['push', 'issues', 'issue_comment', 'pull_request', 'repository']
const NewApp = z.object({
    id: z.number(),
    slug: z.string().min(1),
    name: z.string(),
    client_id: z.string().min(1),
    client_secret: z.string().min(1),
    webhook_secret: z.string().min(1),
    pem: z.string().min(1),
})

const GithubAppSecrets = z.object({
    clientSecret: z.string(),
    privateKey: z.string(),
    eventsKey: z.string(),
})
export type GithubAppSecrets = z.infer<typeof GithubAppSecrets>

export const GithubAppForm = z.object({
    address: z.string(),
    manifest: z.string(),
})
export type GithubAppForm = z.infer<typeof GithubAppForm>

export const GithubAppView = z.object({
    name: z.string(),
    address: z.string(),
    lastEventAt: z.string().nullable(),
})
export type GithubAppView = z.infer<typeof GithubAppView>
