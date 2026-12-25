import { QueryRunner } from 'typeorm'
import { Migration } from '../../../migration'

export class VbLibrary1900000000006 implements Migration {
    name = 'VbLibrary1900000000006'
    breaking = false

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "vb_source" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "addedByUserId" character varying(21),
                "kind" character varying NOT NULL,
                "name" character varying NOT NULL,
                "url" character varying,
                "scope" character varying NOT NULL,
                "refresh" character varying NOT NULL,
                "status" character varying NOT NULL,
                "error" character varying,
                "pagesFound" integer NOT NULL DEFAULT 0,
                "pagesRead" integer NOT NULL DEFAULT 0,
                "embeddedWith" character varying,
                "lastSyncedAt" TIMESTAMP WITH TIME ZONE,
                "lastTriedAt" TIMESTAMP WITH TIME ZONE,
                "nextSyncAt" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "pk_vb_source" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_source_platform_id" FOREIGN KEY ("platformId") REFERENCES "platform"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_vb_source_project_id" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE INDEX "idx_vb_source_platform_id_project_id" ON "vb_source" ("platformId", "projectId")')
        await queryRunner.query(`
            CREATE TABLE "vb_document" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "sourceId" character varying(21) NOT NULL,
                "title" character varying NOT NULL,
                "url" character varying,
                "fileId" character varying(21),
                "status" character varying NOT NULL,
                "error" character varying,
                "textHash" character varying,
                "text" text NOT NULL DEFAULT '',
                CONSTRAINT "pk_vb_document" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_document_source_id" FOREIGN KEY ("sourceId") REFERENCES "vb_source"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_document_source_id_url" ON "vb_document" ("sourceId", "url")')
        await queryRunner.query(`
            CREATE TABLE "vb_piece" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "sourceId" character varying(21) NOT NULL,
                "documentId" character varying(21) NOT NULL,
                "position" integer NOT NULL,
                "heading" text NOT NULL,
                "content" text NOT NULL,
                "hash" character varying NOT NULL,
                "words" tsvector NOT NULL GENERATED ALWAYS AS (to_tsvector('english'::regconfig, "heading" || ' '::text || "content")) STORED,
                CONSTRAINT "pk_vb_piece" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_piece_document_id" FOREIGN KEY ("documentId") REFERENCES "vb_document"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE INDEX "idx_vb_piece_platform_id" ON "vb_piece" ("platformId")')
        await queryRunner.query('CREATE INDEX "idx_vb_piece_source_id" ON "vb_piece" ("sourceId")')
        await queryRunner.query('CREATE INDEX "idx_vb_piece_document_id_position" ON "vb_piece" ("documentId", "position")')
        await queryRunner.query('ALTER TABLE "vb_agent" ADD COLUMN "searchesLibrary" boolean NOT NULL DEFAULT false')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE "vb_agent" DROP COLUMN "searchesLibrary"')
        await queryRunner.query('DROP TABLE IF EXISTS "vb_piece_vector"')
        await queryRunner.query('DROP TABLE "vb_piece"')
        await queryRunner.query('DROP TABLE "vb_document"')
        await queryRunner.query('DROP TABLE "vb_source"')
    }
}
