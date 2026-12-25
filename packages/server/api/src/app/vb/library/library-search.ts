import { ActivepiecesError, DateOrString, ErrorCode, isNil, tryCatch } from '@activepieces/core-utils'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { databaseConnection } from '../../database/database-connection'
import { vbLibraryEmbedder } from './library-embedder'
import { LibraryKind, LibraryMatch, LibraryPassage, LibraryReader, LibraryScope } from './library-types'
import { vbLibraryVectors } from './library-vectors'

export const vbLibrarySearch = (log: FastifyBaseLogger) => ({
    async hasSources({ reader }: { reader: LibraryReader }): Promise<boolean> {
        const rows: unknown[] = await databaseConnection().query(`SELECT 1 FROM "vb_source" "source" WHERE ${CAN_READ} LIMIT 1`, readerParams(reader))
        return rows.length > 0
    },
    async find({ query, reader }: { query: string, reader: LibraryReader }): Promise<LibraryMatch[]> {
        const question = query.trim().slice(0, MAX_QUERY)
        if (question.length === 0) {
            return []
        }
        const [byWords, byMeaning] = await Promise.all([searchWords({ question, reader }), searchMeaning({ question, reader, log })])
        const ranked = rank({ byWords, byMeaning })
        const rows = MatchRows.parse(await databaseConnection().query(MATCHES_SQL, [...readerParams(reader), ranked]))
        const byId = new Map(rows.map((row) => [row.pieceId, row]))
        const perDocument = new Map<string, number>()
        return ranked.flatMap((id) => {
            const row = byId.get(id)
            const count = perDocument.get(row?.documentId ?? '') ?? 0
            if (isNil(row) || count >= PIECES_PER_DOCUMENT) {
                return []
            }
            perDocument.set(row.documentId, count + 1)
            return [row]
        }).slice(0, MAX_MATCHES)
    },
    async open({ documentId, part, reader }: { documentId: string, part: number, reader: LibraryReader }): Promise<OpenedPage | null> {
        const [page] = PageRows.parse(await databaseConnection().query(PAGE_SQL, [...readerParams(reader), documentId]))
        if (isNil(page)) {
            return null
        }
        const parts = Math.max(1, Math.ceil(page.text.length / PART_LENGTH))
        const chosen = Math.min(Math.max(1, part), parts)
        return { ...page, text: page.text.slice((chosen - 1) * PART_LENGTH, chosen * PART_LENGTH), part: chosen, parts }
    },
    async passage({ documentId, pieceId, reader }: { documentId: string, pieceId: string | null, reader: LibraryReader }): Promise<LibraryPassage> {
        const [page] = PageRows.parse(await databaseConnection().query(PAGE_SQL, [...readerParams(reader), documentId]))
        if (isNil(page)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'library_document', entityId: documentId } })
        }
        const around = AroundRows.parse(await databaseConnection().query(AROUND_SQL, [documentId, pieceId]))
        const textAt = (offset: number): string | null => around.find((piece) => piece.offset === offset)?.content ?? null
        return {
            documentId,
            title: page.title,
            url: page.url,
            hasFile: !isNil(page.fileId),
            kind: page.kind,
            sourceName: page.sourceName,
            scope: page.scope,
            lastSyncedAt: page.lastSyncedAt,
            before: ending(textAt(-1)),
            hit: textAt(0) ?? page.text.slice(0, SNIPPET_LENGTH),
            after: beginning(textAt(1)),
        }
    },
    async fileOf({ documentId, reader }: { documentId: string, reader: LibraryReader }): Promise<{ fileId: string, projectId: string, title: string }> {
        const [page] = PageRows.parse(await databaseConnection().query(PAGE_SQL, [...readerParams(reader), documentId]))
        if (isNil(page?.fileId)) {
            throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType: 'library_file', entityId: documentId } })
        }
        return { fileId: page.fileId, projectId: page.projectId, title: page.title }
    },
})

async function searchWords({ question, reader }: { question: string, reader: LibraryReader }): Promise<Candidate[]> {
    return Candidates.parse(await databaseConnection().query(WORDS_SQL, [...readerParams(reader), question, CANDIDATES]))
}

async function searchMeaning({ question, reader, log }: { question: string, reader: LibraryReader, log: FastifyBaseLogger }): Promise<Candidate[]> {
    const { data, error } = await tryCatch(async () => {
        const model = await vbLibraryEmbedder.model()
        if (isNil(model)) {
            return []
        }
        const [embedding] = await vbLibraryEmbedder.embed({ texts: [question], reader, log })
        return Candidates.parse(await databaseConnection().query(MEANING_SQL, [...readerParams(reader), vbLibraryVectors.toText(embedding), model, CANDIDATES]))
    })
    if (!isNil(error)) {
        log.warn({ error, project: { id: reader.projectId } }, '[vbLibrarySearch] Search by meaning did not work, so only words were used')
    }
    return data ?? []
}

function rank({ byWords, byMeaning }: { byWords: Candidate[], byMeaning: Candidate[] }): string[] {
    const isGood = new Set([
        ...byWords.filter((candidate) => candidate.score >= GOOD_WORDS).map((candidate) => candidate.id),
        ...byMeaning.filter((candidate) => candidate.score >= GOOD_MEANING).map((candidate) => candidate.id),
    ])
    const points = new Map<string, number>()
    for (const list of [byWords, byMeaning]) {
        list.forEach((candidate, index) => points.set(candidate.id, (points.get(candidate.id) ?? 0) + 1 / (RANK_CONSTANT + index)))
    }
    return [...points].filter(([id]) => isGood.has(id)).sort((a, b) => b[1] - a[1]).map(([id]) => id)
}

function readerParams({ platformId, projectId }: LibraryReader): string[] {
    return [platformId, projectId]
}

function ending(text: string | null): string | null {
    return isNil(text) || text.length <= SNIPPET_LENGTH ? text : `…${text.slice(-SNIPPET_LENGTH)}`
}

function beginning(text: string | null): string | null {
    return isNil(text) || text.length <= SNIPPET_LENGTH ? text : `${text.slice(0, SNIPPET_LENGTH)}…`
}

const MAX_QUERY = 1000
const MAX_MATCHES = 8
const PIECES_PER_DOCUMENT = 2
const CANDIDATES = 40
const RANK_CONSTANT = 60
const GOOD_WORDS = 0.5
const GOOD_MEANING = 0.3
const PART_LENGTH = 12_000
const SNIPPET_LENGTH = 300
const CAN_READ = '"source"."platformId" = $1 AND ("source"."projectId" = $2 OR "source"."scope" = \'company\')'
const WORDS_SQL = `
    WITH "asked" AS (SELECT DISTINCT "lexeme" FROM unnest(to_tsvector('english'::regconfig, $3))),
    "readable" AS (
        SELECT "piece"."id", "piece"."words" FROM "vb_piece" "piece"
        JOIN "vb_source" "source" ON "source"."id" = "piece"."sourceId"
        WHERE "piece"."platformId" = $1 AND ${CAN_READ}
    ),
    "found" AS (
        SELECT "readable"."id", "asked"."lexeme" FROM "readable"
        JOIN "asked" ON "readable"."words" @@ quote_literal("asked"."lexeme")::tsquery
    ),
    "weight" AS (
        SELECT "asked"."lexeme", ln(1 + (SELECT COUNT(*) FROM "readable")::float / GREATEST(COUNT("found"."id"), 0.5)) AS "value"
        FROM "asked" LEFT JOIN "found" ON "found"."lexeme" = "asked"."lexeme" GROUP BY "asked"."lexeme"
    )
    SELECT "found"."id", SUM("weight"."value") / (SELECT SUM("value") FROM "weight") AS "score"
    FROM "found" JOIN "weight" ON "weight"."lexeme" = "found"."lexeme"
    GROUP BY "found"."id" ORDER BY "score" DESC, "found"."id" LIMIT $4
`
const MEANING_SQL = `
    SELECT "piece"."id", 1 - ("vector"."embedding" <=> $3::halfvec) AS "score"
    FROM "vb_piece" "piece"
    JOIN "vb_source" "source" ON "source"."id" = "piece"."sourceId"
    JOIN "vb_piece_vector" "vector" ON "vector"."pieceId" = "piece"."id" AND "vector"."model" = $4
    WHERE "piece"."platformId" = $1 AND ${CAN_READ}
    ORDER BY "vector"."embedding" <=> $3::halfvec LIMIT $5
`
const MATCHES_SQL = `
    SELECT "piece"."id" AS "pieceId", "piece"."documentId", "piece"."heading", "piece"."content" AS "text",
        "document"."title", "document"."url", "source"."kind", "source"."name" AS "sourceName"
    FROM "vb_piece" "piece"
    JOIN "vb_document" "document" ON "document"."id" = "piece"."documentId"
    JOIN "vb_source" "source" ON "source"."id" = "piece"."sourceId"
    WHERE "piece"."id" = ANY($3) AND ${CAN_READ}
`
const PAGE_SQL = `
    SELECT "document"."title", "document"."url", "document"."fileId", "document"."projectId", "document"."text",
        "source"."kind", "source"."name" AS "sourceName", "source"."scope", "source"."lastSyncedAt"
    FROM "vb_document" "document"
    JOIN "vb_source" "source" ON "source"."id" = "document"."sourceId"
    WHERE "document"."id" = $3 AND ${CAN_READ}
`
const AROUND_SQL = `
    SELECT "piece"."position" - "hit"."position" AS "offset", "piece"."content"
    FROM "vb_piece" "piece" JOIN "vb_piece" "hit" ON "hit"."documentId" = "piece"."documentId"
    WHERE "piece"."documentId" = $1 AND "hit"."id" = $2 AND abs("piece"."position" - "hit"."position") <= 1
`

const Candidates = z.array(z.object({ id: z.string(), score: z.coerce.number() }))
type Candidate = z.infer<typeof Candidates>[number]

const MatchRows = z.array(LibraryMatch)
const AroundRows = z.array(z.object({ offset: z.coerce.number(), content: z.string() }))
const PageRows = z.array(z.object({
    title: z.string(),
    url: z.string().nullable(),
    fileId: z.string().nullable(),
    projectId: z.string(),
    text: z.string(),
    kind: LibraryKind,
    sourceName: z.string(),
    scope: LibraryScope,
    lastSyncedAt: z.nullable(DateOrString),
}))

type OpenedPage = {
    title: string
    url: string | null
    kind: LibraryKind
    sourceName: string
    text: string
    part: number
    parts: number
}
