import { FastifyBaseLogger } from 'fastify'

export const emailService = (log: FastifyBaseLogger) => ({
    async sendInvitation(params: Record<string, unknown>): Promise<void> {
        log.info({ email: { kind: 'invitation', keys: Object.keys(params) } }, 'Email delivery is not configured')
    },
    async sendOtp(params: Record<string, unknown>): Promise<void> {
        log.info({ email: { kind: 'otp', keys: Object.keys(params) } }, 'Email delivery is not configured')
    },
    async sendPlatformDeleted(params: Record<string, unknown>): Promise<void> {
        log.info({ email: { kind: 'platform-deleted', keys: Object.keys(params) } }, 'Email delivery is not configured')
    },
    async sendProjectMemberAdded(params: Record<string, unknown>): Promise<void> {
        log.info({ email: { kind: 'member-added', keys: Object.keys(params) } }, 'Email delivery is not configured')
    },
})

export const smtpEmailSender = (_log: FastifyBaseLogger) => ({
    isSmtpConfigured(): boolean {
        return false
    },
})
