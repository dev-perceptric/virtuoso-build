import { isNil } from '@activepieces/core-utils'
import { CompiledQuery, DatabaseConnection, Dialect, Driver, PostgresAdapter, PostgresIntrospector, PostgresQueryCompiler, QueryResult } from 'kysely'
import { DataSource, QueryRunner } from 'typeorm'

export function typeormDialect(dataSource: DataSource): Dialect {
    return {
        createAdapter: () => new PostgresAdapter(),
        createDriver: () => new TypeormDriver(dataSource),
        createIntrospector: (db) => new PostgresIntrospector(db),
        createQueryCompiler: () => new PostgresQueryCompiler(),
    }
}

class TypeormDriver implements Driver {
    constructor(private readonly dataSource: DataSource) {}

    async init(): Promise<void> {
        return
    }

    async acquireConnection(): Promise<TypeormConnection> {
        return new TypeormConnection(this.dataSource.createQueryRunner())
    }

    async beginTransaction(connection: TypeormConnection): Promise<void> {
        await connection.runner.startTransaction()
    }

    async commitTransaction(connection: TypeormConnection): Promise<void> {
        await connection.runner.commitTransaction()
    }

    async rollbackTransaction(connection: TypeormConnection): Promise<void> {
        await connection.runner.rollbackTransaction()
    }

    async releaseConnection(connection: TypeormConnection): Promise<void> {
        await connection.runner.release()
    }

    async destroy(): Promise<void> {
        return
    }
}

class TypeormConnection implements DatabaseConnection {
    constructor(readonly runner: QueryRunner) {}

    async executeQuery<R>({ sql, parameters }: CompiledQuery): Promise<QueryResult<R>> {
        const result = await this.runner.query(sql, [...parameters], true)
        return {
            rows: result.records,
            ...(isNil(result.affected) ? {} : { numAffectedRows: BigInt(result.affected) }),
        }
    }

    // eslint-disable-next-line require-yield
    async *streamQuery<R>(): AsyncIterableIterator<QueryResult<R>> {
        throw new Error('Streaming is not supported')
    }
}
