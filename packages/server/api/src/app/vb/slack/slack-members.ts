import { isNil, Permission } from '@activepieces/core-utils'
import { UserStatus } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { userService } from '../../user/user-service'
import { projectMemberService } from '../ce/project-members'
import { vbSlackLogins } from './slack-logins'
import { VbSlackWorkspace } from './slack-types'

export const vbSlackMembers = (log: FastifyBaseLogger) => ({
    async may({ projectId, userId, permission }: { projectId: string, userId: string, permission: Permission }): Promise<boolean> {
        const user = await userService(log).get({ id: userId })
        if (isNil(user) || user.status !== UserStatus.ACTIVE) {
            return false
        }
        const role = await projectMemberService(log).getRole({ projectId, userId })
        return role?.permissions.includes(permission) ?? false
    },
    async who({ workspace, slackUserId, permission }: { workspace: VbSlackWorkspace, slackUserId: string, permission: Permission }): Promise<SlackAsker> {
        const person = await vbSlackLogins(log).personIn({ workspace, slackUserId })
        if (isNil(person)) {
            return { type: 'unknown' }
        }
        const isAllowed = await this.may({ projectId: workspace.projectId, userId: person.userId, permission })
        return isAllowed ? { type: 'member', userId: person.userId } : { type: 'not_allowed' }
    },
})

type SlackAsker = { type: 'member', userId: string } | { type: 'unknown' } | { type: 'not_allowed' }
