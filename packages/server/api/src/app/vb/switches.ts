import { system } from '../helper/system/system'
import { AppSystemProp } from '../helper/system/system-props'

export const vbSwitches = {
    values(prop: AppSystemProp): string[] {
        return (system.get(prop) ?? '').split(',').map((entry) => entry.trim())
    },
    isOnFor({ prop, platformId }: { prop: AppSystemProp, platformId: string }): boolean {
        const entries = vbSwitches.values(prop)
        return entries.includes('true') || entries.includes(platformId)
    },
    isOn(prop: AppSystemProp): boolean {
        return vbSwitches.values(prop).some((entry) => entry.length > 0 && entry !== 'false')
    },
}
