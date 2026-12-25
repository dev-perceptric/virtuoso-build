import { BaseModelSchema, DateOrString } from '@activepieces/core-utils'
import { z } from 'zod'

export const LibraryKind = z.enum(['website', 'files', 'notion', 'github', 'confluence'])
export type LibraryKind = z.infer<typeof LibraryKind>

export const LibraryScope = z.enum(['team', 'company'])
export type LibraryScope = z.infer<typeof LibraryScope>

export const LibraryRefresh = z.enum(['daily', 'weekly', 'never'])
export type LibraryRefresh = z.infer<typeof LibraryRefresh>

export const LibraryStatus = z.enum(['waiting', 'reading', 'ready', 'failed'])
export type LibraryStatus = z.infer<typeof LibraryStatus>

export const VbSource = z.object({
    ...BaseModelSchema,
    platformId: z.string(),
    projectId: z.string(),
    addedByUserId: z.string().nullable(),
    kind: LibraryKind,
    name: z.string(),
    url: z.string().nullable(),
    scope: LibraryScope,
    refresh: LibraryRefresh,
    status: LibraryStatus,
    error: z.string().nullable(),
    pagesFound: z.number(),
    pagesRead: z.number(),
    embeddedWith: z.string().nullable(),
    lastSyncedAt: z.nullable(DateOrString),
    lastTriedAt: z.nullable(DateOrString),
    nextSyncAt: z.nullable(DateOrString),
})
export type VbSource = z.infer<typeof VbSource>

export const VbDocument = z.object({
    ...BaseModelSchema,
    platformId: z.string(),
    projectId: z.string(),
    sourceId: z.string(),
    title: z.string(),
    url: z.string().nullable(),
    fileId: z.string().nullable(),
    status: LibraryStatus,
    error: z.string().nullable(),
    textHash: z.string().nullable(),
    text: z.string(),
    externalId: z.string().nullable(),
    externalType: z.string().nullable(),
    parentExternalId: z.string().nullable(),
    version: z.string().nullable(),
    editedAt: z.nullable(DateOrString),
    readAt: z.nullable(DateOrString),
})
export type VbDocument = z.infer<typeof VbDocument>

export const VbPiece = z.object({
    ...BaseModelSchema,
    platformId: z.string(),
    projectId: z.string(),
    sourceId: z.string(),
    documentId: z.string(),
    position: z.number(),
    heading: z.string(),
    content: z.string(),
    hash: z.string(),
})
export type VbPiece = z.infer<typeof VbPiece>

export const SourceView = VbSource.pick({
    id: true,
    created: true,
    projectId: true,
    kind: true,
    name: true,
    url: true,
    scope: true,
    refresh: true,
    status: true,
    error: true,
    pagesFound: true,
    pagesRead: true,
    lastSyncedAt: true,
}).extend({
    pages: z.number(),
    failedPages: z.number(),
    canChange: z.boolean(),
})
export type SourceView = z.infer<typeof SourceView>

export const DocumentView = VbDocument.pick({
    id: true,
    title: true,
    url: true,
    fileId: true,
    status: true,
    error: true,
    updated: true,
})
export type DocumentView = z.infer<typeof DocumentView>

export const LibraryMatch = z.object({
    pieceId: z.string(),
    documentId: z.string(),
    title: z.string(),
    heading: z.string(),
    text: z.string(),
    url: z.string().nullable(),
    kind: LibraryKind,
    sourceName: z.string(),
})
export type LibraryMatch = z.infer<typeof LibraryMatch>

export const LibraryPassage = z.object({
    documentId: z.string(),
    title: z.string(),
    url: z.string().nullable(),
    hasFile: z.boolean(),
    kind: LibraryKind,
    sourceName: z.string(),
    scope: LibraryScope,
    lastSyncedAt: z.nullable(DateOrString),
    before: z.string().nullable(),
    hit: z.string(),
    after: z.string().nullable(),
})
export type LibraryPassage = z.infer<typeof LibraryPassage>

export const LibraryCitation = z.object({
    number: z.number(),
    documentId: z.string().nullable(),
    pieceId: z.string().nullable(),
    title: z.string(),
    kind: z.enum([...LibraryKind.options, 'slack']),
    url: z.string().nullable(),
})
export type LibraryCitation = z.infer<typeof LibraryCitation>

export type LibraryReader = {
    platformId: string
    projectId: string
}
