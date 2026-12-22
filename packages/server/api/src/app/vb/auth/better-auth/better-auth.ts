import { apId, assertNotNullOrUndefined, isNil } from '@activepieces/core-utils'
import { cryptoUtils } from '@activepieces/server-utils'
import { OtpType, UserIdentity, UserIdentityProvider } from '@activepieces/shared'
import { betterAuth } from 'better-auth'
import { APIError } from 'better-auth/api'
import { twoFactor } from 'better-auth/plugins'
import { FastifyBaseLogger } from 'fastify'
import { nanoid } from 'nanoid'
import { passwordHasher } from '../../../authentication/lib/password-hasher'
import { signupNames } from '../../../authentication/lib/signup-names'
import { userIdentityRepository } from '../../../authentication/user-identity/user-identity-service'
import { repoFactory } from '../../../core/db/repo-factory'
import { databaseConnection } from '../../../database/database-connection'
import { encryptUtils } from '../../../helper/encryption'
import { system } from '../../../helper/system/system'
import { AppSystemProp } from '../../../helper/system/system-props'
import { emailService } from '../../ce/email'
import { companyInvitations } from '../../companies/company-invitations'
import { betterAuthSecret } from './better-auth-secret'
import { VbAuthAccountEntity } from './better-auth.entity'
import { typeormDialect } from './typeorm-dialect'

const accountRepo = repoFactory(VbAuthAccountEntity)

const BASE_PATH = '/api/v1/vb/auth'
const CLIENT_IP_HEADER = 'x-vb-client-ip'
const PASSWORD_PROVIDER = 'credential'
const SESSION_SECONDS = 7 * 24 * 60 * 60
const RESET_LINK_SECONDS = 10 * 60
const NO_PROVIDER_TOKENS = { accessToken: null, refreshToken: null, idToken: null }
const MIN_PASSWORD_LENGTH = 8
const MAX_PASSWORD_LENGTH = 64

let instance: Promise<BetterAuthServer> | null = null

export const betterAuthServer = {
    BASE_PATH,
    CLIENT_IP_HEADER,
    isEnabled(): boolean {
        return system.getBoolean(AppSystemProp.VB_BETTER_AUTH) === true
    },
    isGoogleConfigured(): boolean {
        return betterAuthServer.isEnabled() && !isNil(googleCredentials())
    },
    origin: frontendOrigin,
    async isGoogleConnected({ identityId }: { identityId: string }): Promise<boolean> {
        return accountRepo().existsBy({ userId: identityId, providerId: 'google' })
    },
    async get(): Promise<BetterAuthServer> {
        instance ??= createServer()
        return instance
    },
    async copyPasswordToBetterAuth(identity: Pick<UserIdentity, 'id' | 'password'>): Promise<void> {
        await accountRepo().upsert({
            id: apId(),
            userId: identity.id,
            accountId: identity.id,
            providerId: PASSWORD_PROVIDER,
            password: identity.password,
        }, ['providerId', 'accountId'])
    },
}

function frontendOrigin(): string {
    return new URL(system.getOrThrow(AppSystemProp.FRONTEND_URL)).origin
}

async function createServer(): Promise<BetterAuthServer> {
    const encryptionKey = await encryptUtils.getEncryptionKey()
    assertNotNullOrUndefined(encryptionKey, 'encryptionKey')
    return buildServer({ secret: betterAuthSecret.derive(encryptionKey), log: system.globalLogger() })
}

function buildServer({ secret, log }: { secret: string, log: FastifyBaseLogger }): BetterAuthServer {
    const google = googleCredentials()
    return betterAuth({
        appName: 'VirtuosoBuild',
        baseURL: frontendOrigin(),
        basePath: BASE_PATH,
        trustedOrigins: [frontendOrigin()],
        secret,
        telemetry: { enabled: false },
        rateLimit: { enabled: false },
        logger: { level: 'warn', log: (level, message) => log[level]({ name: 'betterAuth' }, message) },
        database: { dialect: typeormDialect(databaseConnection()), type: 'postgres' },
        advanced: {
            database: { generateId: () => apId() },
            disableOriginCheck: false,
            disableCSRFCheck: false,
            ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
        },
        onAPIError: { errorURL: `${frontendOrigin()}/sign-in` },
        user: {
            modelName: 'user_identity',
            fields: { name: 'firstName', emailVerified: 'verified', image: 'imageUrl', createdAt: 'created', updatedAt: 'updated' },
            additionalFields: {
                lastName: { type: 'string', required: false, input: false },
                provider: { type: 'string', required: false, input: false },
                password: { type: 'string', required: false, input: false, returned: false },
                tokenVersion: { type: 'string', required: false, input: false, returned: false },
                trackEvents: { type: 'boolean', required: false, input: false },
                newsLetter: { type: 'boolean', required: false, input: false },
            },
        },
        session: {
            modelName: 'vb_auth_session',
            expiresIn: SESSION_SECONDS,
            additionalFields: {
                tokenVersion: { type: 'string', required: false, input: false },
            },
        },
        account: {
            modelName: 'vb_auth_account',
            accountLinking: { enabled: true, disableImplicitLinking: true },
        },
        verification: { modelName: 'vb_auth_verification' },
        emailAndPassword: {
            enabled: true,
            disableSignUp: true,
            requireEmailVerification: true,
            minPasswordLength: MIN_PASSWORD_LENGTH,
            maxPasswordLength: MAX_PASSWORD_LENGTH,
            revokeSessionsOnPasswordReset: true,
            resetPasswordTokenExpiresIn: RESET_LINK_SECONDS,
            password: {
                hash: passwordHasher.hash,
                verify: ({ hash, password }) => passwordHasher.compare(password, hash),
            },
            sendResetPassword: async ({ user, token }) => {
                const userIdentity = await userIdentityRepository().findOneByOrFail({ id: user.id })
                await emailService(log).sendOtp({ platformId: null, userIdentity, otp: token, type: OtpType.PASSWORD_RESET })
            },
            onPasswordReset: async ({ user }) => copyPasswordFromBetterAuth({ identityId: user.id }),
        },
        ...(isNil(google) ? {} : { socialProviders: { google: { ...google, prompt: 'select_account' as const } } }),
        databaseHooks: {
            user: {
                create: {
                    before: async (user) => ({ data: await newGoogleIdentity({ email: user.email, fullName: user.name, emailVerified: user.emailVerified, log }) }),
                },
            },
            account: {
                create: { before: async () => ({ data: NO_PROVIDER_TOKENS }) },
                update: { before: async () => ({ data: NO_PROVIDER_TOKENS }) },
            },
            session: {
                create: {
                    before: async (session) => {
                        const identity = await userIdentityRepository().findOneByOrFail({ id: session.userId })
                        return { data: { tokenVersion: identity.tokenVersion } }
                    },
                },
            },
        },
        plugins: [
            twoFactor({ issuer: 'VirtuosoBuild', schema: { twoFactor: { modelName: 'vb_auth_two_factor' } } }),
        ],
    })
}

async function newGoogleIdentity({ email, fullName, emailVerified, log }: NewGoogleIdentityParams) {
    if (!emailVerified) {
        throw new APIError('FORBIDDEN', { message: 'Google has not verified this email', code: 'EMAIL_NOT_VERIFIED' })
    }
    if (!(await companyInvitations(log).isSignUpOpen({ email }))) {
        throw new APIError('FORBIDDEN', { message: 'Sign up is by invitation only', code: 'INVITATION_ONLY_SIGN_UP' })
    }
    const { firstName, lastName } = signupNames.splitFullName({ fullName, email })
    return {
        name: firstName,
        lastName,
        provider: UserIdentityProvider.GOOGLE,
        password: await passwordHasher.hash(await cryptoUtils.generateRandomPassword()),
        tokenVersion: nanoid(),
        trackEvents: false,
        newsLetter: false,
    }
}

async function copyPasswordFromBetterAuth({ identityId }: { identityId: string }): Promise<void> {
    const account = await accountRepo().findOneBy({ userId: identityId, providerId: PASSWORD_PROVIDER })
    if (isNil(account?.password)) {
        return
    }
    await userIdentityRepository().update(identityId, { password: account.password, provider: UserIdentityProvider.EMAIL, tokenVersion: nanoid() })
}

function googleCredentials(): { clientId: string, clientSecret: string } | null {
    const clientId = system.get(AppSystemProp.GOOGLE_CLIENT_ID)
    const clientSecret = system.get(AppSystemProp.GOOGLE_CLIENT_SECRET)
    return !clientId || !clientSecret ? null : { clientId, clientSecret }
}

export type BetterAuthServer = {
    handler: (request: Request) => Promise<Response>
    api: {
        getSession: (params: { headers: Headers }) => Promise<BetterAuthSession | null>
    }
}

type BetterAuthSession = {
    session: { tokenVersion?: string | null }
    user: { id: string }
}

type NewGoogleIdentityParams = {
    email: string
    fullName: string
    emailVerified: boolean
    log: FastifyBaseLogger
}
