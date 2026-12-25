import { QueryRunner } from 'typeorm'
import { Migration } from '../../../migration'

export class VbPaidPlans1900000000011 implements Migration {
    name = 'VbPaidPlans1900000000011'
    breaking = false

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "vb_billing_setup" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "provider" character varying NOT NULL,
                "accountId" character varying NOT NULL,
                "accountName" character varying NOT NULL,
                "isLive" boolean NOT NULL,
                "canCharge" boolean NOT NULL,
                "secrets" jsonb NOT NULL,
                "webhookId" character varying NOT NULL,
                "portalId" character varying,
                "lastEventAt" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "pk_vb_billing_setup" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_billing_setup_provider" ON "vb_billing_setup" ("provider")')
        await queryRunner.query(`
            CREATE TABLE "vb_plan" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "name" character varying NOT NULL,
                "about" character varying NOT NULL,
                "priceCents" integer NOT NULL,
                "people" integer,
                "aiUsd" double precision NOT NULL,
                "pages" integer,
                "isStart" boolean NOT NULL,
                "isOffered" boolean NOT NULL,
                "stripeProductId" character varying,
                "stripePriceId" character varying,
                CONSTRAINT "pk_vb_plan" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_plan_is_start" ON "vb_plan" ("isStart") WHERE "isStart"')
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_plan_stripe_product_id" ON "vb_plan" ("stripeProductId")')
        await queryRunner.query(`
            CREATE TABLE "vb_company_plan" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "source" character varying NOT NULL DEFAULT 'start',
                "planId" character varying(21),
                "customerId" character varying,
                "checkoutId" character varying,
                "subscriptionId" character varying,
                "subscriptionStatus" character varying,
                "priceCents" integer,
                "paidUntil" TIMESTAMP WITH TIME ZONE,
                "cancelAt" TIMESTAMP WITH TIME ZONE,
                "nextPlanId" character varying(21),
                "nextPlanAt" TIMESTAMP WITH TIME ZONE,
                "problem" character varying,
                "graceEndsAt" TIMESTAMP WITH TIME ZONE,
                "told" character varying,
                "checkedAt" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "pk_vb_company_plan" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_company_plan_platform_id" FOREIGN KEY ("platformId") REFERENCES "platform"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_vb_company_plan_plan_id" FOREIGN KEY ("planId") REFERENCES "vb_plan"("id") ON DELETE RESTRICT,
                CONSTRAINT "fk_vb_company_plan_next_plan_id" FOREIGN KEY ("nextPlanId") REFERENCES "vb_plan"("id") ON DELETE RESTRICT
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_company_plan_platform_id" ON "vb_company_plan" ("platformId")')
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_company_plan_customer_id" ON "vb_company_plan" ("customerId")')
        await queryRunner.query('CREATE INDEX "idx_vb_company_plan_plan_id" ON "vb_company_plan" ("planId")')
        await queryRunner.query('CREATE INDEX "idx_vb_company_plan_next_plan_id" ON "vb_company_plan" ("nextPlanId")')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP TABLE "vb_company_plan"')
        await queryRunner.query('DROP TABLE "vb_plan"')
        await queryRunner.query('DROP TABLE "vb_billing_setup"')
    }
}
