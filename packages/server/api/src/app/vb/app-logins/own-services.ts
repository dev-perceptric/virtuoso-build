import { AppSystemProp } from '../../helper/system/system-props'
import { vbSwitches } from '../switches'

export const ownServices = {
    on(): OwnService[] {
        return OWN_SERVICES.filter(({ prop }) => vbSwitches.isOn(prop)).map(({ service }) => service)
    },
}

const OWN_SERVICES: { prop: AppSystemProp, service: OwnService }[] = [
    { prop: AppSystemProp.VB_CONFLUENCE, service: { host: 'auth.atlassian.com', displayName: 'Confluence in Knowledge', logoUrl: '/app-logos/confluence.svg' } },
]

type OwnService = {
    host: string
    displayName: string
    logoUrl: string
}
