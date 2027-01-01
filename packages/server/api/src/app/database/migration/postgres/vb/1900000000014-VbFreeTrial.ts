import { QueryRunner } from 'typeorm'
import { Migration } from '../../../migration'

export class VbFreeTrial1900000000014 implements Migration {
    name = 'VbFreeTrial1900000000014'
    breaking = false

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE "vb_plan" ADD "trialDays" integer')
        await queryRunner.query('ALTER TABLE "vb_company_plan" ADD "trialEndsAt" TIMESTAMP WITH TIME ZONE')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE "vb_company_plan" DROP COLUMN "trialEndsAt"')
        await queryRunner.query('ALTER TABLE "vb_plan" DROP COLUMN "trialDays"')
    }
}
