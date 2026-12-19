import { QueryRunner } from 'typeorm'
import { Migration } from '../../../migration'

export class VbAgents1900000000001 implements Migration {
    name = 'VbAgents1900000000001'
    breaking = false

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "vb_agent" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "name" character varying NOT NULL,
                "description" character varying NOT NULL DEFAULT '',
                "instructions" character varying NOT NULL DEFAULT '',
                "tier" character varying NOT NULL DEFAULT 'fast',
                "tools" jsonb NOT NULL DEFAULT '[]',
                "outputFields" jsonb NOT NULL DEFAULT '[]',
                "maxSteps" integer NOT NULL DEFAULT 15,
                "avatarSeed" character varying NOT NULL,
                CONSTRAINT "pk_vb_agent" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_agent_project_id" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE INDEX "idx_vb_agent_project_id" ON "vb_agent" ("projectId")')
        await queryRunner.query(`
            CREATE TABLE "vb_agent_run" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "agentId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "source" character varying NOT NULL,
                "flowRunId" character varying,
                "waitpointId" character varying,
                "prompt" character varying NOT NULL,
                "status" character varying NOT NULL,
                "transcript" jsonb NOT NULL DEFAULT '[]',
                "output" jsonb,
                "error" character varying,
                "toolCalls" integer NOT NULL DEFAULT 0,
                "finished" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "pk_vb_agent_run" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_agent_run_agent_id" FOREIGN KEY ("agentId") REFERENCES "vb_agent"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_vb_agent_run_project_id" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE INDEX "idx_vb_agent_run_project_id_agent_id_created" ON "vb_agent_run" ("projectId", "agentId", "created")')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP TABLE "vb_agent_run"')
        await queryRunner.query('DROP TABLE "vb_agent"')
    }
}
