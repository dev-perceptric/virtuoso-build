import { QueryRunner } from 'typeorm'
import { Migration } from '../../../migration'

export class VbGithubAndConfluence1900000000010 implements Migration {
    name = 'VbGithubAndConfluence1900000000010'
    breaking = false

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "vb_library_login" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "sourceId" character varying(21),
                "userId" character varying(21) NOT NULL,
                "kind" character varying NOT NULL,
                "clientId" character varying NOT NULL,
                "accountName" character varying NOT NULL,
                "tokens" jsonb,
                "places" jsonb NOT NULL DEFAULT '[]',
                "lookedAt" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "pk_vb_library_login" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_library_login_project_id" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_vb_library_login_source_id" FOREIGN KEY ("sourceId") REFERENCES "vb_source"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_library_login_source_id" ON "vb_library_login" ("sourceId")')
        await queryRunner.query('CREATE INDEX "idx_vb_library_login_project_id" ON "vb_library_login" ("projectId")')
        await queryRunner.query('CREATE INDEX "idx_vb_library_login_kind_client_id" ON "vb_library_login" ("kind", "clientId")')
        await queryRunner.query(`
            CREATE TABLE "vb_github_app" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "appId" character varying NOT NULL,
                "clientId" character varying NOT NULL,
                "slug" character varying NOT NULL,
                "name" character varying NOT NULL,
                "secrets" jsonb NOT NULL,
                "active" boolean NOT NULL,
                "lastEventAt" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "pk_vb_github_app" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_github_app_client_id" ON "vb_github_app" ("clientId")')
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_github_app_active" ON "vb_github_app" ("active") WHERE "active"')
        await queryRunner.query('ALTER TABLE "vb_document" ADD COLUMN "version" character varying')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE "vb_document" DROP COLUMN "version"')
        await queryRunner.query('DROP TABLE "vb_github_app"')
        await queryRunner.query('DROP TABLE "vb_library_login"')
    }
}
