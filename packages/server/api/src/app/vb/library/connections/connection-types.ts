import { BaseModelSchema, DateOrString } from '@activepieces/core-utils'
import { z } from 'zod'
import { EncryptedObject } from '../../../helper/encryption'

export const ConnectedKind = z.enum(['github', 'confluence'])
export type ConnectedKind = z.infer<typeof ConnectedKind>

export const LibraryPlace = z.object({
    id: z.string().min(1).max(200),
    title: z.string().max(300),
    groupId: z.string(),
    groupName: z.string(),
    url: z.string(),
    isPrivate: z.boolean(),
})
export type LibraryPlace = z.infer<typeof LibraryPlace>

export const VbLibraryLogin = z.object({
    ...BaseModelSchema,
    platformId: z.string(),
    projectId: z.string(),
    sourceId: z.string().nullable(),
    userId: z.string(),
    kind: ConnectedKind,
    clientId: z.string(),
    accountName: z.string(),
    tokens: EncryptedObject.nullable(),
    places: z.array(LibraryPlace),
    lookedAt: z.nullable(DateOrString),
})
export type VbLibraryLogin = z.infer<typeof VbLibraryLogin>

export const PlaceChoices = z.object({
    accountName: z.string(),
    places: z.array(LibraryPlace),
    chosen: z.array(z.string()),
    isCutOff: z.boolean(),
})
export type PlaceChoices = z.infer<typeof PlaceChoices>

export const LibraryConnection = z.object({
    kind: ConnectedKind,
    accountName: z.string(),
    connectedBy: z.string().nullable(),
    places: z.array(LibraryPlace),
})
export type LibraryConnection = z.infer<typeof LibraryConnection>

export const PlaceChange = z.discriminatedUnion('type', [
    z.object({ type: z.literal('files'), placeId: z.string() }),
    z.object({ type: z.literal('issue'), placeId: z.string(), number: z.number().int().positive() }),
    z.object({ type: z.literal('access') }),
    z.object({ type: z.literal('recent') }),
])
export type PlaceChange = z.infer<typeof PlaceChange>

export type KnownPlaceItem = {
    placeId: string | null
    type: string | null
    version: string | null
    url: string | null
}
export type KnownPlaceItems = Map<string, KnownPlaceItem>

export type PlaceItemEvent = {
    type: 'item'
    id: string
    itemType: string
    placeId: string
    title: string
    text: string
    url: string
    version: string
    editedAt: string | null
    readAt: string
    found: number
}

export type PlaceEvent =
    | PlaceItemEvent
    | { type: 'same', id: string, placeId: string, url: string, found: number }
    | { type: 'gone', id: string }
    | { type: 'lost', placeId: string }
    | { type: 'open', placeId: string }
    | { type: 'full' }

export type PlaceReader = {
    readAll: (params: { known: KnownPlaceItems, limit: number }) => AsyncGenerator<PlaceEvent>
    readChanged: (params: { known: KnownPlaceItems, limit: number, change: PlaceChange }) => AsyncGenerator<PlaceEvent>
}

export type SignedIn = {
    clientId: string
    accountName: string
    tokens: ServiceTokens
}

export const ServiceTokens = z.object({
    accessToken: z.string().min(1),
    refreshToken: z.string().nullable(),
})
export type ServiceTokens = z.infer<typeof ServiceTokens>
