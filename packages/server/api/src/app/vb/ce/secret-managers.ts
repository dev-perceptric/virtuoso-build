import { FastifyBaseLogger } from 'fastify'

export const secretManagersService = (_log: FastifyBaseLogger) => ({
    async resolveObject<T>({ value }: ResolveObjectParams<T>): Promise<T> {
        return value
    },
    async resolveString({ key }: ResolveStringParams): Promise<string> {
        return key
    },
})

export function containsSecretManagerReference(_value: unknown): boolean {
    return false
}

type ResolveObjectParams<T> = {
    value: T
    platformId: string
    projectIds?: string[]
    throwOnFailure?: boolean
}

type ResolveStringParams = {
    key: string
    platformId: string
    projectIds?: string[]
    throwOnFailure?: boolean
}
