import { QueryRunner } from 'typeorm'
import { Migration } from '../../../migration'

export class VbSafeActions1900000000004 implements Migration {
    name = 'VbSafeActions1900000000004'
    breaking = false

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE "app_connection" ADD COLUMN "privateToUserId" character varying(21)')
        await queryRunner.query('ALTER TABLE "app_connection" ADD CONSTRAINT "fk_app_connection_private_to_user_id" FOREIGN KEY ("privateToUserId") REFERENCES "user"("id") ON DELETE CASCADE NOT VALID')
        await queryRunner.query('ALTER TABLE "app_connection" VALIDATE CONSTRAINT "fk_app_connection_private_to_user_id"')
        await queryRunner.query('ALTER TABLE "vb_agent_run" ADD COLUMN "startedByUserId" character varying(21)')
        await queryRunner.query('ALTER TABLE "vb_agent_run" ADD COLUMN "state" jsonb')
        await queryRunner.query(`
            CREATE TABLE "vb_approval" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "userId" character varying(21),
                "source" character varying NOT NULL,
                "conversationId" character varying(21),
                "turnId" character varying(21),
                "agentRunId" character varying(21),
                "agentName" character varying,
                "toolCallId" character varying,
                "title" character varying NOT NULL,
                "pieceName" character varying,
                "connectionName" character varying,
                "classification" character varying,
                "details" jsonb NOT NULL DEFAULT '[]',
                "payload" jsonb NOT NULL,
                "status" character varying NOT NULL DEFAULT 'pending',
                "result" jsonb,
                "decidedByUserId" character varying(21),
                "decidedAt" TIMESTAMP WITH TIME ZONE,
                "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL,
                "followedUp" boolean NOT NULL DEFAULT false,
                CONSTRAINT "pk_vb_approval" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_approval_project_id" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_vb_approval_conversation_id" FOREIGN KEY ("conversationId") REFERENCES "vb_chat_conversation"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_vb_approval_agent_run_id" FOREIGN KEY ("agentRunId") REFERENCES "vb_agent_run"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE INDEX "idx_vb_approval_project_id_user_id_created" ON "vb_approval" ("projectId", "userId", "created")')
        await queryRunner.query('CREATE INDEX "idx_vb_approval_conversation_id" ON "vb_approval" ("conversationId")')
        await queryRunner.query('CREATE INDEX "idx_vb_approval_turn_id" ON "vb_approval" ("turnId")')
        await queryRunner.query('CREATE INDEX "idx_vb_approval_agent_run_id" ON "vb_approval" ("agentRunId")')
        await queryRunner.query('CREATE INDEX "idx_vb_approval_status_expires_at" ON "vb_approval" ("status", "expiresAt")')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP TABLE "vb_approval"')
        await queryRunner.query('ALTER TABLE "vb_agent_run" DROP COLUMN "state"')
        await queryRunner.query('ALTER TABLE "vb_agent_run" DROP COLUMN "startedByUserId"')
        await queryRunner.query('DELETE FROM "app_connection" WHERE "privateToUserId" IS NOT NULL')
        await queryRunner.query('ALTER TABLE "app_connection" DROP COLUMN "privateToUserId"')
    }
}
