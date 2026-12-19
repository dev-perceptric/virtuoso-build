import { QueryRunner } from 'typeorm'
import { Migration } from '../../../migration'

export class VbChat1900000000002 implements Migration {
    name = 'VbChat1900000000002'
    breaking = false

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "vb_chat_conversation" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "userId" character varying(21) NOT NULL,
                "title" character varying NOT NULL DEFAULT '',
                "messages" jsonb NOT NULL DEFAULT '[]',
                CONSTRAINT "pk_vb_chat_conversation" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_chat_conversation_project_id" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE INDEX "idx_vb_chat_conversation_project_id_user_id_updated" ON "vb_chat_conversation" ("projectId", "userId", "updated")')
        await queryRunner.query(`
            CREATE TABLE "vb_chat_mcp_server" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "name" character varying NOT NULL,
                "url" character varying NOT NULL,
                "token" jsonb,
                CONSTRAINT "pk_vb_chat_mcp_server" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_chat_mcp_server_project_id" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE INDEX "idx_vb_chat_mcp_server_project_id" ON "vb_chat_mcp_server" ("projectId")')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP TABLE "vb_chat_mcp_server"')
        await queryRunner.query('DROP TABLE "vb_chat_conversation"')
    }
}
