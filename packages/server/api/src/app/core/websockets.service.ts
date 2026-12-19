import { ActivepiecesError, ErrorCode, isNil, Permission, ProjectRole } from '@activepieces/core-utils'
import { ApiToWorkerContract, createNotifyClient, Principal, PrincipalForType, PrincipalType, VbPrincipalScope, WebsocketServerEvent } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { Socket } from 'socket.io'
import { rejectedPromiseHandler } from '../helper/promise-handler'
import { app } from '../server'
import { vbPermissions } from '../vb/auth/vb-permissions'
import { projectMemberService } from '../vb/ce/project-members'
import { authenticateOrThrow } from './security/v2/authn/authenticate'

export type WebsocketListener<T, PR extends PrincipalType.USER | PrincipalType.WORKER> = (socket: Socket) => (data: T, principal: PrincipalForType<PR>, projectId: PR extends PrincipalType.USER ? string : null, callback?: (data: unknown) => void) => Promise<void>

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ListenerMap<PR extends PrincipalType.USER | PrincipalType.WORKER> = Partial<Record<WebsocketServerEvent, WebsocketListener<any, PR>>>

const WORKERS_ROOM = 'WORKERS'

const listener = {
    [PrincipalType.USER]: {} as ListenerMap<PrincipalType.USER>,
    [PrincipalType.WORKER]: {} as ListenerMap<PrincipalType.WORKER>,
}

const eventPermissions: Partial<Record<WebsocketServerEvent, Permission>> = {}

const projectRoleBySocket = new WeakMap<Socket, ProjectRole>()
const vbScopeBySocket = new WeakMap<Socket, VbPrincipalScope>()

export const websocketService = {
    to: (workerId: string) => app!.io.to(workerId),
    socketHasPermission: ({ socket, permission }: SocketHasPermissionParams): boolean => hasPermission({ role: projectRoleBySocket.get(socket), scope: vbScopeBySocket.get(socket), permission }),
    notifyWorkers: () => createNotifyClient<ApiToWorkerContract>(app!.io.to(WORKERS_ROOM)),
    async init(socket: Socket, log: FastifyBaseLogger): Promise<void> {
        const listenersAttached = attachListeners({ socket, log }).catch((error: unknown) => {
            log.warn({ error }, 'Websocket connection refused')
            socket.disconnect(true)
        })
        socket.use((_packet, next) => {
            listenersAttached.finally(() => next()).catch(() => undefined)
        })
        await listenersAttached
    },
    async verifyPrincipal(socket: Socket): Promise<Principal> {
        // VB-SEAM: sockets accept VirtuosoBuild tokens through the same sign-in path as HTTP.
        const token: unknown = socket.handshake.auth.token
        if (typeof token !== 'string' || token.length === 0) {
            throw new ActivepiecesError({ code: ErrorCode.AUTHENTICATION, params: { message: 'Token is required' } })
        }
        return authenticateOrThrow(app!.log, `Bearer ${token}`)
    },
    addListener<T, PR extends PrincipalType.WORKER | PrincipalType.USER>(principalType: PR, event: WebsocketServerEvent, handler: WebsocketListener<T, PR>, permission?: Permission): void {
        switch (principalType) {
            case PrincipalType.USER: {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                listener[PrincipalType.USER][event] = handler as unknown as WebsocketListener<any, PrincipalType.USER>
                if (!isNil(permission)) {
                    eventPermissions[event] = permission
                }
                break
            }
            case PrincipalType.WORKER: {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                listener[PrincipalType.WORKER][event] = handler as unknown as WebsocketListener<any, PrincipalType.WORKER>
                break
            }
        }
    },
    emitWithAck<T = unknown>(event: WebsocketServerEvent, workerId: string, data?: unknown): Promise<T> {
        return app!.io.to([workerId]).timeout(4000).emitWithAck(event, data)
    },
}

async function attachListeners({ socket, log }: AttachListenersParams): Promise<void> {
    const principal = await websocketService.verifyPrincipal(socket)
    const type = principal.type
    if (![PrincipalType.USER, PrincipalType.WORKER].includes(type)) {
        return
    }

    const castedType = type as keyof typeof listener
    const projectId = socket.handshake.auth.projectId
    let projectRole: ProjectRole | undefined
    switch (type) {
        case PrincipalType.USER: {
            const scope = vbPermissions.scopeOf(principal)
            if (!isNil(scope)) {
                vbPermissions.assertProject({ scope, projectId })
                vbScopeBySocket.set(socket, scope)
                closeWhenTokenExpires({ socket, expiresAt: scope.expiresAt })
            }
            projectRole = await validateProjectId({ userId: principal.id, projectId, log })
            projectRoleBySocket.set(socket, projectRole)
            log.info({
                message: 'User connected',
                user: { id: principal.id },
                project: { id: projectId },
            })
            await socket.join(projectId)
            await socket.join(principal.id)
            break
        }
        case PrincipalType.WORKER: {
            const workerId = socket.handshake.auth.workerId
            log.info({
                message: 'Worker connected',
                worker: { id: workerId },
            })
            await socket.join(workerId)
            await socket.join(WORKERS_ROOM)
            break
        }
        default: {
            throw new ActivepiecesError({
                code: ErrorCode.AUTHENTICATION,
                params: {
                    message: 'Invalid principal type',
                },
            })
        }
    }
    for (const [event, handler] of Object.entries(listener[castedType])) {
        // Socket.IO emits the reserved lowercase 'disconnect' per-socket; map our DISCONNECT enum
        // onto it or the handler never fires (it never did — worker cleanup relied on the 60s sweep).
        const socketEvent = event === WebsocketServerEvent.DISCONNECT ? 'disconnect' : event
        socket.on(socketEvent, async (data, callback) => {
            // Permissions are a project-role concept, so they only apply to USER principals.
            const requiredPermission = castedType === PrincipalType.USER
                ? eventPermissions[event as WebsocketServerEvent]
                : undefined
            if (!isNil(requiredPermission) && !hasPermission({ role: projectRole, scope: vbScopeBySocket.get(socket), permission: requiredPermission })) {
                log.warn({ event, userId: principal.id, projectId, requiredPermission }, 'Websocket event blocked: missing permission')
                return
            }
            return rejectedPromiseHandler(handler(socket)(data, principal, projectId, callback), log)
        })
    }
}

const validateProjectId = async ({ userId, projectId, log }: ValidateProjectIdArgs): Promise<ProjectRole> => {
    if (isNil(projectId)) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHENTICATION,
            params: {
                message: 'Project ID is required',
            },
        })
    }
    const role = await projectMemberService(log).getRole({
        projectId,
        userId,
    })

    if (isNil(role)) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHORIZATION,
            params: {
                message: 'User not allowed to access this project',
            },
        })
    }
    return role
}

function hasPermission({ role, scope, permission }: { role: ProjectRole | undefined, scope: VbPrincipalScope | undefined, permission: Permission }): boolean {
    const roleAllows = !isNil(role) && (role.permissions ?? []).includes(permission)
    if (isNil(scope)) {
        return roleAllows
    }
    return roleAllows && vbPermissions.has({ scope, permission: vbPermissions.requiredFor(permission) })
}

function closeWhenTokenExpires({ socket, expiresAt }: { socket: Socket, expiresAt: number }): void {
    const remainingMs = Math.max(0, expiresAt * 1000 - Date.now())
    const timer = setTimeout(() => socket.disconnect(true), remainingMs)
    socket.once('disconnect', () => clearTimeout(timer))
}

type ValidateProjectIdArgs = {
    userId: string
    projectId?: string
    log: FastifyBaseLogger
}

type SocketHasPermissionParams = {
    socket: Socket
    permission: Permission
}

type AttachListenersParams = {
    socket: Socket
    log: FastifyBaseLogger
}
