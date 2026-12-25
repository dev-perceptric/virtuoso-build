import { ProjectType } from '@activepieces/shared'
import { AppSystemProp } from '../../helper/system/system-props'
import { projectRepo } from '../../project/project-service'
import { vbSafeActions } from '../approvals/safe-actions'
import { vbSwitches } from '../switches'
import { ChatStatus } from './chat-types'

export const vbSharedChats = {
    enabledFor(platformId: string): boolean {
        return vbSwitches.isOnFor({ prop: AppSystemProp.VB_SHARED_CHATS, platformId })
    },
    async status({ projectId }: { projectId: string }): Promise<ChatStatus> {
        const { platformId, type } = await projectRepo().findOneOrFail({ select: ['id', 'platformId', 'type'], where: { id: projectId } })
        const isOn = vbSharedChats.enabledFor(platformId)
        const mayShare = isOn && vbSafeActions.enabledFor(platformId)
        return { isOn, canInvite: mayShare && type === ProjectType.TEAM, needsTeam: mayShare && type !== ProjectType.TEAM }
    },
}
