import { ActivepiecesError, apId, ErrorCode, isNil } from '@activepieces/core-utils'
import { DefaultProjectRole, PlatformRole, PrincipalType, Project, ProjectType, User, UserIdentity, UserIdentityProvider, UserPrincipal } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { IsNull } from 'typeorm'
import { userIdentityRepository, userIdentityService } from '../../authentication/user-identity/user-identity-service'
import { distributedLock, distributedStore } from '../../database/redis-connections'
import { system } from '../../helper/system/system'
import { AppSystemProp } from '../../helper/system/system-props'
import { platformService } from '../../platform/platform.service'
import { projectRepo } from '../../project/project-repo'
import { projectService } from '../../project/project-service'
import { userRepo, userService } from '../../user/user-service'
import { projectMemberService } from '../ce/project-members'
import { VbClaims } from './vb-token'

export const vbProvision = (log: FastifyBaseLogger) => ({
    async principalFromVb(claims: VbClaims): Promise<UserPrincipal> {
        const platformId = await resolvePlatformId()
        const cacheKey = cacheKeyFor({ claims, platformId })
        const cached = await distributedStore.get<CachedPrincipal>(cacheKey)
        if (!isNil(cached)) {
            return toPrincipal({ cached, claims })
        }
        const provisioned = await distributedLock(log).runExclusive({
            key: `vb:provision:${platformId}:${claims.wid}`,
            timeoutInSeconds: LOCK_TIMEOUT_SECONDS,
            fn: () => provision({ claims, platformId, log }),
        })
        await distributedStore.put(cacheKey, provisioned, CACHE_TTL_SECONDS)
        return toPrincipal({ cached: provisioned, claims })
    },
})

async function provision({ claims, platformId, log }: ProvisionParams): Promise<CachedPrincipal> {
    const user = await upsertUser({ claims, platformId, log })
    const project = await upsertProject({ claims, platformId, ownerId: user.id, log })
    await projectMemberService(log).upsert({
        projectId: project.id,
        userId: user.id,
        projectRoleName: claims.role === 'owner' ? DefaultProjectRole.ADMIN : DefaultProjectRole.EDITOR,
    })
    return { userId: user.id, platformId, projectId: project.id }
}

async function upsertUser({ claims, platformId, log }: ProvisionParams): Promise<User> {
    const names = splitName({ name: claims.name, email: claims.email })
    const byExternalId = await userRepo().findOneBy({ platformId, externalId: claims.sub })
    if (!isNil(byExternalId)) {
        await syncIdentityNames({ identityId: byExternalId.identityId, names, log })
        return byExternalId
    }
    const identity = await findOrCreateIdentity({ email: claims.email, names, log })
    const byIdentity = await userRepo().findOneBy({ platformId, identityId: identity.id })
    if (!isNil(byIdentity)) {
        await userRepo().update({ id: byIdentity.id, platformId }, { externalId: claims.sub })
        return { ...byIdentity, externalId: claims.sub }
    }
    return userService(log).create({
        identityId: identity.id,
        platformId,
        externalId: claims.sub,
        platformRole: PlatformRole.MEMBER,
    })
}

async function findOrCreateIdentity({ email, names, log }: { email: string, names: Names, log: FastifyBaseLogger }): Promise<UserIdentity> {
    const existing = await userIdentityService(log).getIdentityByEmail(email)
    if (!isNil(existing)) {
        return existing
    }
    return userIdentityService(log).create({
        email,
        password: apId() + apId(),
        firstName: names.firstName,
        lastName: names.lastName,
        trackEvents: false,
        newsLetter: false,
        provider: UserIdentityProvider.JWT,
        verified: true,
    })
}

async function syncIdentityNames({ identityId, names, log }: { identityId: string, names: Names, log: FastifyBaseLogger }): Promise<void> {
    const identity = await userIdentityRepository().findOneBy({ id: identityId })
    if (isNil(identity) || (identity.firstName === names.firstName && identity.lastName === names.lastName)) {
        return
    }
    await userIdentityService(log).updateNames({ id: identityId, firstName: names.firstName, lastName: names.lastName })
}

async function upsertProject({ claims, platformId, ownerId, log }: ProvisionParams & { ownerId: string }): Promise<Project> {
    const existing = await projectRepo().findOneBy({ platformId, externalId: claims.wid, deleted: IsNull() })
    if (isNil(existing)) {
        return projectService(log).create({
            ownerId,
            platformId,
            displayName: claims.wname,
            type: ProjectType.TEAM,
            externalId: claims.wid,
        })
    }
    if (existing.displayName !== claims.wname) {
        await projectRepo().update({ id: existing.id, platformId }, { displayName: claims.wname })
        return { ...existing, displayName: claims.wname }
    }
    return existing
}

async function resolvePlatformId(): Promise<string> {
    const configured = system.get(AppSystemProp.VB_PLATFORM_ID)
    if (!isNil(configured) && configured.length > 0) {
        return configured
    }
    const oldest = await platformService(system.globalLogger()).getOldestPlatform()
    if (isNil(oldest)) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHENTICATION,
            params: { message: 'Automations are not set up yet' },
        })
    }
    return oldest.id
}

function splitName({ name, email }: { name: string | null, email: string }): Names {
    const trimmed = name?.trim() ?? ''
    if (trimmed.length === 0) {
        return { firstName: email.split('@')[0], lastName: '' }
    }
    const [firstName, ...rest] = trimmed.split(/\s+/)
    return { firstName, lastName: rest.join(' ') }
}

function cacheKeyFor({ claims, platformId }: { claims: VbClaims, platformId: string }): string {
    const fingerprint = [claims.wname, claims.email, claims.name ?? '', claims.role].join('\u0000')
    return `vb:principal:v1:${platformId}:${claims.sub}:${claims.wid}:${Buffer.from(fingerprint).toString('base64url')}`
}

function toPrincipal({ cached, claims }: { cached: CachedPrincipal, claims: VbClaims }): UserPrincipal {
    return {
        id: cached.userId,
        type: PrincipalType.USER,
        platform: { id: cached.platformId },
        vb: {
            projectId: cached.projectId,
            permissions: claims.per,
            expiresAt: claims.exp,
        },
    }
}

const CACHE_TTL_SECONDS = 300
const LOCK_TIMEOUT_SECONDS = 30

type CachedPrincipal = {
    userId: string
    platformId: string
    projectId: string
}

type Names = {
    firstName: string
    lastName: string
}

type ProvisionParams = {
    claims: VbClaims
    platformId: string
    log: FastifyBaseLogger
}
