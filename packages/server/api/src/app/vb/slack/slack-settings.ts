import { AppSystemProp } from '../../helper/system/system-props'
import { vbSafeActions } from '../approvals/safe-actions'
import { vbSwitches } from '../switches'

export const vbSlackSettings = {
    enabledFor(platformId: string): boolean {
        return vbSafeActions.enabledFor(platformId) && vbSwitches.isOnFor({ prop: AppSystemProp.VB_SLACK, platformId })
    },
    isOn(): boolean {
        return vbSwitches.isOn(AppSystemProp.VB_SLACK)
    },
}
