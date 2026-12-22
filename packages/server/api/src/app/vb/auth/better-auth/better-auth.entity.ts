import { UserIdentity } from '@activepieces/shared'
import { EntitySchema, EntitySchemaColumnOptions } from 'typeorm'
import { ApIdSchema } from '../../../database/database-common'

const requiredTime: EntitySchemaColumnOptions = { type: 'timestamp with time zone', nullable: false }
const optionalTime: EntitySchemaColumnOptions = { type: 'timestamp with time zone', nullable: true }
const optionalText: EntitySchemaColumnOptions = { type: String, nullable: true }
const requiredText: EntitySchemaColumnOptions = { type: String, nullable: false }

export const VbAuthSessionEntity = new EntitySchema<VbAuthSessionSchema>({
    name: 'vb_auth_session',
    columns: {
        id: { ...ApIdSchema, primary: true },
        createdAt: { ...requiredTime, default: () => 'now()' },
        updatedAt: { ...requiredTime, default: () => 'now()' },
        userId: { ...ApIdSchema, nullable: false },
        token: requiredText,
        expiresAt: requiredTime,
        ipAddress: optionalText,
        userAgent: optionalText,
        tokenVersion: optionalText,
    },
    indices: [
        { name: 'idx_vb_auth_session_token', columns: ['token'], unique: true },
        { name: 'idx_vb_auth_session_user_id', columns: ['userId'] },
    ],
    relations: {
        identity: identityRelation('fk_vb_auth_session_user_id'),
    },
})

export const VbAuthAccountEntity = new EntitySchema<VbAuthAccountSchema>({
    name: 'vb_auth_account',
    columns: {
        id: { ...ApIdSchema, primary: true },
        createdAt: { ...requiredTime, default: () => 'now()' },
        updatedAt: { ...requiredTime, default: () => 'now()' },
        userId: { ...ApIdSchema, nullable: false },
        accountId: requiredText,
        providerId: requiredText,
        accessToken: optionalText,
        refreshToken: optionalText,
        idToken: optionalText,
        accessTokenExpiresAt: optionalTime,
        refreshTokenExpiresAt: optionalTime,
        scope: optionalText,
        password: optionalText,
    },
    indices: [
        { name: 'idx_vb_auth_account_provider_id_account_id', columns: ['providerId', 'accountId'], unique: true },
        { name: 'idx_vb_auth_account_user_id', columns: ['userId'] },
    ],
    relations: {
        identity: identityRelation('fk_vb_auth_account_user_id'),
    },
})

export const VbAuthVerificationEntity = new EntitySchema<VbAuthVerificationSchema>({
    name: 'vb_auth_verification',
    columns: {
        id: { ...ApIdSchema, primary: true },
        createdAt: { ...requiredTime, default: () => 'now()' },
        updatedAt: { ...requiredTime, default: () => 'now()' },
        identifier: requiredText,
        value: requiredText,
        expiresAt: requiredTime,
    },
    indices: [
        { name: 'idx_vb_auth_verification_identifier', columns: ['identifier'] },
    ],
})

export const VbAuthTwoFactorEntity = new EntitySchema<VbAuthTwoFactorSchema>({
    name: 'vb_auth_two_factor',
    columns: {
        id: { ...ApIdSchema, primary: true },
        userId: { ...ApIdSchema, nullable: false },
        secret: requiredText,
        backupCodes: requiredText,
        verified: { type: Boolean, nullable: true, default: true },
        failedVerificationCount: { type: Number, nullable: true, default: 0 },
        lockedUntil: optionalTime,
    },
    indices: [
        { name: 'idx_vb_auth_two_factor_user_id', columns: ['userId'], unique: true },
    ],
    relations: {
        identity: identityRelation('fk_vb_auth_two_factor_user_id'),
    },
})

function identityRelation(foreignKeyConstraintName: string) {
    return {
        type: 'many-to-one' as const,
        target: 'user_identity',
        onDelete: 'CASCADE' as const,
        joinColumn: { name: 'userId', foreignKeyConstraintName },
    }
}

type WithIdentity = {
    id: string
    userId: string
    identity: UserIdentity
}

type VbAuthSessionSchema = WithIdentity & {
    createdAt: Date
    updatedAt: Date
    token: string
    expiresAt: Date
    ipAddress: string | null
    userAgent: string | null
    tokenVersion: string | null
}

type VbAuthAccountSchema = WithIdentity & {
    createdAt: Date
    updatedAt: Date
    accountId: string
    providerId: string
    accessToken: string | null
    refreshToken: string | null
    idToken: string | null
    accessTokenExpiresAt: Date | null
    refreshTokenExpiresAt: Date | null
    scope: string | null
    password: string | null
}

type VbAuthVerificationSchema = {
    id: string
    createdAt: Date
    updatedAt: Date
    identifier: string
    value: string
    expiresAt: Date
}

type VbAuthTwoFactorSchema = WithIdentity & {
    secret: string
    backupCodes: string
    verified: boolean | null
    failedVerificationCount: number | null
    lockedUntil: Date | null
}
