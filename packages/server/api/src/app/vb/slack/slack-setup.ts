import { ActivepiecesError, ErrorCode, isNil } from '@activepieces/core-utils'
import dayjs from 'dayjs'
import { repoFactory } from '../../core/db/repo-factory'
import { domainHelper } from '../../helper/domain-helper'
import { encryptUtils } from '../../helper/encryption'
import { VbAppLoginEntity } from '../app-logins/app-login.entity'
import { SLACK_BOT_SCOPES, SLACK_HOST, SLACK_PATHS, SLACK_PERSON_SCOPES, SlackSetup } from './slack-types'

const appLoginRepo = repoFactory(VbAppLoginEntity)

export const vbSlackSetup = {
    async get(): Promise<SlackSetup> {
        const app = await appLoginRepo().findOneBy({ tokenHost: SLACK_HOST, active: true })
        return {
            manifest: JSON.stringify(await manifest(), null, 2),
            hasSigningSecret: !isNil(app?.eventsKey),
            lastEventAt: isNil(app?.lastEventAt) ? null : dayjs(app.lastEventAt).toISOString(),
        }
    },
    async saveSigningSecret({ signingSecret }: { signingSecret: string }): Promise<void> {
        const eventsKey = await encryptUtils.encryptString(signingSecret)
        const { affected } = await appLoginRepo().update({ tokenHost: SLACK_HOST, active: true }, { eventsKey, lastEventAt: null })
        if (affected === 0) {
            throw new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message: 'slack_not_set_up' } })
        }
    },
}

async function manifest(): Promise<Record<string, unknown>> {
    const [events, buttons, signedIn, connected] = await Promise.all([
        domainHelper.getPublicApiUrl({ path: SLACK_PATHS.events }),
        domainHelper.getPublicApiUrl({ path: SLACK_PATHS.buttons }),
        domainHelper.getPublicUrl({ path: SLACK_PATHS.signedIn }),
        domainHelper.getPublicUrl({ path: 'redirect' }),
    ])
    return {
        display_information: { name: 'VirtuosoBuild', description: 'Ask about your work and get things done, without leaving Slack.' },
        features: {
            app_home: { home_tab_enabled: false, messages_tab_enabled: true, messages_tab_read_only_enabled: false },
            bot_user: { display_name: 'VirtuosoBuild', always_online: true },
        },
        oauth_config: { redirect_urls: [signedIn, connected], scopes: { bot: SLACK_BOT_SCOPES, user: SLACK_PERSON_SCOPES } },
        settings: {
            event_subscriptions: { request_url: events, bot_events: ['app_mention', 'app_uninstalled', 'message.im', 'tokens_revoked'] },
            interactivity: { is_enabled: true, request_url: buttons },
            org_deploy_enabled: false,
            socket_mode_enabled: false,
            token_rotation_enabled: false,
        },
    }
}
