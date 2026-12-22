import { ActivepiecesError, ErrorCode, isNil, tryCatch } from '@activepieces/core-utils'
import { ApEdition, PrincipalType, UserInvitation } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { userIdentityService } from '../../authentication/user-identity/user-identity-service'
import { authenticateOrThrow } from '../../core/security/v2/authn/authenticate'
import { system } from '../../helper/system/system'
import { AppSystemProp } from '../../helper/system/system-props'
import { userService } from '../../user/user-service'
import { userInvitationsService } from '../../user-invitations/user-invitation.service'
import { companySpaces } from './company-spaces'

export const companyInvitations = (log: FastifyBaseLogger) => ({
    async whoMustAccept({ invitation, authorization }: WhoMustAcceptParams): Promise<InvitationHolder> {
        const invited = await userIdentityService(log).getIdentityByEmail(invitation.email)
        if (isNil(invited)) {
            return InvitationHolder.NEW_PERSON
        }
        const signedInIdentityId = await signedInIdentity({ authorization, log })
        return signedInIdentityId === invited.id ? InvitationHolder.SIGNED_IN : InvitationHolder.SIGNED_OUT
    },
    async getForSignUp({ invitationToken, email }: GetForSignUpParams): Promise<UserInvitation | null> {
        if (!companySpaces.isEnabled() || isNil(invitationToken)) {
            return null
        }
        const invitation = await userInvitationsService(log).getOneByInvitationTokenOrThrow(invitationToken)
        if (invitation.email.toLowerCase().trim() !== email.toLowerCase().trim()) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: 'This invitation was sent to a different email' },
            })
        }
        return invitation
    },
    async isSignUpOpen({ email }: { email: string }): Promise<boolean> {
        if (system.getEdition() === ApEdition.CLOUD || system.get(AppSystemProp.ALLOW_OPEN_SIGN_UP) === 'true') {
            return true
        }
        return await userInvitationsService(log).hasAnyAcceptedInvitationsForEmail({ email }) || await companySpaces.hasNoCompanies()
    },
    async assertSignUpIsOpen({ email, invitation }: { email: string, invitation: UserInvitation | null }): Promise<void> {
        if (!isNil(invitation) || await this.isSignUpOpen({ email })) {
            return
        }
        log.info({ user: { email } }, '[companyInvitations] Sign-up refused because open sign-up is off')
        throw new ActivepiecesError({
            code: ErrorCode.INVITATION_ONLY_SIGN_UP,
            params: { message: 'User is not invited to any platform' },
        })
    },
})

async function signedInIdentity({ authorization, log }: { authorization: string | null, log: FastifyBaseLogger }): Promise<string | null> {
    if (isNil(authorization)) {
        return null
    }
    const { data: principal } = await tryCatch(() => authenticateOrThrow(log, authorization))
    if (isNil(principal)) {
        return null
    }
    if (principal.type === PrincipalType.ONBOARDING) {
        return principal.id
    }
    if (principal.type !== PrincipalType.USER) {
        return null
    }
    const user = await userService(log).getOneOrFail({ id: principal.id })
    return user.identityId
}

export enum InvitationHolder {
    NEW_PERSON = 'NEW_PERSON',
    SIGNED_IN = 'SIGNED_IN',
    SIGNED_OUT = 'SIGNED_OUT',
}

type WhoMustAcceptParams = {
    invitation: UserInvitation
    authorization: string | null
}

type GetForSignUpParams = {
    invitationToken: string | undefined
    email: string
}
