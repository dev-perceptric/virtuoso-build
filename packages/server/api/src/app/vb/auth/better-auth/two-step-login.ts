import { ActivepiecesError, ErrorCode } from '@activepieces/core-utils'
import { userIdentityRepository } from '../../../authentication/user-identity/user-identity-service'
import { system } from '../../../helper/system/system'
import { AppSystemProp } from '../../../helper/system/system-props'

export const twoStepLogin = {
    async assertNotRequired({ email }: { email: string }): Promise<void> {
        if (system.getBoolean(AppSystemProp.VB_BETTER_AUTH) !== true) {
            return
        }
        const isRequired = await userIdentityRepository().existsBy({ email: email.toLowerCase().trim(), twoFactorEnabled: true })
        if (isRequired) {
            throw new ActivepiecesError({ code: ErrorCode.SIGN_IN_METHOD_NOT_ALLOWED, params: {} })
        }
    },
}
