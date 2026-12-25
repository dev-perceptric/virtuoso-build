import { isNil } from '@activepieces/core-utils'
import { system } from '../../helper/system/system'
import { AppSystemProp } from '../../helper/system/system-props'

export const vbSafeActions = {
    enabledFor(platformId: string): boolean {
        const value = system.get(AppSystemProp.VB_SAFE_ACTIONS)
        if (isNil(value)) {
            return false
        }
        const entries = value.split(',').map((entry) => entry.trim())
        return entries.includes('true') || entries.includes(platformId)
    },
}
