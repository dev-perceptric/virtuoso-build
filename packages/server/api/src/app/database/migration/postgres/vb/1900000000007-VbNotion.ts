import { QueryRunner } from 'typeorm'
import { Migration } from '../../../migration'

export class VbNotion1900000000007 implements Migration {
    name = 'VbNotion1900000000007'
    breaking = false

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "vb_notion_login" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "sourceId" character varying(21),
                "userId" character varying(21) NOT NULL,
                "clientId" character varying NOT NULL,
                "botId" character varying NOT NULL,
                "workspaceId" character varying NOT NULL,
                "workspaceName" character varying NOT NULL,
                "tokens" jsonb NOT NULL,
                "roots" jsonb NOT NULL DEFAULT '[]',
                CONSTRAINT "pk_vb_notion_login" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_notion_login_project_id" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_vb_notion_login_source_id" FOREIGN KEY ("sourceId") REFERENCES "vb_source"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_notion_login_source_id" ON "vb_notion_login" ("sourceId")')
        await queryRunner.query('CREATE INDEX "idx_vb_notion_login_project_id" ON "vb_notion_login" ("projectId")')
        await queryRunner.query('CREATE INDEX "idx_vb_notion_login_workspace_id_client_id" ON "vb_notion_login" ("workspaceId", "clientId")')
        await queryRunner.query(`
            ALTER TABLE "vb_document"
                ADD COLUMN "externalId" character varying,
                ADD COLUMN "externalType" character varying,
                ADD COLUMN "parentExternalId" character varying,
                ADD COLUMN "editedAt" TIMESTAMP WITH TIME ZONE,
                ADD COLUMN "readAt" TIMESTAMP WITH TIME ZONE
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_document_source_id_external_id" ON "vb_document" ("sourceId", "externalId")')
        await queryRunner.query(`
            ALTER TABLE "vb_app_login"
                ADD COLUMN "eventsKey" jsonb,
                ADD COLUMN "waitingEventsKey" jsonb,
                ADD COLUMN "lastEventAt" TIMESTAMP WITH TIME ZONE
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE "vb_app_login" DROP COLUMN "eventsKey", DROP COLUMN "waitingEventsKey", DROP COLUMN "lastEventAt"')
        await queryRunner.query('DROP INDEX "idx_vb_document_source_id_external_id"')
        await queryRunner.query('ALTER TABLE "vb_document" DROP COLUMN "externalId", DROP COLUMN "externalType", DROP COLUMN "parentExternalId", DROP COLUMN "editedAt", DROP COLUMN "readAt"')
        await queryRunner.query('DROP TABLE "vb_notion_login"')
    }
}
