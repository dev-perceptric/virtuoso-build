import { ActivepiecesError, ErrorCode } from '@activepieces/core-utils'
import { OtpType, ResetPasswordRequestBody } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { turnstile } from '../../authentication/lib/turnstile'
import { otpService } from '../../authentication/otp/otp-service'
import { userIdentityService } from '../../authentication/user-identity/user-identity-service'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { authnRateLimit } from '../../core/security/rate-limit'
import { networkUtils } from '../../helper/network-utils'

export const vbPasswordResetController: FastifyPluginAsyncZod = async (app) => {
    app.post('/reset-password', ResetPasswordRequest, async (req, res) => {
        const { identityId, otp, newPassword, captchaToken } = req.body
        await turnstile.assertSolved({ token: captchaToken, remoteIp: networkUtils.clientIp(req), log: req.log })
        const linkIsValid = await otpService(req.log).confirm({ identityId, type: OtpType.PASSWORD_RESET, value: otp })
        if (!linkIsValid) {
            throw new ActivepiecesError({ code: ErrorCode.INVALID_OTP, params: {} })
        }
        await userIdentityService(req.log).updatePassword({ id: identityId, newPassword })
        await otpService(req.log).invalidateAllForIdentity({ identityId })
        return res.code(StatusCodes.NO_CONTENT).send()
    })
}

const ResetPasswordRequest = {
    config: {
        security: securityAccess.public(),
        rateLimit: authnRateLimit,
    },
    schema: {
        body: ResetPasswordRequestBody,
    },
}
