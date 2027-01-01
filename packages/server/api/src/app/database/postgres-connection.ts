import { TlsOptions } from 'node:tls'
import { isNil, spreadIfDefined } from '@activepieces/core-utils'
import 'pg'
import { DataSource } from 'typeorm'
import { system } from '../helper/system/system'
import { AppSystemProp } from '../helper/system/system-props'
import { BackgroundMigration } from './background-migration'
import { commonProperties } from './database-connection'
import { Migration } from './migration'
import { VbBaseline1900000000000 } from './migration/postgres/vb/1900000000000-VbBaseline'
import { VbAgents1900000000001 } from './migration/postgres/vb/1900000000001-VbAgents'
import { VbChat1900000000002 } from './migration/postgres/vb/1900000000002-VbChat'
import { VbAuth1900000000003 } from './migration/postgres/vb/1900000000003-VbAuth'
import { VbSafeActions1900000000004 } from './migration/postgres/vb/1900000000004-VbSafeActions'
import { VbAiLimits1900000000005 } from './migration/postgres/vb/1900000000005-VbAiLimits'
import { VbLibrary1900000000006 } from './migration/postgres/vb/1900000000006-VbLibrary'
import { VbNotion1900000000007 } from './migration/postgres/vb/1900000000007-VbNotion'
import { VbSlack1900000000008 } from './migration/postgres/vb/1900000000008-VbSlack'
import { VbSharedChats1900000000009 } from './migration/postgres/vb/1900000000009-VbSharedChats'
import { VbGithubAndConfluence1900000000010 } from './migration/postgres/vb/1900000000010-VbGithubAndConfluence'
import { VbPaidPlans1900000000011 } from './migration/postgres/vb/1900000000011-VbPaidPlans'
import { VbChatCards1900000000012 } from './migration/postgres/vb/1900000000012-VbChatCards'
import { VbSignUpSource1900000000013 } from './migration/postgres/vb/1900000000013-VbSignUpSource'
import { VbFreeTrial1900000000014 } from './migration/postgres/vb/1900000000014-VbFreeTrial'

const getSslConfig = (): boolean | TlsOptions => {
    const useSsl = system.get(AppSystemProp.POSTGRES_USE_SSL)
    if (useSsl === 'true') {
        return {
            ca: system.get(AppSystemProp.POSTGRES_SSL_CA)?.replace(/\\n/g, '\n'),
        }
    }
    return false
}

export const getBackgroundMigrations = (): (new () => BackgroundMigration)[] => {
    return []
}

export const getMigrations = (): (new () => Migration)[] => {
    return [
        VbBaseline1900000000000,
        VbAgents1900000000001,
        VbChat1900000000002,
        VbAuth1900000000003,
        VbSafeActions1900000000004,
        VbAiLimits1900000000005,
        VbLibrary1900000000006,
        VbNotion1900000000007,
        VbSlack1900000000008,
        VbSharedChats1900000000009,
        VbGithubAndConfluence1900000000010,
        VbPaidPlans1900000000011,
        VbChatCards1900000000012,
        VbSignUpSource1900000000013,
        VbFreeTrial1900000000014,
    ]
}


export const createPostgresDataSource = (): DataSource => {
    const migrationConfig: MigrationConfig = {
        migrationsRun: false,
        migrationsTransactionMode: 'each',
        migrations: getMigrations(),
        synchronize: false,
    }

    const url = system.get(AppSystemProp.POSTGRES_URL)

    if (!isNil(url)) {
        return new DataSource({
            type: 'postgres',
            url,
            ssl: getSslConfig(),
            ...spreadIfDefined('poolSize', system.getNumber(AppSystemProp.POSTGRES_POOL_SIZE)),
            ...migrationConfig,
            ...commonProperties,
        })
    }

    const database = system.getOrThrow(AppSystemProp.POSTGRES_DATABASE)
    const host = system.getOrThrow(AppSystemProp.POSTGRES_HOST)
    const password = system.getOrThrow(AppSystemProp.POSTGRES_PASSWORD)
    const serializedPort = system.getOrThrow(AppSystemProp.POSTGRES_PORT)
    const port = Number.parseInt(serializedPort, 10)
    const idleTimeoutMillis = system.getNumberOrThrow(AppSystemProp.POSTGRES_IDLE_TIMEOUT_MS)
    const username = system.getOrThrow(AppSystemProp.POSTGRES_USERNAME)

    return new DataSource({
        type: 'postgres',
        host,
        port,
        username,
        password,
        database,
        ssl: getSslConfig(),
        ...spreadIfDefined('poolSize', system.getNumber(AppSystemProp.POSTGRES_POOL_SIZE)),
        ...commonProperties,
        ...migrationConfig,
        extra: {
            idleTimeoutMillis,
        },
    })
}

export const createPostgresMigrationDataSource = (): DataSource | null => {
    const url = system.get(AppSystemProp.POSTGRES_MIGRATION_URL)
    if (isNil(url)) return null
    return new DataSource({
        type: 'postgres',
        url,
        ssl: getSslConfig(),
        poolSize: 2,
        migrationsRun: false,
        synchronize: false,
        ...commonProperties,
    })
}

type MigrationConfig = {
    migrationsRun?: boolean
    migrationsTransactionMode?: 'all' | 'none' | 'each'
    migrations?: (new () => Migration)[]
    synchronize: false
}
