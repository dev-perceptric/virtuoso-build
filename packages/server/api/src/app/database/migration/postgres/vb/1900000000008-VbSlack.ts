import { QueryRunner } from 'typeorm'
import { Migration } from '../../../migration'

export class VbSlack1900000000008 implements Migration {
    name = 'VbSlack1900000000008'
    breaking = false

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "vb_slack_workspace" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "connectedByUserId" character varying(21) NOT NULL,
                "clientId" character varying NOT NULL,
                "slackTeamId" character varying NOT NULL,
                "slackTeamName" character varying NOT NULL,
                "botUserId" character varying NOT NULL,
                "tokens" jsonb NOT NULL,
                CONSTRAINT "pk_vb_slack_workspace" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_slack_workspace_project_id" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_slack_workspace_client_id_slack_team_id" ON "vb_slack_workspace" ("clientId", "slackTeamId")')
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_slack_workspace_project_id" ON "vb_slack_workspace" ("projectId")')
        await queryRunner.query(`
            CREATE TABLE "vb_slack_person" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "userId" character varying(21) NOT NULL,
                "clientId" character varying NOT NULL,
                "slackTeamId" character varying NOT NULL,
                "slackTeamName" character varying NOT NULL,
                "slackUserId" character varying NOT NULL,
                "tokens" jsonb NOT NULL,
                CONSTRAINT "pk_vb_slack_person" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_slack_person_user_id" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_slack_person_user_id" ON "vb_slack_person" ("userId")')
        await queryRunner.query('CREATE INDEX "idx_vb_slack_person_client_id_slack_team_id_slack_user_id" ON "vb_slack_person" ("clientId", "slackTeamId", "slackUserId")')
        await queryRunner.query(`
            CREATE TABLE "vb_slack_thread" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "workspaceId" character varying(21) NOT NULL,
                "conversationId" character varying(21) NOT NULL,
                "userId" character varying(21) NOT NULL,
                "channelId" character varying NOT NULL,
                "threadTs" character varying NOT NULL,
                "isPrivate" boolean NOT NULL,
                CONSTRAINT "pk_vb_slack_thread" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_slack_thread_workspace_id" FOREIGN KEY ("workspaceId") REFERENCES "vb_slack_workspace"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_vb_slack_thread_conversation_id" FOREIGN KEY ("conversationId") REFERENCES "vb_chat_conversation"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_slack_thread_place" ON "vb_slack_thread" ("workspaceId", "channelId", "threadTs", "userId")')
        await queryRunner.query('CREATE INDEX "idx_vb_slack_thread_conversation_id" ON "vb_slack_thread" ("conversationId")')
        await queryRunner.query(`
            ALTER TABLE "vb_approval"
                ADD COLUMN "slackThreadId" character varying(21),
                ADD COLUMN "slackMessageTs" character varying,
                ADD CONSTRAINT "fk_vb_approval_slack_thread_id" FOREIGN KEY ("slackThreadId") REFERENCES "vb_slack_thread"("id") ON DELETE SET NULL
        `)
        await queryRunner.query('CREATE INDEX "idx_vb_approval_slack_thread_id" ON "vb_approval" ("slackThreadId")')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP INDEX "idx_vb_approval_slack_thread_id"')
        await queryRunner.query('ALTER TABLE "vb_approval" DROP CONSTRAINT "fk_vb_approval_slack_thread_id", DROP COLUMN "slackThreadId", DROP COLUMN "slackMessageTs"')
        await queryRunner.query('DROP TABLE "vb_slack_thread"')
        await queryRunner.query('DROP TABLE "vb_slack_person"')
        await queryRunner.query('DROP TABLE "vb_slack_workspace"')
    }
}
