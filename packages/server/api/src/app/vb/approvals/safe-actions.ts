import { AppSystemProp } from '../../helper/system/system-props'
import { vbSwitches } from '../switches'

export const vbSafeActions = {
    enabledFor(platformId: string): boolean {
        return vbSwitches.isOnFor({ prop: AppSystemProp.VB_SAFE_ACTIONS, platformId })
    },
}
