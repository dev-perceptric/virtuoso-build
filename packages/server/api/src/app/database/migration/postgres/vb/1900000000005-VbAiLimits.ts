import { QueryRunner } from 'typeorm'
import { Migration } from '../../../migration'

export class VbAiLimits1900000000005 implements Migration {
    name = 'VbAiLimits1900000000005'
    breaking = false

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "vb_ai_usage" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "source" character varying NOT NULL,
                "agentId" character varying(21),
                "agentName" character varying,
                "provider" character varying NOT NULL,
                "model" character varying NOT NULL,
                "sharedKey" boolean NOT NULL,
                "status" character varying NOT NULL,
                "inputTokens" integer NOT NULL DEFAULT 0,
                "outputTokens" integer NOT NULL DEFAULT 0,
                "costUsd" double precision,
                CONSTRAINT "pk_vb_ai_usage" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_ai_usage_platform_id" FOREIGN KEY ("platformId") REFERENCES "platform"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE INDEX "idx_vb_ai_usage_platform_id_created" ON "vb_ai_usage" ("platformId", "created")')
        await queryRunner.query(`
            CREATE TABLE "vb_ai_limit" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "limitUsd" double precision,
                "ceilingUsd" double precision,
                "warnedMonth" character varying,
                "stoppedMonth" character varying,
                CONSTRAINT "pk_vb_ai_limit" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_ai_limit_platform_id" FOREIGN KEY ("platformId") REFERENCES "platform"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_ai_limit_platform_id" ON "vb_ai_limit" ("platformId")')
        await queryRunner.query(`
            CREATE TABLE "vb_app_login" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "tokenHost" character varying NOT NULL,
                "clientId" character varying NOT NULL,
                "clientSecret" jsonb NOT NULL,
                "active" boolean NOT NULL,
                CONSTRAINT "pk_vb_app_login" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_app_login_token_host_client_id" ON "vb_app_login" ("tokenHost", "clientId")')
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_app_login_active_token_host" ON "vb_app_login" ("tokenHost") WHERE "active"')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP TABLE "vb_app_login"')
        await queryRunner.query('DROP TABLE "vb_ai_limit"')
        await queryRunner.query('DROP TABLE "vb_ai_usage"')
    }
}
