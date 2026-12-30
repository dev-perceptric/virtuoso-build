import { QueryRunner } from 'typeorm'
import { Migration } from '../../../migration'

export class VbChatCards1900000000012 implements Migration {
    name = 'VbChatCards1900000000012'
    breaking = false

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE "vb_chat_message" ADD "cards" jsonb NOT NULL DEFAULT \'[]\'')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE "vb_chat_message" DROP COLUMN "cards"')
    }
}
