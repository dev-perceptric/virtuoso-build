import { QueryRunner } from 'typeorm'
import { Migration } from '../../../migration'

export class VbSharedChats1900000000009 implements Migration {
    name = 'VbSharedChats1900000000009'
    breaking = false

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "vb_chat_message" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "position" BIGSERIAL NOT NULL,
                "conversationId" character varying(21) NOT NULL,
                "userId" character varying(21),
                "role" character varying NOT NULL,
                "text" text NOT NULL DEFAULT '',
                "status" character varying NOT NULL DEFAULT 'done',
                "doing" character varying,
                "toolCalls" jsonb NOT NULL DEFAULT '[]',
                "approvals" jsonb NOT NULL DEFAULT '[]',
                "sources" jsonb NOT NULL DEFAULT '[]',
                "foundNothing" boolean NOT NULL DEFAULT false,
                "via" character varying NOT NULL DEFAULT 'app',
                CONSTRAINT "pk_vb_chat_message" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_chat_message_conversation_id" FOREIGN KEY ("conversationId") REFERENCES "vb_chat_conversation"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE INDEX "idx_vb_chat_message_conversation_id_position" ON "vb_chat_message" ("conversationId", "position")')
        await queryRunner.query(`
            CREATE TABLE "vb_chat_member" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "conversationId" character varying(21) NOT NULL,
                "userId" character varying(21) NOT NULL,
                "addedByUserId" character varying(21) NOT NULL,
                "seenAt" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "pk_vb_chat_member" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_chat_member_conversation_id" FOREIGN KEY ("conversationId") REFERENCES "vb_chat_conversation"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_vb_chat_member_user_id" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_chat_member_conversation_id_user_id" ON "vb_chat_member" ("conversationId", "userId")')
        await queryRunner.query('CREATE INDEX "idx_vb_chat_member_user_id" ON "vb_chat_member" ("userId")')
        await queryRunner.query(`
            CREATE TABLE "vb_chat_file" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "conversationId" character varying(21) NOT NULL,
                "messageId" character varying(21),
                "userId" character varying(21) NOT NULL,
                "fileId" character varying(21) NOT NULL,
                "name" character varying NOT NULL,
                "size" integer NOT NULL,
                "text" text NOT NULL,
                CONSTRAINT "pk_vb_chat_file" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_chat_file_conversation_id" FOREIGN KEY ("conversationId") REFERENCES "vb_chat_conversation"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_vb_chat_file_message_id" FOREIGN KEY ("messageId") REFERENCES "vb_chat_message"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE INDEX "idx_vb_chat_file_conversation_id" ON "vb_chat_file" ("conversationId")')
        await queryRunner.query('CREATE INDEX "idx_vb_chat_file_message_id" ON "vb_chat_file" ("messageId")')
        await queryRunner.query(`
            CREATE TABLE "vb_chat_rating" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "messageId" character varying(21) NOT NULL,
                "userId" character varying(21) NOT NULL,
                "rating" character varying NOT NULL,
                "reason" character varying,
                CONSTRAINT "pk_vb_chat_rating" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_chat_rating_message_id" FOREIGN KEY ("messageId") REFERENCES "vb_chat_message"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_vb_chat_rating_user_id" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_chat_rating_message_id_user_id" ON "vb_chat_rating" ("messageId", "userId")')
        await queryRunner.query('CREATE INDEX "idx_vb_chat_rating_user_id" ON "vb_chat_rating" ("userId")')
        await queryRunner.query(COPY_OLD_CHATS_SQL)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP TABLE "vb_chat_rating"')
        await queryRunner.query('DROP TABLE "vb_chat_file"')
        await queryRunner.query('DROP TABLE "vb_chat_member"')
        await queryRunner.query('DROP TABLE "vb_chat_message"')
    }
}

const COPY_OLD_CHATS_SQL = `
    INSERT INTO "vb_chat_message" ("id", "created", "updated", "conversationId", "userId", "role", "text", "toolCalls", "approvals", "sources", "foundNothing", "via")
    SELECT
        substr(md5("old"."id" || '-' || "old"."place"), 1, 21),
        "old"."at",
        "old"."at",
        "old"."id",
        "old"."userId",
        "old"."message"->>'role',
        coalesce("old"."message"->>'text', ''),
        coalesce("old"."message"->'toolCalls', '[]'::jsonb),
        coalesce("old"."message"->'approvals', '[]'::jsonb),
        coalesce("old"."message"->'sources', '[]'::jsonb),
        coalesce(("old"."message"->>'foundNothing')::boolean, false),
        coalesce("old"."message"->>'via', 'app')
    FROM (
        SELECT "chat"."id", "chat"."userId", "item"."message", "item"."place",
            CASE WHEN "item"."message"->>'created' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' THEN ("item"."message"->>'created')::timestamptz ELSE "chat"."created" END AS "at"
        FROM "vb_chat_conversation" "chat"
        CROSS JOIN LATERAL jsonb_array_elements("chat"."messages") WITH ORDINALITY AS "item"("message", "place")
    ) "old"
    ORDER BY "old"."id", "old"."place"
`
