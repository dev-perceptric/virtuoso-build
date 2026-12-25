import { randomUUID } from 'node:crypto'
import { apId, isNil } from '@activepieces/core-utils'
import { signupNames } from '../src/app/authentication/lib/signup-names'

async function plan({ query }: { query: QueryFn }): Promise<MovePlan> {
    const operator = await findOperator({ query })
    if (isNil(operator)) {
        return { operatorPlatformId: null, moves: [], skipped: [] }
    }
    const people = await query({ sql: MEMBERS_SQL, params: [operator] })
    const privateApps = (await query({ sql: 'SELECT DISTINCT "name" FROM "piece_metadata" WHERE "platformId" = $1', params: [operator] })).map((row) => text(row.name))
    const entries: PlanEntry[] = []
    for (const person of people) {
        entries.push(await planPerson({ query, person, operator, privateApps }))
    }
    return {
        operatorPlatformId: operator,
        moves: entries.flatMap((entry) => (entry.type === 'move' ? [entry.move] : [])),
        skipped: entries.flatMap((entry) => (entry.type === 'skip' ? [entry.skip] : [])),
    }
}

async function movePerson({ query, move, operatorPlatformId }: MovePersonParams): Promise<{ platformId: string } | null> {
    const locked = await query({ sql: 'SELECT "id" FROM "user" WHERE "id" = $1 AND "platformId" = $2 FOR UPDATE', params: [move.userId, operatorPlatformId] })
    if (locked.length === 0) {
        return null
    }
    const platformId = apId()
    await query({ sql: CREATE_COMPANY_SQL, params: [platformId, move.userId, move.companyName, operatorPlatformId] })
    await query({ sql: 'UPDATE "user" SET "platformId" = $1, "platformRole" = \'ADMIN\', "updated" = now() WHERE "id" = $2', params: [platformId, move.userId] })
    await query({ sql: 'UPDATE "project" SET "platformId" = $1, "poolId" = NULL, "pieceSetId" = NULL, "workerGroupId" = NULL WHERE "id" = ANY($2)', params: [platformId, move.projectIds] })
    await query({ sql: 'UPDATE "app_connection" SET "platformId" = $1 WHERE "platformId" = $2 AND "projectIds" && $3::varchar[]', params: [platformId, operatorPlatformId, move.projectIds] })
    for (const table of TABLES_WITH_PROJECT) {
        await query({ sql: `UPDATE "${table}" SET "platformId" = $1 WHERE "platformId" = $2 AND "projectId" = ANY($3)`, params: [platformId, operatorPlatformId, move.projectIds] })
    }
    for (const table of TABLES_WITH_PERSON) {
        await query({ sql: `UPDATE "${table}" SET "platformId" = $1 WHERE "platformId" = $2 AND "projectId" IS NULL AND "userId" = $3`, params: [platformId, operatorPlatformId, move.userId] })
    }
    await query({ sql: 'UPDATE "user_identity" SET "tokenVersion" = $1, "lastLoggedInPlatformId" = $2 WHERE "id" = $3', params: [randomUUID(), platformId, move.identityId] })
    return { platformId }
}

async function findOperator({ query }: { query: QueryFn }): Promise<string | null> {
    const rows = await query({ sql: 'SELECT "id" FROM "platform" ORDER BY "created" ASC LIMIT 1', params: [] })
    return rows.length === 0 ? null : text(rows[0].id)
}

async function planPerson({ query, person, operator, privateApps }: PlanPersonParams): Promise<PlanEntry> {
    const userId = text(person.userId)
    const email = text(person.email)
    const projects = await query({ sql: 'SELECT "id", "externalId" FROM "project" WHERE "ownerId" = $1 AND "platformId" = $2', params: [userId, operator] })
    const projectIds = projects.map((project) => text(project.id))
    const reason = await skipReason({ query, person, projects, projectIds, userId, operator, privateApps })
    if (!isNil(reason)) {
        return { type: 'skip', skip: { userId, email, reason } }
    }
    const [counts] = await query({ sql: COUNTS_SQL, params: [projectIds] })
    return {
        type: 'move',
        move: {
            userId,
            identityId: text(person.identityId),
            email,
            companyName: signupNames.platformNameFromSignup({ firstName: text(person.firstName), email }),
            projectIds,
            flows: Number(counts.flows),
            connections: Number(counts.connections),
            aiCallsOnOperatorKey: Number(counts.aiCalls),
        },
    }
}

async function skipReason({ query, person, projects, projectIds, userId, operator, privateApps }: SkipReasonParams): Promise<SkipReason | null> {
    if (text(person.status) !== 'ACTIVE') {
        return SkipReason.INACTIVE
    }
    if (!isNil(person.externalId) || projects.some((project) => !isNil(project.externalId))) {
        return SkipReason.MANAGED_ELSEWHERE
    }
    if (projectIds.length === 0) {
        return SkipReason.NO_PROJECT
    }
    const checks: { reason: SkipReason, sql: string, params: unknown[] }[] = [
        { reason: SkipReason.OWNS_A_COMPANY, sql: 'SELECT 1 FROM "platform" p JOIN "user" u ON u."id" = p."ownerId" WHERE u."identityId" = $1', params: [person.identityId] },
        { reason: SkipReason.SHARES_A_PROJECT, sql: 'SELECT 1 FROM "project_member" WHERE ("userId" = $1 AND NOT "projectId" = ANY($2)) OR ("projectId" = ANY($2) AND "userId" <> $1)', params: [userId, projectIds] },
        { reason: SkipReason.SHARES_A_CONNECTION, sql: 'SELECT 1 FROM "app_connection" WHERE "platformId" = $1 AND "projectIds" && $2::varchar[] AND NOT "projectIds" <@ $2::varchar[]', params: [operator, projectIds] },
        { reason: SkipReason.USES_A_PRIVATE_APP, sql: 'SELECT 1 FROM "flow_version" v JOIN "flow" f ON f."id" = v."flowId" JOIN unnest($2::varchar[]) AS app(name) ON position(\'"\' || app.name || \'"\' in v."trigger"::text) > 0 WHERE f."projectId" = ANY($1)', params: [projectIds, privateApps] },
    ]
    for (const check of checks) {
        const found = await query({ sql: `${check.sql} LIMIT 1`, params: check.params })
        if (found.length > 0) {
            return check.reason
        }
    }
    return null
}

function text(value: unknown): string {
    return isNil(value) ? '' : String(value)
}

export enum SkipReason {
    INACTIVE = 'inactive',
    MANAGED_ELSEWHERE = 'account is managed by another system',
    NO_PROJECT = 'has no project',
    OWNS_A_COMPANY = 'already owns a company',
    SHARES_A_PROJECT = 'shares a project with someone',
    SHARES_A_CONNECTION = 'uses a connection shared with other projects',
    USES_A_PRIVATE_APP = 'uses a custom app that only the operator company has',
}

const TABLES_WITH_PROJECT = ['variable', 'file', 'event_destination', 'mcp_activity', 'mcp_server', 'mcp_oauth_token', 'mcp_oauth_authorization_code', 'ai_usage_daily', 'vb_ai_usage', 'vb_source', 'vb_notion_login', 'vb_library_login', 'vb_slack_workspace', 'vb_document', 'vb_piece', 'user_invitation', 'project_member']
const TABLES_WITH_PERSON = ['mcp_activity', 'mcp_oauth_token', 'mcp_oauth_authorization_code', 'ai_usage_daily']

const MEMBERS_SQL = `
    SELECT u."id" AS "userId", u."identityId", u."status", u."externalId", i."email", i."firstName"
    FROM "user" u
    JOIN "user_identity" i ON i."id" = u."identityId"
    WHERE u."platformId" = $1 AND u."platformRole" = 'MEMBER'
    ORDER BY u."created" ASC`

const COUNTS_SQL = `
    SELECT
        (SELECT count(*) FROM "flow" WHERE "projectId" = ANY($1)) AS "flows",
        (SELECT count(*) FROM "app_connection" WHERE "projectIds" && $1::varchar[]) AS "connections",
        (SELECT coalesce(sum("calls"), 0) FROM "ai_usage_daily" WHERE "projectId" = ANY($1)) AS "aiCalls"`

const CREATE_COMPANY_SQL = `
    INSERT INTO "platform" ("id", "ownerId", "name", "primaryColor", "logoIconUrl", "fullLogoUrl", "favIconUrl", "allowedAuthDomains", "enforceAllowedAuthDomains", "emailAuthEnabled", "federatedAuthProviders", "pinnedPieces")
    SELECT $1::varchar, $2::varchar, $3::varchar, "primaryColor", "logoIconUrl", "fullLogoUrl", "favIconUrl", '{}', false, true, '{"saml": null}'::jsonb, '{}'
    FROM "platform" WHERE "id" = $4`

export const vbUserMove = { plan, movePerson, TABLES_WITH_PROJECT }

export type QueryFn = (params: { sql: string, params: unknown[] }) => Promise<Record<string, unknown>[]>

export type Move = {
    userId: string
    identityId: string
    email: string
    companyName: string
    projectIds: string[]
    flows: number
    connections: number
    aiCallsOnOperatorKey: number
}

export type MovePlan = {
    operatorPlatformId: string | null
    moves: Move[]
    skipped: Skip[]
}

type Skip = {
    userId: string
    email: string
    reason: SkipReason
}

type PlanEntry = { type: 'move', move: Move } | { type: 'skip', skip: Skip }

type MovePersonParams = {
    query: QueryFn
    move: Move
    operatorPlatformId: string
}

type PlanPersonParams = {
    query: QueryFn
    person: Record<string, unknown>
    operator: string
    privateApps: string[]
}

type SkipReasonParams = PlanPersonParams & {
    projects: Record<string, unknown>[]
    projectIds: string[]
    userId: string
}
