import { isNil, tryCatch } from '@activepieces/core-utils'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { databaseConnection } from '../../database/database-connection'

let ready = false

export const vbLibraryVectors = {
    async ensure(log: FastifyBaseLogger): Promise<void> {
        const { error } = await tryCatch(async () => {
            const [state] = z.array(ExtensionState).parse(await databaseConnection().query(EXTENSION_SQL))
            if (state?.installed !== true && state?.available !== true) {
                return
            }
            await databaseConnection().query('CREATE EXTENSION IF NOT EXISTS "vector"')
            await databaseConnection().query(CREATE_TABLE_SQL)
        })
        if (!isNil(error)) {
            log.warn({ error }, '[vbLibraryVectors#ensure] Search by meaning is off, because its table could not be made')
        }
    },
    async isReady(): Promise<boolean> {
        if (ready) {
            return true
        }
        const { data } = await tryCatch(() => databaseConnection().query('SELECT to_regclass(\'"vb_piece_vector"\') IS NOT NULL AS "ready"'))
        ready = data?.[0]?.ready === true
        return ready
    },
    async save({ rows, model }: { rows: { pieceId: string, embedding: number[] }[], model: string }): Promise<void> {
        await databaseConnection().query(SAVE_SQL, [rows.map((row) => row.pieceId), rows.map((row) => vbLibraryVectors.toText(row.embedding)), model])
    },
    async missing({ sourceId, model, limit }: { sourceId: string, model: string, limit: number }): Promise<{ id: string, heading: string, content: string }[]> {
        return MissingPieces.parse(await databaseConnection().query(MISSING_SQL, [sourceId, model, limit]))
    },
    toText(embedding: number[]): string {
        return `[${embedding.join(',')}]`
    },
}

const ExtensionState = z.object({ installed: z.boolean(), available: z.boolean() })
const MissingPieces = z.array(z.object({ id: z.string(), heading: z.string(), content: z.string() }))
const EXTENSION_SQL = `
    SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') AS "installed",
        EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'vector') AS "available"
`
const CREATE_TABLE_SQL = `
    CREATE TABLE IF NOT EXISTS "vb_piece_vector" (
        "pieceId" character varying(21) NOT NULL,
        "model" character varying NOT NULL,
        "embedding" halfvec(768) NOT NULL,
        CONSTRAINT "pk_vb_piece_vector" PRIMARY KEY ("pieceId"),
        CONSTRAINT "fk_vb_piece_vector_piece_id" FOREIGN KEY ("pieceId") REFERENCES "vb_piece"("id") ON DELETE CASCADE
    )
`
const SAVE_SQL = `
    INSERT INTO "vb_piece_vector" ("pieceId", "embedding", "model")
    SELECT "row"."id", "row"."embedding"::halfvec, $3 FROM unnest($1::varchar[], $2::text[]) AS "row"("id", "embedding")
    JOIN "vb_piece" ON "vb_piece"."id" = "row"."id"
    ON CONFLICT ("pieceId") DO UPDATE SET "embedding" = EXCLUDED."embedding", "model" = EXCLUDED."model"
`
const MISSING_SQL = `
    SELECT "piece"."id", "piece"."heading", "piece"."content" FROM "vb_piece" "piece"
    LEFT JOIN "vb_piece_vector" "vector" ON "vector"."pieceId" = "piece"."id" AND "vector"."model" = $2
    WHERE "piece"."sourceId" = $1 AND "vector"."pieceId" IS NULL
    ORDER BY "piece"."documentId", "piece"."position" LIMIT $3
`
