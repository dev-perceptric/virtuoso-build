import { QueryRunner } from 'typeorm'
import { Migration } from '../../../migration'

export class VbAuth1900000000003 implements Migration {
    name = 'VbAuth1900000000003'
    breaking = false

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE "user_identity" ADD COLUMN "twoFactorEnabled" boolean DEFAULT false')
        await queryRunner.query(`
            CREATE TABLE "vb_auth_session" (
                "id" character varying(21) NOT NULL,
                "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "userId" character varying(21) NOT NULL,
                "token" character varying NOT NULL,
                "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL,
                "ipAddress" character varying,
                "userAgent" character varying,
                "tokenVersion" character varying,
                CONSTRAINT "pk_vb_auth_session" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_auth_session_user_id" FOREIGN KEY ("userId") REFERENCES "user_identity"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_auth_session_token" ON "vb_auth_session" ("token")')
        await queryRunner.query('CREATE INDEX "idx_vb_auth_session_user_id" ON "vb_auth_session" ("userId")')
        await queryRunner.query(`
            CREATE TABLE "vb_auth_account" (
                "id" character varying(21) NOT NULL,
                "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "userId" character varying(21) NOT NULL,
                "accountId" character varying NOT NULL,
                "providerId" character varying NOT NULL,
                "accessToken" character varying,
                "refreshToken" character varying,
                "idToken" character varying,
                "accessTokenExpiresAt" TIMESTAMP WITH TIME ZONE,
                "refreshTokenExpiresAt" TIMESTAMP WITH TIME ZONE,
                "scope" character varying,
                "password" character varying,
                CONSTRAINT "pk_vb_auth_account" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_auth_account_user_id" FOREIGN KEY ("userId") REFERENCES "user_identity"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_auth_account_provider_id_account_id" ON "vb_auth_account" ("providerId", "accountId")')
        await queryRunner.query('CREATE INDEX "idx_vb_auth_account_user_id" ON "vb_auth_account" ("userId")')
        await queryRunner.query(`
            CREATE TABLE "vb_auth_verification" (
                "id" character varying(21) NOT NULL,
                "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "identifier" character varying NOT NULL,
                "value" character varying NOT NULL,
                "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL,
                CONSTRAINT "pk_vb_auth_verification" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query('CREATE INDEX "idx_vb_auth_verification_identifier" ON "vb_auth_verification" ("identifier")')
        await queryRunner.query(`
            CREATE TABLE "vb_auth_two_factor" (
                "id" character varying(21) NOT NULL,
                "userId" character varying(21) NOT NULL,
                "secret" character varying NOT NULL,
                "backupCodes" character varying NOT NULL,
                "verified" boolean DEFAULT true,
                "failedVerificationCount" integer DEFAULT 0,
                "lockedUntil" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "pk_vb_auth_two_factor" PRIMARY KEY ("id"),
                CONSTRAINT "fk_vb_auth_two_factor_user_id" FOREIGN KEY ("userId") REFERENCES "user_identity"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_vb_auth_two_factor_user_id" ON "vb_auth_two_factor" ("userId")')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP TABLE "vb_auth_two_factor"')
        await queryRunner.query('DROP TABLE "vb_auth_verification"')
        await queryRunner.query('DROP TABLE "vb_auth_account"')
        await queryRunner.query('DROP TABLE "vb_auth_session"')
        await queryRunner.query('ALTER TABLE "user_identity" DROP COLUMN "twoFactorEnabled"')
    }
}
