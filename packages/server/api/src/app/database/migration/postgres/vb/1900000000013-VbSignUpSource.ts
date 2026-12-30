import { QueryRunner } from 'typeorm'
import { Migration } from '../../../migration'

export class VbSignUpSource1900000000013 implements Migration {
    name = 'VbSignUpSource1900000000013'
    breaking = false

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "vb_sign_up_source" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "userId" character varying(21) NOT NULL,
                "source" character varying NOT NULL,
                "page" character varying,
                CONSTRAINT "pk_vb_sign_up_source" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_sign_up_source_user_id" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_sign_up_source_user_id" ON "vb_sign_up_source" ("userId")')
        await queryRunner.query('CREATE INDEX "idx_vb_sign_up_source_source_page" ON "vb_sign_up_source" ("source", "page")')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP TABLE "vb_sign_up_source"')
    }
}
