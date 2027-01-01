import { isNil } from '@activepieces/core-utils'
import { OtpType, UserIdentity, UserInvitation } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import nodemailer from 'nodemailer'
import { distributedStore } from '../../database/redis-connections'
import { domainHelper } from '../../helper/domain-helper'
import { rejectedPromiseHandler } from '../../helper/promise-handler'
import { system } from '../../helper/system/system'
import { AppSystemProp } from '../../helper/system/system-props'
import { projectService } from '../../project/project-service'
import { PlanNotice } from '../billing/plans/plan-types'
import { vbEmailBrand } from '../brand/email-brand'
import { projectRoleService } from './project-members'

export const emailService = (log: FastifyBaseLogger) => ({
    async sendInvitation({ userInvitation, invitationLink }: SendInvitationParams): Promise<void> {
        const invitedTo = await invitedToName({ userInvitation, log })
        await deliver({
            to: userInvitation.email,
            subject: `You're invited to ${invitedTo}`,
            template: 'invitation-email',
            values: { projectName: invitedTo, setupLink: invitationLink },
            log,
        })
    },
    async sendOtp({ userIdentity, otp, type }: SendOtpParams): Promise<void> {
        if (type === OtpType.EMAIL_VERIFICATION && userIdentity.verified) {
            return
        }
        const { subject, template, linkPath } = OTP_EMAILS[type]
        const setupLink = isNil(linkPath) ? '' : await domainHelper.getPublicUrl({
            path: `${linkPath}?${new URLSearchParams({ otpcode: otp, identityId: userIdentity.id })}`,
        })
        rejectedPromiseHandler(deliver({
            to: userIdentity.email,
            subject,
            template,
            values: { code: otp, setupLink },
            log,
        }), log)
    },
    async sendPlatformDeleted({ email, purgeDate }: SendPlatformDeletedParams): Promise<void> {
        await deliver({
            to: email,
            subject: 'Your platform has been deleted',
            template: 'platform-deleted',
            values: { purgeDate },
            log,
        })
    },
    async sendAiLimit({ email, kind, usedUsd, limitUsd }: SendAiLimitParams): Promise<void> {
        const { subject, headline, detail } = AI_LIMIT_EMAILS[kind]
        await deliver({
            to: email,
            subject,
            template: 'ai-limit',
            values: {
                headline,
                detail,
                used: `$${usedUsd.toFixed(2)}`,
                limit: `$${limitUsd.toFixed(2)}`,
                usageLink: await domainHelper.getPublicUrl({ path: 'platform/ai-use' }),
            },
            log,
        })
    },
    async sendPlanNotice({ email, notice, until }: SendPlanNoticeParams): Promise<void> {
        const { subject, headline, detail } = PLAN_EMAILS[notice]
        await deliver({
            to: email,
            subject,
            template: 'plan-notice',
            values: { headline, detail: detail(until), planLink: await domainHelper.getPublicUrl({ path: 'platform/plan' }) },
            log,
        })
    },
    async sendChatInvite({ email, personName, projectId, conversationId }: SendChatInviteParams): Promise<void> {
        await deliver({
            to: email,
            subject: `${personName} added you to a chat`,
            template: 'chat-invite',
            values: { personName, chatLink: await domainHelper.getPublicUrl({ path: `projects/${projectId}/chat/${conversationId}` }) },
            log,
        })
    },
    async sendProjectMemberAdded({ userInvitation }: SendProjectMemberAddedParams): Promise<void> {
        const projectName = await invitedToName({ userInvitation, log })
        const loginLink = await domainHelper.getPublicUrl({
            path: isNil(userInvitation.projectId) ? '' : `projects/${userInvitation.projectId}`,
        })
        rejectedPromiseHandler(deliver({
            to: userInvitation.email,
            subject: `You've been added to ${projectName}`,
            template: 'project-member-added',
            values: { projectName, loginLink, role: await roleName(userInvitation) },
            log,
        }), log)
    },
})

export const smtpEmailSender = (_log: FastifyBaseLogger) => ({
    isSmtpConfigured(): boolean {
        return !isNil(readSmtpSettings())
    },
})

function readSmtpSettings(): SmtpSettings | null {
    const host = system.get(AppSystemProp.SMTP_HOST)
    const port = system.getNumber(AppSystemProp.SMTP_PORT)
    const username = system.get(AppSystemProp.SMTP_USERNAME)
    const password = system.get(AppSystemProp.SMTP_PASSWORD)
    const senderEmail = system.get(AppSystemProp.SMTP_SENDER_EMAIL)
    if (!host || !port || !username || !password || !senderEmail) {
        return null
    }
    return {
        host,
        port,
        username,
        password,
        senderEmail,
        senderName: system.get(AppSystemProp.SMTP_SENDER_NAME) || null,
        verifiesCertificate: system.get(AppSystemProp.SMTP_TLS_REJECT_UNAUTHORIZED) !== 'false',
    }
}

async function deliver({ to, subject, template, values, log }: DeliverParams): Promise<void> {
    const settings = readSmtpSettings()
    if (isNil(settings)) {
        log.info({ email: { template } }, 'Email delivery is not configured')
        return
    }
    if (!await claimSendSlot({ to, template })) {
        throw new Error(`Email limit reached: ${MAX_EMAILS_PER_WINDOW} "${template}" emails an hour to one address`)
    }
    const publicUrl = domainHelper.getConfiguredPublicUrl()
    const html = await vbEmailBrand.render({ template, publicUrl, values })
    const usesImplicitTls = settings.port === IMPLICIT_TLS_PORT
    const transport = nodemailer.createTransport({
        host: settings.host,
        port: settings.port,
        secure: usesImplicitTls,
        requireTLS: !usesImplicitTls && settings.verifiesCertificate,
        auth: { user: settings.username, pass: settings.password },
        tls: { rejectUnauthorized: settings.verifiesCertificate },
        connectionTimeout: SMTP_TIMEOUT_MS,
        greetingTimeout: SMTP_TIMEOUT_MS,
        socketTimeout: SMTP_TIMEOUT_MS,
    })
    await transport.sendMail({
        from: {
            name: settings.senderName ?? vbEmailBrand.vars({ publicUrl }).platformName,
            address: settings.senderEmail,
        },
        to: { name: '', address: to },
        subject,
        html,
    })
    log.info({ email: { template } }, 'Email sent')
}

async function claimSendSlot({ to, template }: ClaimSendSlotParams): Promise<boolean> {
    for (let slot = 0; slot < MAX_EMAILS_PER_WINDOW; slot++) {
        const claimed = await distributedStore.putIfAbsent(`vb-email-sent:${template}:${to.toLowerCase()}:${slot}`, true, SEND_WINDOW_SECONDS)
        if (claimed) {
            return true
        }
    }
    return false
}

async function invitedToName({ userInvitation, log }: InvitedToNameParams): Promise<string> {
    const project = isNil(userInvitation.projectId) ? null : await projectService(log).getOne(userInvitation.projectId)
    return project?.displayName ?? vbEmailBrand.vars({ publicUrl: domainHelper.getConfiguredPublicUrl() }).platformName
}

async function roleName({ projectRole, projectRoleId, platformRole }: UserInvitation): Promise<string> {
    const name = projectRole?.name
        ?? (isNil(projectRoleId) ? platformRole : (await projectRoleService.getOneOrThrowById({ id: projectRoleId })).name)
        ?? DEFAULT_ROLE_NAME
    return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase()
}

const IMPLICIT_TLS_PORT = 465
const SMTP_TIMEOUT_MS = 10_000
const MAX_EMAILS_PER_WINDOW = 5
const SEND_WINDOW_SECONDS = 60 * 60
const DEFAULT_ROLE_NAME = 'Member'

const OTP_EMAILS: Record<OtpType, OtpEmail> = {
    [OtpType.EMAIL_VERIFICATION]: { subject: 'Verify your email address', template: 'verify-email', linkPath: 'verify-email' },
    [OtpType.PASSWORD_RESET]: { subject: 'Reset your password', template: 'reset-password', linkPath: 'reset-password' },
    [OtpType.EMAIL_LOGIN]: { subject: 'Your sign-in code', template: 'login-code', linkPath: null },
    [OtpType.EMAIL_CHANGE]: { subject: 'Confirm your new email address', template: 'email-change-code', linkPath: null },
}

const AI_LIMIT_EMAILS = {
    near: {
        subject: 'You have used 80% of this month\'s AI limit',
        headline: 'You\'re close to your AI limit',
        detail: 'Chat and agents keep working until the limit is reached. Nothing extra is charged.',
    },
    stopped: {
        subject: 'Your AI limit for this month is reached',
        headline: 'Your AI limit is reached',
        detail: 'Chat and agents have stopped answering until next month, or until you raise the limit. Nothing extra is charged.',
    },
}

const PLAN_EMAILS: Record<PlanNotice, PlanEmail> = {
    payment: {
        subject: 'Your payment did not go through',
        headline: 'Your payment did not go through',
        detail: (until) => `Everything keeps working until ${until}. After that, people can look but not change anything. Nothing is deleted. Update your card to fix it.`,
    },
    people: {
        subject: 'More people than your plan has room for',
        headline: 'Your plan is too small for your team',
        detail: (until) => `Everything keeps working until ${until}. After that, people can look but not change anything. Nothing is deleted. Remove some people or pick a bigger plan.`,
    },
    trial_ending: {
        subject: 'Your free trial ends soon',
        headline: 'Your free trial ends soon',
        detail: (until) => `Your trial runs until ${until}. Pick a plan before then, so your agents and automations keep running. Nothing is deleted if you need more time to decide.`,
    },
    trial_over: {
        subject: 'Pick a plan to keep going',
        headline: 'Your company has no active plan',
        detail: () => 'Chat, agents and automations have stopped, and nobody can change anything for now. Everything you made is still there, and it starts again as soon as you pick a plan.',
    },
    read_only: {
        subject: 'Your company can only look at things now',
        headline: 'Changes are paused for your company',
        detail: () => 'Chat, agents and automations have stopped, and nobody can change anything. Nothing is deleted, and everything starts again as soon as your plan is in order.',
    },
}

type PlanEmail = {
    subject: string
    headline: string
    detail: (until: string) => string
}

type SendPlanNoticeParams = {
    email: string
    notice: PlanNotice
    until: string
}

type OtpEmail = {
    subject: string
    template: string
    linkPath: string | null
}

type SmtpSettings = {
    host: string
    port: number
    username: string
    password: string
    senderEmail: string
    senderName: string | null
    verifiesCertificate: boolean
}

type SendInvitationParams = {
    userInvitation: UserInvitation
    invitationLink: string
}

type SendOtpParams = {
    platformId: string | null
    userIdentity: UserIdentity
    otp: string
    type: OtpType
}

type SendPlatformDeletedParams = {
    platformId: string
    email: string
    purgeDate: string
}

type SendChatInviteParams = {
    email: string
    personName: string
    projectId: string
    conversationId: string
}

type SendAiLimitParams = {
    email: string
    kind: keyof typeof AI_LIMIT_EMAILS
    usedUsd: number
    limitUsd: number
}

type SendProjectMemberAddedParams = {
    userInvitation: UserInvitation
}

type InvitedToNameParams = {
    userInvitation: UserInvitation
    log: FastifyBaseLogger
}

type ClaimSendSlotParams = {
    to: string
    template: string
}

type DeliverParams = ClaimSendSlotParams & {
    subject: string
    values: Record<string, string>
    log: FastifyBaseLogger
}
