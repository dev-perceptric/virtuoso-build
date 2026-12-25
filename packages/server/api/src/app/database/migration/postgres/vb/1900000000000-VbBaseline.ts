import { QueryRunner } from 'typeorm'
import { Migration } from '../../../migration'

export class VbBaseline1900000000000 implements Migration {
    name = 'VbBaseline1900000000000'
    breaking = false

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_collation WHERE collname = \'en_natural\') THEN CREATE COLLATION en_natural (LOCALE = \'en-US-u-kn-true\', PROVIDER = \'icu\'); END IF; END $$')
        await queryRunner.query(BASELINE_SQL)
    }

    public async down(): Promise<void> {
        throw new Error('The VirtuosoBuild baseline cannot be rolled back')
    }
}

const BASELINE_SQL = `


CREATE TABLE ai_provider (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    config json NOT NULL,
    auth json NOT NULL,
    provider character varying NOT NULL,
    "platformId" character varying(21) NOT NULL,
    "displayName" character varying NOT NULL,
    "enabledForChat" boolean DEFAULT false NOT NULL,
    status character varying DEFAULT 'active'::character varying NOT NULL,
    "statusReason" character varying,
    "statusUpdated" timestamp with time zone,
    "statusVersion" integer DEFAULT 0 NOT NULL,
    "modelScope" character varying DEFAULT 'all'::character varying NOT NULL,
    "modelIds" character varying[] DEFAULT '{}'::character varying[] NOT NULL,
    "projectScope" character varying DEFAULT 'all'::character varying NOT NULL,
    "projectIds" character varying[] DEFAULT '{}'::character varying[] NOT NULL
);

CREATE TABLE ai_tool_config (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "platformId" character varying(21) NOT NULL,
    capability character varying NOT NULL,
    provider character varying NOT NULL,
    auth json NOT NULL,
    config json,
    enabled boolean DEFAULT false NOT NULL
);

CREATE TABLE ai_usage_5m (
    bucket timestamp with time zone NOT NULL,
    "seriesId" character varying(32) NOT NULL,
    "platformId" character varying(21) NOT NULL,
    "projectId" character varying(21),
    "flowId" character varying(21),
    "agentId" character varying(21),
    "userId" character varying(21),
    provider character varying NOT NULL,
    "providerConfigId" character varying(21),
    "modelId" character varying NOT NULL,
    origin character varying NOT NULL,
    environment character varying NOT NULL,
    calls integer DEFAULT 0 NOT NULL,
    "unpricedCalls" integer DEFAULT 0 NOT NULL,
    runs integer DEFAULT 0 NOT NULL,
    "inputTokens" bigint DEFAULT '0'::bigint NOT NULL,
    "outputTokens" bigint DEFAULT '0'::bigint NOT NULL,
    "cacheReadTokens" bigint DEFAULT '0'::bigint NOT NULL,
    "cacheWriteTokens" bigint DEFAULT '0'::bigint NOT NULL,
    "reasoningTokens" bigint DEFAULT '0'::bigint NOT NULL,
    "reportedCostUsd" double precision DEFAULT '0'::double precision NOT NULL,
    "estimatedCostUsd" double precision DEFAULT '0'::double precision NOT NULL,
    "spendUsd" double precision DEFAULT '0'::double precision NOT NULL,
    "managedCredits" double precision DEFAULT '0'::double precision NOT NULL
);

CREATE TABLE ai_usage_copy_cursor (
    "platformId" character varying(21) NOT NULL,
    "copiedUntil" timestamp with time zone NOT NULL,
    "startedAt" timestamp with time zone NOT NULL
);

CREATE TABLE ai_usage_daily (
    day date NOT NULL,
    "seriesId" character varying(32) NOT NULL,
    "platformId" character varying(21) NOT NULL,
    "projectId" character varying(21),
    "flowId" character varying(21),
    "agentId" character varying(21),
    "userId" character varying(21),
    provider character varying NOT NULL,
    "providerConfigId" character varying(21),
    "modelId" character varying NOT NULL,
    origin character varying NOT NULL,
    environment character varying NOT NULL,
    calls integer DEFAULT 0 NOT NULL,
    "unpricedCalls" integer DEFAULT 0 NOT NULL,
    runs integer DEFAULT 0 NOT NULL,
    "inputTokens" bigint DEFAULT '0'::bigint NOT NULL,
    "outputTokens" bigint DEFAULT '0'::bigint NOT NULL,
    "cacheReadTokens" bigint DEFAULT '0'::bigint NOT NULL,
    "cacheWriteTokens" bigint DEFAULT '0'::bigint NOT NULL,
    "reasoningTokens" bigint DEFAULT '0'::bigint NOT NULL,
    "reportedCostUsd" double precision DEFAULT '0'::double precision NOT NULL,
    "estimatedCostUsd" double precision DEFAULT '0'::double precision NOT NULL,
    "spendUsd" double precision DEFAULT '0'::double precision NOT NULL,
    "managedCredits" double precision DEFAULT '0'::double precision NOT NULL
);

CREATE TABLE ai_usage_run (
    "runId" character varying(21) NOT NULL,
    "seenAt" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE app_connection (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "displayName" character varying NOT NULL,
    "externalId" character varying NOT NULL,
    type character varying NOT NULL,
    status character varying DEFAULT 'ACTIVE'::character varying NOT NULL,
    "platformId" character varying NOT NULL,
    "pieceName" character varying NOT NULL,
    "ownerId" character varying,
    "projectIds" character varying[] NOT NULL,
    scope character varying NOT NULL,
    value jsonb NOT NULL,
    metadata jsonb,
    "pieceVersion" character varying NOT NULL,
    "preSelectForNewProjects" boolean DEFAULT false NOT NULL
);

CREATE TABLE app_event_routing (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "appName" character varying NOT NULL,
    "projectId" character varying(21) NOT NULL,
    "flowId" character varying(21) NOT NULL,
    "identifierValue" character varying NOT NULL,
    event character varying NOT NULL
);

CREATE TABLE cell (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "recordId" character varying(21) NOT NULL,
    "fieldId" character varying(21) NOT NULL,
    "projectId" character varying(21) NOT NULL,
    value character varying NOT NULL
);

CREATE TABLE event_destination (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "platformId" character varying(21) NOT NULL,
    "projectId" character varying(21),
    scope character varying NOT NULL,
    events character varying[] NOT NULL,
    url character varying NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    headers jsonb,
    format character varying DEFAULT 'RAW'::character varying NOT NULL
);

CREATE TABLE field (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    name character varying NOT NULL,
    type character varying NOT NULL,
    "tableId" character varying(21) NOT NULL,
    "projectId" character varying(21) NOT NULL,
    "externalId" character varying NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    data jsonb
);

CREATE TABLE file (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "projectId" character varying(21),
    "platformId" character varying(21),
    data bytea,
    location character varying NOT NULL,
    "fileName" character varying,
    size integer,
    metadata jsonb,
    "s3Key" character varying,
    type character varying DEFAULT 'UNKNOWN'::character varying NOT NULL,
    compression character varying DEFAULT 'NONE'::character varying NOT NULL
);

CREATE TABLE flag (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    value jsonb NOT NULL
);

CREATE TABLE flow (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "projectId" character varying(21) NOT NULL,
    "folderId" character varying(21),
    status character varying DEFAULT 'DISABLED'::character varying NOT NULL,
    "externalId" character varying NOT NULL,
    "publishedVersionId" character varying(21),
    metadata jsonb,
    "operationStatus" character varying DEFAULT 'NONE'::character varying NOT NULL,
    "timeSavedPerRun" integer,
    "ownerId" character varying,
    "templateId" character varying,
    "createdBy" jsonb,
    "workerGroupId" character varying
);

CREATE TABLE flow_run (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "projectId" character varying(21) NOT NULL,
    "flowId" character varying(21) NOT NULL,
    "flowVersionId" character varying(21) NOT NULL,
    environment character varying,
    "logsFileId" character varying(21),
    "parentRunId" character varying(21),
    "parentWaitpointId" character varying(21),
    "dispatchIndex" integer,
    "failParentOnFailure" boolean DEFAULT true NOT NULL,
    status character varying NOT NULL,
    tags character varying[],
    "startTime" timestamp with time zone,
    "triggeredBy" character varying,
    "finishTime" timestamp with time zone,
    timeline jsonb,
    "failedStep" jsonb,
    "archivedAt" character varying,
    "stepNameToTest" character varying,
    "stepsCount" integer DEFAULT 0 NOT NULL,
    "pauseMetadata" jsonb
);

CREATE TABLE flow_version (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "flowId" character varying(21) NOT NULL,
    "displayName" character varying NOT NULL,
    "schemaVersion" character varying,
    trigger jsonb,
    "connectionIds" character varying[] NOT NULL,
    "agentIds" character varying[] NOT NULL,
    "updatedBy" character varying,
    valid boolean NOT NULL,
    state character varying NOT NULL,
    "backupFiles" jsonb,
    notes jsonb NOT NULL
);

CREATE TABLE folder (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "displayName" character varying NOT NULL,
    "projectId" character varying(21) NOT NULL,
    "displayOrder" integer DEFAULT 0 NOT NULL,
    "externalId" character varying
);

CREATE TABLE knowledge_base_file (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "projectId" character varying(21) NOT NULL,
    "fileId" character varying(21) NOT NULL,
    "displayName" character varying NOT NULL
);

CREATE TABLE mcp_activity (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "platformId" character varying(21) NOT NULL,
    "projectId" character varying(21),
    "userId" character varying(21) NOT NULL,
    "clientKey" character varying(32),
    "toolName" character varying(128) NOT NULL,
    status character varying(32) NOT NULL,
    "pieceName" character varying(256),
    "actionName" character varying(256),
    "connectionExternalId" character varying(256),
    "errorMessage" character varying(2000),
    "durationMs" integer NOT NULL,
    "payloadFileId" character varying(21),
    "payloadTruncated" boolean DEFAULT false NOT NULL
);

CREATE TABLE mcp_oauth_authorization_code (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    code character varying(128) NOT NULL,
    "clientId" character varying(64) NOT NULL,
    "userId" character varying(21) NOT NULL,
    "projectId" character varying(21),
    "platformId" character varying(21) NOT NULL,
    "redirectUri" character varying(2048) NOT NULL,
    "codeChallenge" character varying(256) NOT NULL,
    "codeChallengeMethod" character varying(8) DEFAULT 'S256'::character varying NOT NULL,
    scopes character varying[],
    state character varying(2048),
    nonce character varying(512),
    "expiresAt" timestamp with time zone NOT NULL,
    used boolean DEFAULT false NOT NULL
);

CREATE TABLE mcp_oauth_client (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "clientId" character varying(64) NOT NULL,
    "clientSecret" character varying(128),
    "clientSecretExpiresAt" bigint DEFAULT '0'::bigint NOT NULL,
    "clientIdIssuedAt" bigint NOT NULL,
    "redirectUris" character varying[] NOT NULL,
    "clientName" character varying(255),
    "grantTypes" character varying[] NOT NULL,
    "tokenEndpointAuthMethod" character varying(64) DEFAULT 'none'::character varying NOT NULL
);

CREATE TABLE mcp_oauth_token (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "refreshToken" character varying(128) NOT NULL,
    "clientId" character varying(64) NOT NULL,
    "clientKey" character varying(32),
    "userId" character varying(21) NOT NULL,
    "projectId" character varying(21),
    "platformId" character varying(21) NOT NULL,
    scopes character varying[],
    "expiresAt" timestamp with time zone NOT NULL,
    revoked boolean DEFAULT false NOT NULL,
    "lastUsedAt" timestamp with time zone
);

CREATE TABLE mcp_server (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "platformId" character varying(21),
    "projectId" character varying(21),
    type character varying NOT NULL,
    token character varying NOT NULL,
    "disabledTools" jsonb
);

CREATE TABLE otp (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    type character varying NOT NULL,
    "identityId" character varying(21) NOT NULL,
    value character varying NOT NULL,
    state character varying NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    version integer DEFAULT 0 NOT NULL
);

CREATE TABLE piece_metadata (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    name character varying NOT NULL,
    authors character varying[] NOT NULL,
    "displayName" character varying NOT NULL,
    "logoUrl" character varying NOT NULL,
    "projectUsage" integer DEFAULT 0 NOT NULL,
    description character varying,
    "platformId" character varying,
    version character varying NOT NULL COLLATE en_natural,
    "minimumSupportedRelease" character varying NOT NULL COLLATE en_natural,
    "maximumSupportedRelease" character varying NOT NULL COLLATE en_natural,
    auth json,
    actions json NOT NULL,
    triggers json NOT NULL,
    "pieceType" character varying NOT NULL,
    categories character varying[],
    deprecated boolean,
    "packageType" character varying NOT NULL,
    "archiveId" character varying(21),
    i18n json
);

CREATE TABLE piece_translation (
    "pieceMetadataId" character varying(21) NOT NULL,
    locale character varying NOT NULL,
    translations jsonb NOT NULL
);

CREATE TABLE platform (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "ownerId" character varying(21) NOT NULL,
    name character varying NOT NULL,
    "primaryColor" character varying NOT NULL,
    "themeColors" jsonb,
    "logoIconUrl" character varying NOT NULL,
    "fullLogoUrl" character varying NOT NULL,
    "favIconUrl" character varying NOT NULL,
    "cloudAuthEnabled" boolean DEFAULT true NOT NULL,
    "googleAuthEnabled" boolean DEFAULT true NOT NULL,
    "allowedAuthDomains" character varying[] NOT NULL,
    "allowedEmbedOrigins" character varying[] DEFAULT '{}'::character varying[] NOT NULL,
    "ssoDomain" character varying,
    "ssoDomainVerification" jsonb,
    "enforceAllowedAuthDomains" boolean NOT NULL,
    "emailAuthEnabled" boolean NOT NULL,
    "autoCreatePersonalProjects" boolean DEFAULT true NOT NULL,
    "federatedAuthProviders" jsonb NOT NULL,
    "pinnedPieces" character varying[] NOT NULL,
    "pieceSelectorConfig" jsonb,
    "auditLogRetentionDays" integer
);

CREATE TABLE platform_analytics_report (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "platformId" character varying NOT NULL,
    outdated boolean NOT NULL,
    "cachedAt" timestamp without time zone NOT NULL,
    runs jsonb NOT NULL,
    flows jsonb NOT NULL,
    users jsonb NOT NULL
);

CREATE TABLE platform_configuration (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "platformId" character varying(21) NOT NULL,
    "isProductTelemetryEnabled" boolean DEFAULT true NOT NULL,
    "isInfraSetupTelemetryEnabled" boolean DEFAULT true NOT NULL,
    "maxBarrierSignals" integer DEFAULT 10000 NOT NULL,
    "aiSpecificModelsVisible" boolean DEFAULT true NOT NULL,
    "defaultChatModel" jsonb
);

CREATE TABLE platform_model_tier (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "platformId" character varying(21) NOT NULL,
    name character varying NOT NULL,
    emoji character varying NOT NULL,
    description character varying,
    "position" integer DEFAULT 0 NOT NULL,
    entries jsonb NOT NULL,
    "isDefault" boolean DEFAULT false NOT NULL,
    "isFast" boolean DEFAULT false NOT NULL,
    "thinkingBudget" integer,
    deleted timestamp with time zone,
    "replacedBy" character varying(21)
);

CREATE TABLE platform_plan (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "platformId" character varying(21) NOT NULL,
    plan character varying,
    "includedCredits" integer DEFAULT 0 NOT NULL,
    "tablesEnabled" boolean DEFAULT true NOT NULL,
    "eventStreamingEnabled" boolean DEFAULT false NOT NULL,
    "environmentsEnabled" boolean DEFAULT false NOT NULL,
    "analyticsEnabled" boolean DEFAULT true NOT NULL,
    "showPoweredBy" boolean DEFAULT false NOT NULL,
    "auditLogEnabled" boolean DEFAULT false NOT NULL,
    "embeddingEnabled" boolean DEFAULT false NOT NULL,
    "aiProvidersEnabled" boolean DEFAULT true NOT NULL,
    "chatEnabled" boolean DEFAULT false NOT NULL,
    "agentsEnabled" boolean DEFAULT false NOT NULL,
    "workerGroupsEnabled" boolean DEFAULT false NOT NULL,
    "managePiecesEnabled" boolean DEFAULT false NOT NULL,
    "customPiecesEnabled" boolean DEFAULT true NOT NULL,
    "manageTemplatesEnabled" boolean DEFAULT false NOT NULL,
    "customAppearanceEnabled" boolean DEFAULT false NOT NULL,
    "billedTeamProjectsLimit" integer,
    "usersLimit" integer,
    "scheduledUsersLimit" integer,
    "projectRolesEnabled" boolean DEFAULT false NOT NULL,
    "globalConnectionsEnabled" boolean DEFAULT false NOT NULL,
    "customRolesEnabled" boolean DEFAULT false NOT NULL,
    "apiKeysEnabled" boolean DEFAULT false NOT NULL,
    "ssoEnabled" boolean DEFAULT false NOT NULL,
    "secretManagersEnabled" boolean DEFAULT false NOT NULL,
    "scimEnabled" boolean DEFAULT false NOT NULL,
    "multipleEmailDomainsEnabled" boolean DEFAULT false NOT NULL,
    "licenseKey" character varying,
    "licenseExpiresAt" timestamp with time zone,
    "projectsLimit" integer,
    "activeFlowsLimit" integer,
    "dedicatedWorkers" jsonb,
    canary boolean DEFAULT false NOT NULL,
    "customDomainsEnabled" boolean DEFAULT false NOT NULL,
    "workerGroupId" character varying
);

CREATE TABLE project (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    deleted timestamp with time zone,
    "ownerId" character varying(21) NOT NULL,
    "displayName" character varying NOT NULL,
    type character varying NOT NULL,
    "platformId" character varying(21) NOT NULL,
    "externalId" character varying,
    "maxConcurrentJobs" integer,
    icon jsonb NOT NULL,
    "releasesEnabled" boolean DEFAULT false NOT NULL,
    "notifyFlowOwnerOnFailure" boolean DEFAULT false NOT NULL,
    metadata jsonb,
    "poolId" character varying(21),
    "pieceSetId" character varying(21),
    "workerGroupId" character varying,
    "executionDataRetentionDays" integer,
    sensitive boolean DEFAULT false NOT NULL,
    "isDefault" boolean DEFAULT false NOT NULL,
    CONSTRAINT chk_project_is_default_team CHECK ((((type)::text = 'TEAM'::text) OR ("isDefault" = false)))
);

CREATE TABLE project_member (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "platformId" character varying(21) NOT NULL,
    "userId" character varying(21) NOT NULL,
    "projectId" character varying(21) NOT NULL,
    "projectRoleId" character varying(21) NOT NULL
);

CREATE TABLE project_role (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    name character varying NOT NULL,
    permissions character varying[] NOT NULL,
    "platformId" character varying(21),
    type character varying NOT NULL
);

CREATE TABLE record (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "tableId" character varying(21) NOT NULL,
    "projectId" character varying(21) NOT NULL
);

CREATE TABLE "store-entry" (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    key character varying(128) NOT NULL,
    "projectId" character varying(21) NOT NULL,
    value jsonb
);

CREATE TABLE "table" (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    name character varying NOT NULL,
    "folderId" character varying(21),
    "externalId" character varying NOT NULL,
    trigger character varying,
    status character varying,
    "projectId" character varying(21) NOT NULL
);

CREATE TABLE table_webhook (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "projectId" character varying(21) NOT NULL,
    "tableId" character varying(21) NOT NULL,
    events character varying[] NOT NULL,
    "flowId" character varying(21) NOT NULL
);

CREATE TABLE template (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    name character varying NOT NULL,
    summary character varying NOT NULL,
    description character varying NOT NULL,
    type character varying NOT NULL,
    "platformId" character varying,
    status character varying NOT NULL,
    flows jsonb,
    tables jsonb,
    tags jsonb NOT NULL,
    "blogUrl" character varying,
    metadata jsonb,
    author character varying NOT NULL,
    categories character varying[] NOT NULL,
    pieces character varying[] NOT NULL
);

CREATE TABLE trigger_event (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "flowId" character varying(21) NOT NULL,
    "projectId" character varying(21) NOT NULL,
    "sourceName" character varying NOT NULL,
    "fileId" character varying NOT NULL
);

CREATE TABLE trigger_source (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    deleted timestamp with time zone,
    "flowId" character varying NOT NULL,
    "flowVersionId" character varying NOT NULL,
    "triggerName" character varying NOT NULL,
    "projectId" character varying NOT NULL,
    type character varying NOT NULL,
    schedule jsonb,
    "pieceName" character varying NOT NULL,
    "pieceVersion" character varying NOT NULL,
    simulate boolean NOT NULL
);

CREATE TABLE "user" (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    status character varying NOT NULL,
    "platformRole" character varying NOT NULL,
    "identityId" character varying NOT NULL,
    "externalId" character varying,
    "platformId" character varying,
    "lastActiveDate" timestamp with time zone
);

CREATE TABLE user_identity (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    email character varying NOT NULL,
    password character varying NOT NULL,
    "trackEvents" boolean,
    "newsLetter" boolean,
    verified boolean DEFAULT false NOT NULL,
    "firstName" character varying NOT NULL,
    "lastName" character varying NOT NULL,
    "tokenVersion" character varying,
    provider character varying NOT NULL,
    "imageUrl" character varying,
    "lastLoggedInPlatformId" character varying(21)
);

CREATE TABLE user_invitation (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "platformId" character varying NOT NULL,
    type character varying NOT NULL,
    "platformRole" character varying,
    email character varying NOT NULL,
    "projectId" character varying,
    status character varying NOT NULL,
    "projectRoleId" character varying
);

CREATE TABLE variable (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    name character varying NOT NULL,
    "projectId" character varying NOT NULL,
    "platformId" character varying NOT NULL,
    "ownerId" character varying,
    value jsonb NOT NULL,
    metadata jsonb
);

CREATE TABLE waitpoint (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "flowRunId" character varying(21) NOT NULL,
    "projectId" character varying(21) NOT NULL,
    type character varying NOT NULL,
    status character varying NOT NULL,
    "resumeDateTime" timestamp with time zone,
    "responseToSend" jsonb,
    "workerHandlerId" character varying,
    "httpRequestId" character varying,
    version character varying DEFAULT 'V0'::character varying NOT NULL,
    "stepName" character varying DEFAULT ''::character varying NOT NULL,
    "resumePayload" jsonb,
    sealed boolean DEFAULT false NOT NULL,
    policy jsonb,
    "deadLetteredAt" timestamp with time zone
);

CREATE TABLE waitpoint_signal (
    id character varying(21) NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    updated timestamp with time zone DEFAULT now() NOT NULL,
    "waitpointId" character varying(21) NOT NULL,
    "projectId" character varying(21) NOT NULL,
    status character varying NOT NULL,
    "refId" character varying,
    sequence integer,
    label character varying,
    result jsonb
);

ALTER TABLE ONLY ai_provider
    ADD CONSTRAINT "PK_1046c2cb42f99614e1c7873744b" PRIMARY KEY (id);

ALTER TABLE ONLY flag
    ADD CONSTRAINT "PK_17b74257294fdfd221178a132d4" PRIMARY KEY (id);

ALTER TABLE ONLY app_event_routing
    ADD CONSTRAINT "PK_2107df2b2faf9d50435f9d5acd7" PRIMARY KEY (id);

ALTER TABLE ONLY "table"
    ADD CONSTRAINT "PK_28914b55c485fc2d7a101b1b2a4" PRIMARY KEY (id);

ALTER TABLE ONLY flow_version
    ADD CONSTRAINT "PK_2f20a52dcddf98d3fafe621a9f5" PRIMARY KEY (id);

ALTER TABLE ONLY otp
    ADD CONSTRAINT "PK_32556d9d7b22031d7d0e1fd6723" PRIMARY KEY (id);

ALTER TABLE ONLY file
    ADD CONSTRAINT "PK_36b46d232307066b3a2c9ea3a1d" PRIMARY KEY (id);

ALTER TABLE ONLY field
    ADD CONSTRAINT "PK_39379bba786d7a75226b358f81e" PRIMARY KEY (id);

ALTER TABLE ONLY user_invitation
    ADD CONSTRAINT "PK_41026b90b70299ac5dc0183351a" PRIMARY KEY (id);

ALTER TABLE ONLY mcp_oauth_token
    ADD CONSTRAINT "PK_45168e6e2a99c74779e45fab66b" PRIMARY KEY (id);

ALTER TABLE ONLY waitpoint_signal
    ADD CONSTRAINT "PK_4941659f604c278614467f86bce" PRIMARY KEY (id);

ALTER TABLE ONLY project
    ADD CONSTRAINT "PK_4d68b1358bb5b766d3e78f32f57" PRIMARY KEY (id);

ALTER TABLE ONLY project_role
    ADD CONSTRAINT "PK_5974798305ac81d4a7d23ab1c6a" PRIMARY KEY (id);

ALTER TABLE ONLY record
    ADD CONSTRAINT "PK_5cb1f4d1aff275cf9001f4343b9" PRIMARY KEY (id);

ALTER TABLE ONLY folder
    ADD CONSTRAINT "PK_6278a41a706740c94c02e288df8" PRIMARY KEY (id);

ALTER TABLE ONLY project_member
    ADD CONSTRAINT "PK_64dba8e9dcf96ce383cfd19d6fb" PRIMARY KEY (id);

ALTER TABLE ONLY table_webhook
    ADD CONSTRAINT "PK_69093ef390cfa098e6404cc85a8" PRIMARY KEY (id);

ALTER TABLE ONLY flow
    ADD CONSTRAINT "PK_6c2ad4a3e86394cd9bb7a80a228" PRIMARY KEY (id);

ALTER TABLE ONLY cell
    ADD CONSTRAINT "PK_6f34717c251843e5ca32fc1b2b8" PRIMARY KEY (id);

ALTER TABLE ONLY mcp_oauth_client
    ADD CONSTRAINT "PK_779bfe67dd46793eaf526e1bc21" PRIMARY KEY (id);

ALTER TABLE ONLY trigger_event
    ADD CONSTRAINT "PK_79bbc8c2af95776e801c7eaab11" PRIMARY KEY (id);

ALTER TABLE ONLY flow_run
    ADD CONSTRAINT "PK_858b1dd0d1055c44261ae00d45b" PRIMARY KEY (id);

ALTER TABLE ONLY user_identity
    ADD CONSTRAINT "PK_87b5856b206b5b77e6e2fa29508" PRIMARY KEY (id);

ALTER TABLE ONLY platform_analytics_report
    ADD CONSTRAINT "PK_8b060dc8b2e5d9d91162ce2cc11" PRIMARY KEY (id);

ALTER TABLE ONLY mcp_server
    ADD CONSTRAINT "PK_940f98ed91dd060f63e6fc5634e" PRIMARY KEY (id);

ALTER TABLE ONLY app_connection
    ADD CONSTRAINT "PK_9efa2d6633ecc57cc5adeafa039" PRIMARY KEY (id);

ALTER TABLE ONLY trigger_source
    ADD CONSTRAINT "PK_aaccba5b6e8aa2f14f108504508" PRIMARY KEY (id);

ALTER TABLE ONLY "store-entry"
    ADD CONSTRAINT "PK_afb44ca7c0b4606b19deb1680d6" PRIMARY KEY (id);

ALTER TABLE ONLY knowledge_base_file
    ADD CONSTRAINT "PK_afc2936cc4a553a4d9f2c4411b6" PRIMARY KEY (id);

ALTER TABLE ONLY piece_metadata
    ADD CONSTRAINT "PK_b045821e9caf2be9aba520d96da" PRIMARY KEY (id);

ALTER TABLE ONLY mcp_oauth_authorization_code
    ADD CONSTRAINT "PK_bd8f45fa3a75c4fc0792eb0091a" PRIMARY KEY (id);

ALTER TABLE ONLY mcp_activity
    ADD CONSTRAINT "PK_c139b22da216abb1c0ba8aab92a" PRIMARY KEY (id);

ALTER TABLE ONLY ai_tool_config
    ADD CONSTRAINT "PK_c25f7b911a08ccd2f887d2bd07a" PRIMARY KEY (id);

ALTER TABLE ONLY platform
    ADD CONSTRAINT "PK_c33d6abeebd214bd2850bfd6b8e" PRIMARY KEY (id);

ALTER TABLE ONLY "user"
    ADD CONSTRAINT "PK_cace4a159ff9f2512dd42373760" PRIMARY KEY (id);

ALTER TABLE ONLY platform_plan
    ADD CONSTRAINT "PK_d08fdd63b2b6e31d68b0134977f" PRIMARY KEY (id);

ALTER TABLE ONLY event_destination
    ADD CONSTRAINT "PK_e0fe710f7b5b768b59270f7ac05" PRIMARY KEY (id);

ALTER TABLE ONLY platform_configuration
    ADD CONSTRAINT "PK_e811412e79488f8b98cf34efe2e" PRIMARY KEY (id);

ALTER TABLE ONLY waitpoint
    ADD CONSTRAINT "PK_f29902394112e903241ae633a13" PRIMARY KEY (id);

ALTER TABLE ONLY platform_model_tier
    ADD CONSTRAINT "PK_f4779279c1136f4aba559833fb9" PRIMARY KEY (id);

ALTER TABLE ONLY variable
    ADD CONSTRAINT "PK_f4e200785984484787e6b47e6fb" PRIMARY KEY (id);

ALTER TABLE ONLY template
    ADD CONSTRAINT "PK_fbae2ac36bd9b5e1e793b957b7f" PRIMARY KEY (id);

ALTER TABLE ONLY platform_plan
    ADD CONSTRAINT "REL_114ef1928c298672e9222766ea" UNIQUE ("platformId");

ALTER TABLE ONLY platform
    ADD CONSTRAINT "REL_94d6fd6494f0322c6f0e099141" UNIQUE ("ownerId");

ALTER TABLE ONLY piece_metadata
    ADD CONSTRAINT "REL_b43d7b070f0fc309932d4cf016" UNIQUE ("archiveId");

ALTER TABLE ONLY "store-entry"
    ADD CONSTRAINT "UQ_6f251cc141de0a8d84d7a4ac17d" UNIQUE ("projectId", key);

ALTER TABLE ONLY user_identity
    ADD CONSTRAINT "UQ_7ad44f9fcbfc95e0a8436bbb029" UNIQUE (email);

ALTER TABLE ONLY flow
    ADD CONSTRAINT "UQ_f6608fe13b916017a8202f993cb" UNIQUE ("publishedVersionId");

ALTER TABLE ONLY ai_usage_5m
    ADD CONSTRAINT pk_ai_usage_5m PRIMARY KEY (bucket, "seriesId");

ALTER TABLE ONLY ai_usage_copy_cursor
    ADD CONSTRAINT pk_ai_usage_copy_cursor PRIMARY KEY ("platformId");

ALTER TABLE ONLY ai_usage_daily
    ADD CONSTRAINT pk_ai_usage_daily PRIMARY KEY (day, "seriesId");

ALTER TABLE ONLY ai_usage_run
    ADD CONSTRAINT pk_ai_usage_run PRIMARY KEY ("runId");

ALTER TABLE ONLY piece_translation
    ADD CONSTRAINT pk_piece_translation PRIMARY KEY ("pieceMetadataId", locale);

CREATE UNIQUE INDEX idx_ai_provider_platform_id_managed ON ai_provider USING btree ("platformId") WHERE ((provider)::text = 'activepieces'::text);

CREATE INDEX idx_ai_provider_platform_id_provider ON ai_provider USING btree ("platformId", provider);

CREATE UNIQUE INDEX idx_ai_tool_config_platform_capability ON ai_tool_config USING btree ("platformId", capability);

CREATE INDEX idx_ai_usage_5m_platform_id_bucket ON ai_usage_5m USING btree ("platformId", bucket);

CREATE INDEX idx_ai_usage_daily_platform_id_day ON ai_usage_daily USING btree ("platformId", day);

CREATE INDEX idx_ai_usage_run_seen_at ON ai_usage_run USING btree ("seenAt");

CREATE INDEX idx_app_connection_owner_id ON app_connection USING btree ("ownerId");

CREATE INDEX idx_app_connection_platform_id_and_external_id ON app_connection USING btree ("platformId", "externalId");

CREATE INDEX "idx_app_event_appName_identifier_event" ON app_event_routing USING btree ("appName", "identifierValue", event);

CREATE UNIQUE INDEX "idx_app_event_flow_id_project_id_appName_identifier_value_event" ON app_event_routing USING btree ("appName", "projectId", "flowId", "identifierValue", event);

CREATE INDEX idx_app_event_routing_flow_id ON app_event_routing USING btree ("flowId");

CREATE INDEX idx_cell_field_id ON cell USING btree ("fieldId");

CREATE UNIQUE INDEX idx_cell_project_id_field_id_record_id_unique ON cell USING btree ("projectId", "fieldId", "recordId");

CREATE INDEX idx_cell_record_id ON cell USING btree ("recordId");

CREATE INDEX idx_event_destination_platform_scope ON event_destination USING btree ("platformId") WHERE ((scope)::text = 'PLATFORM'::text);

CREATE INDEX idx_event_destination_project_scope ON event_destination USING btree ("projectId") WHERE ((scope)::text = 'PROJECT'::text);

CREATE INDEX idx_field_project_id_table_id_name ON field USING btree ("projectId", "tableId", name);

CREATE INDEX idx_file_platform_id_null_project ON file USING btree ("platformId") WHERE ("projectId" IS NULL);

CREATE INDEX idx_file_project_id_type_created ON file USING btree ("projectId", type, created);

CREATE INDEX idx_file_type_created_desc ON file USING btree (type, created);

CREATE INDEX idx_flow_deleting_updated ON flow USING btree (updated) WHERE (("operationStatus")::text = 'DELETING'::text);

CREATE INDEX idx_flow_folder_id ON flow USING btree ("folderId");

CREATE INDEX idx_flow_owner_id ON flow USING btree ("ownerId");

CREATE INDEX idx_flow_project_id ON flow USING btree ("projectId");

CREATE UNIQUE INDEX idx_flow_project_id_external_id ON flow USING btree ("projectId", "externalId") WHERE (("operationStatus")::text <> 'DELETING'::text);

CREATE INDEX idx_flow_project_id_status ON flow USING btree ("projectId", status);

CREATE INDEX idx_flow_version_flow_id_created_desc ON flow_version USING btree ("flowId", created);

CREATE INDEX idx_flow_version_schema_version ON flow_version USING btree ("schemaVersion");

CREATE INDEX idx_flow_version_updated_by ON flow_version USING btree ("updatedBy");

CREATE INDEX idx_flow_worker_group ON flow USING btree ("workerGroupId");

CREATE UNIQUE INDEX idx_folder_project_id_display_name ON folder USING btree ("projectId", "displayName");

CREATE UNIQUE INDEX idx_folder_project_id_external_id ON folder USING btree ("projectId", "externalId") WHERE ("externalId" IS NOT NULL);

CREATE UNIQUE INDEX idx_kb_file_file_id ON knowledge_base_file USING btree ("fileId");

CREATE INDEX idx_kb_file_project_id ON knowledge_base_file USING btree ("projectId");

CREATE INDEX idx_mcp_activity_created_id ON mcp_activity USING btree (created, id);

CREATE INDEX idx_mcp_activity_payload_file_id ON mcp_activity USING btree ("payloadFileId");

CREATE INDEX idx_mcp_activity_platform_id_client_key_created_id ON mcp_activity USING btree ("platformId", "clientKey", created, id);

CREATE INDEX idx_mcp_activity_platform_id_created_id ON mcp_activity USING btree ("platformId", created, id);

CREATE INDEX idx_mcp_activity_platform_id_status_created_id ON mcp_activity USING btree ("platformId", status, created, id);

CREATE INDEX idx_mcp_activity_platform_id_user_id_created_id ON mcp_activity USING btree ("platformId", "userId", created, id);

CREATE INDEX idx_mcp_activity_project_id_created_id ON mcp_activity USING btree ("projectId", created, id);

CREATE UNIQUE INDEX idx_mcp_oauth_client_client_id ON mcp_oauth_client USING btree ("clientId");

CREATE UNIQUE INDEX idx_mcp_oauth_code ON mcp_oauth_authorization_code USING btree (code);

CREATE INDEX idx_mcp_oauth_token_platform_user_revoked_created ON mcp_oauth_token USING btree ("platformId", "userId", revoked, created);

CREATE UNIQUE INDEX idx_mcp_oauth_token_refresh ON mcp_oauth_token USING btree ("refreshToken");

CREATE UNIQUE INDEX idx_mcp_server_platform_id ON mcp_server USING btree ("platformId");

CREATE UNIQUE INDEX idx_mcp_server_token ON mcp_server USING btree (token);

CREATE UNIQUE INDEX idx_otp_identity_id_type ON otp USING btree ("identityId", type);

CREATE UNIQUE INDEX idx_piece_metadata_name_platform_id_version ON piece_metadata USING btree (name, version, "platformId");

CREATE INDEX idx_platform_analytics_report_platform_id ON platform_analytics_report USING btree ("platformId");

CREATE UNIQUE INDEX idx_platform_configuration_platform_id ON platform_configuration USING btree ("platformId");

CREATE UNIQUE INDEX idx_platform_model_tier_platform_default ON platform_model_tier USING btree ("platformId") WHERE (("isDefault" = true) AND (deleted IS NULL));

CREATE UNIQUE INDEX idx_platform_model_tier_platform_fast ON platform_model_tier USING btree ("platformId") WHERE (("isFast" = true) AND (deleted IS NULL));

CREATE INDEX idx_platform_model_tier_platform_id ON platform_model_tier USING btree ("platformId");

CREATE UNIQUE INDEX idx_platform_plan_platform_id ON platform_plan USING btree ("platformId");

CREATE UNIQUE INDEX idx_platform_sso_domain ON platform USING btree ("ssoDomain") WHERE ("ssoDomain" IS NOT NULL);

CREATE INDEX idx_project_execution_data_retention_days ON project USING btree ("executionDataRetentionDays") WHERE ("executionDataRetentionDays" IS NOT NULL);

CREATE UNIQUE INDEX idx_project_member_project_id_user_id ON project_member USING btree ("projectId", "userId");

CREATE INDEX idx_project_member_user_id ON project_member USING btree ("userId");

CREATE INDEX idx_project_owner_id ON project USING btree ("ownerId");

CREATE INDEX idx_project_piece_set_id ON project USING btree ("pieceSetId");

CREATE INDEX idx_project_platform_id ON project USING btree ("platformId");

CREATE UNIQUE INDEX idx_project_platform_id_external_id ON project USING btree ("platformId", "externalId") WHERE (deleted IS NULL);

CREATE INDEX idx_project_pool_id ON project USING btree ("poolId");

CREATE INDEX idx_project_role_platform_id ON project_role USING btree ("platformId");

CREATE INDEX idx_project_worker_group ON project USING btree ("workerGroupId");

CREATE INDEX idx_record_project_id_table_id ON record USING btree ("projectId", "tableId");

CREATE INDEX idx_record_table_id_project_id_record_id ON record USING btree ("tableId", "projectId", id);

CREATE INDEX idx_run_flow_id ON flow_run USING btree ("flowId");

CREATE INDEX idx_run_flow_version_id ON flow_run USING btree ("flowVersionId");

CREATE INDEX idx_run_logs_file_id ON flow_run USING btree ("logsFileId");

CREATE INDEX idx_run_parent_run_id ON flow_run USING btree ("parentRunId");

CREATE INDEX idx_run_parent_waitpoint_id ON flow_run USING btree ("parentWaitpointId", "projectId", "dispatchIndex", status) WHERE ("parentWaitpointId" IS NOT NULL);

CREATE INDEX idx_run_project_env_created_archived_status_parent_waitpoint ON flow_run USING btree ("projectId", environment, created, "archivedAt", status) WHERE ("parentWaitpointId" IS NULL);

CREATE INDEX idx_run_project_env_flow_created_archived_parent_waitpoint ON flow_run USING btree ("projectId", environment, "flowId", created, "archivedAt") WHERE ("parentWaitpointId" IS NULL);

CREATE INDEX idx_run_project_env_flow_status_created_parent_waitpoint ON flow_run USING btree ("projectId", environment, "flowId", status, created, "archivedAt") WHERE ("parentWaitpointId" IS NULL);

CREATE INDEX idx_run_project_env_status_created_archived_parent_waitpoint ON flow_run USING btree ("projectId", environment, status, created, "archivedAt", "parentWaitpointId");

CREATE INDEX idx_run_project_id_environment_created_status_archived_at ON flow_run USING btree ("projectId", environment, created, "archivedAt", status);

CREATE INDEX idx_run_project_id_environment_flow_id_created_archived_at ON flow_run USING btree ("projectId", environment, "flowId", created, "archivedAt");

CREATE INDEX idx_run_project_id_environment_flow_id_status_created_archived_ ON flow_run USING btree ("projectId", environment, "flowId", status, created, "archivedAt");

CREATE INDEX idx_run_project_id_environment_status_created_archived_at ON flow_run USING btree ("projectId", environment, status, created, "archivedAt");

CREATE INDEX idx_run_triggered_by ON flow_run USING btree ("triggeredBy");

CREATE INDEX idx_table_folder_id ON "table" USING btree ("folderId");

CREATE INDEX idx_table_project_id_name ON "table" USING btree ("projectId", name);

CREATE INDEX idx_table_webhook_flow_id ON table_webhook USING btree ("flowId");

CREATE INDEX idx_template_categories ON template USING btree (categories);

CREATE INDEX idx_template_pieces ON template USING btree (pieces);

CREATE INDEX idx_template_platform_id ON template USING btree ("platformId");

CREATE UNIQUE INDEX idx_trigger_event_file_id ON trigger_event USING btree ("fileId");

CREATE INDEX idx_trigger_event_flow_id ON trigger_event USING btree ("flowId");

CREATE INDEX idx_trigger_event_project_id_flow_id ON trigger_event USING btree ("projectId", "flowId");

CREATE INDEX idx_trigger_flow_id ON trigger_source USING btree ("flowId");

CREATE UNIQUE INDEX idx_trigger_flow_id_simulate ON trigger_source USING btree ("flowId", simulate) WHERE (deleted IS NULL);

CREATE INDEX idx_trigger_flow_version_id ON trigger_source USING btree ("flowVersionId") WHERE (deleted IS NULL);

CREATE INDEX idx_trigger_project_id ON trigger_source USING btree ("projectId");

CREATE UNIQUE INDEX idx_trigger_project_id_flow_id_simulate ON trigger_source USING btree ("projectId", "flowId", simulate) WHERE (deleted IS NULL);

CREATE UNIQUE INDEX idx_user_identity_email ON user_identity USING btree (email);

CREATE INDEX idx_user_identity_id ON "user" USING btree ("identityId");

CREATE UNIQUE INDEX idx_user_invitation_email_platform_project ON user_invitation USING btree (email, "platformId", "projectId");

CREATE UNIQUE INDEX idx_user_platform_id_email ON "user" USING btree ("platformId", "identityId");

CREATE UNIQUE INDEX idx_user_platform_id_external_id ON "user" USING btree ("platformId", "externalId");

CREATE INDEX idx_variable_owner_id ON variable USING btree ("ownerId");

CREATE UNIQUE INDEX idx_variable_project_id_and_name ON variable USING btree ("projectId", name);

CREATE INDEX idx_waitpoint_flow_run_id_status_created ON waitpoint USING btree ("flowRunId", status, created);

CREATE UNIQUE INDEX idx_waitpoint_flow_run_id_step_name ON waitpoint USING btree ("flowRunId", "stepName");

CREATE INDEX idx_waitpoint_live_deadline ON waitpoint USING btree ("resumeDateTime", id) WHERE (((status)::text = 'PENDING'::text) AND ("resumeDateTime" IS NOT NULL) AND ("deadLetteredAt" IS NULL));

CREATE INDEX idx_waitpoint_project_id ON waitpoint USING btree ("projectId");

CREATE INDEX idx_waitpoint_signal_ref_id ON waitpoint_signal USING btree ("refId", "projectId") WHERE ("refId" IS NOT NULL);

CREATE INDEX idx_waitpoint_signal_waitpoint_id_project_id_sequence ON waitpoint_signal USING btree ("waitpointId", "projectId", sequence, created);

CREATE INDEX idx_waitpoint_signal_waitpoint_id_project_id_status ON waitpoint_signal USING btree ("waitpointId", "projectId", status);

CREATE UNIQUE INDEX idx_waitpoint_signal_waitpoint_id_sequence ON waitpoint_signal USING btree ("waitpointId", sequence) WHERE (sequence IS NOT NULL);

CREATE INDEX idx_waitpoint_undelivered_barrier ON waitpoint USING btree (updated, id) WHERE (((type)::text = 'BARRIER'::text) AND ((status)::text = 'COMPLETED'::text));

CREATE UNIQUE INDEX mcp_server_project_id ON mcp_server USING btree ("projectId");

ALTER TABLE ONLY trigger_source
    ADD CONSTRAINT "FK_3d3024c914f2fbf4f9e25029816" FOREIGN KEY ("flowId") REFERENCES flow(id) ON DELETE CASCADE;

ALTER TABLE ONLY trigger_source
    ADD CONSTRAINT "FK_5f28d74a4fdaf3fc91e6a0e7450" FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE CASCADE;

ALTER TABLE ONLY mcp_server
    ADD CONSTRAINT "FK_dd85c7c51f3c8137aecb1cafd34" FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE CASCADE;

ALTER TABLE ONLY "user"
    ADD CONSTRAINT "FK_dea97e26c765a4cdb575957a146" FOREIGN KEY ("identityId") REFERENCES user_identity(id);

ALTER TABLE ONLY ai_provider
    ADD CONSTRAINT fk_ai_provider_platform_id FOREIGN KEY ("platformId") REFERENCES platform(id) ON DELETE CASCADE;

ALTER TABLE ONLY ai_tool_config
    ADD CONSTRAINT fk_ai_tool_config_platform_id FOREIGN KEY ("platformId") REFERENCES platform(id) ON DELETE CASCADE;

ALTER TABLE ONLY ai_usage_copy_cursor
    ADD CONSTRAINT fk_ai_usage_copy_cursor_platform_id FOREIGN KEY ("platformId") REFERENCES platform(id) ON DELETE CASCADE;

ALTER TABLE ONLY ai_usage_daily
    ADD CONSTRAINT fk_ai_usage_daily_platform_id FOREIGN KEY ("platformId") REFERENCES platform(id) ON DELETE CASCADE;

ALTER TABLE ONLY app_connection
    ADD CONSTRAINT fk_app_connection_owner_id FOREIGN KEY ("ownerId") REFERENCES "user"(id) ON DELETE SET NULL;

ALTER TABLE ONLY cell
    ADD CONSTRAINT fk_cell_field_id FOREIGN KEY ("fieldId") REFERENCES field(id) ON DELETE CASCADE;

ALTER TABLE ONLY cell
    ADD CONSTRAINT fk_cell_project_id FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE CASCADE;

ALTER TABLE ONLY cell
    ADD CONSTRAINT fk_cell_record_id FOREIGN KEY ("recordId") REFERENCES record(id) ON DELETE CASCADE;

ALTER TABLE ONLY event_destination
    ADD CONSTRAINT fk_event_destination_platform_id FOREIGN KEY ("platformId") REFERENCES platform(id) ON DELETE CASCADE;

ALTER TABLE ONLY event_destination
    ADD CONSTRAINT fk_event_destination_project_id FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE CASCADE;

ALTER TABLE ONLY field
    ADD CONSTRAINT fk_field_project_id FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE CASCADE;

ALTER TABLE ONLY field
    ADD CONSTRAINT fk_field_table_id FOREIGN KEY ("tableId") REFERENCES "table"(id) ON DELETE CASCADE;

ALTER TABLE ONLY file
    ADD CONSTRAINT fk_file_project_id FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE CASCADE;

ALTER TABLE ONLY flow
    ADD CONSTRAINT fk_flow_folder_id FOREIGN KEY ("folderId") REFERENCES folder(id) ON DELETE SET NULL;

ALTER TABLE ONLY flow
    ADD CONSTRAINT fk_flow_owner_id FOREIGN KEY ("ownerId") REFERENCES "user"(id) ON DELETE SET NULL;

ALTER TABLE ONLY flow
    ADD CONSTRAINT fk_flow_project_id FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE CASCADE;

ALTER TABLE ONLY flow
    ADD CONSTRAINT fk_flow_published_version FOREIGN KEY ("publishedVersionId") REFERENCES flow_version(id) ON DELETE RESTRICT;

ALTER TABLE ONLY flow_run
    ADD CONSTRAINT fk_flow_run_flow_id FOREIGN KEY ("flowId") REFERENCES flow(id) ON DELETE CASCADE;

ALTER TABLE ONLY flow_run
    ADD CONSTRAINT fk_flow_run_flow_version_id FOREIGN KEY ("flowVersionId") REFERENCES flow_version(id) ON DELETE CASCADE;

ALTER TABLE ONLY flow_run
    ADD CONSTRAINT fk_flow_run_logs_file_id FOREIGN KEY ("logsFileId") REFERENCES file(id) ON DELETE SET NULL;

ALTER TABLE ONLY flow_run
    ADD CONSTRAINT fk_flow_run_project_id FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE CASCADE;

ALTER TABLE ONLY flow_run
    ADD CONSTRAINT fk_flow_run_triggered_by_user_id FOREIGN KEY ("triggeredBy") REFERENCES "user"(id) ON DELETE SET NULL;

ALTER TABLE ONLY flow_version
    ADD CONSTRAINT fk_flow_version_flow FOREIGN KEY ("flowId") REFERENCES flow(id) ON DELETE CASCADE;

ALTER TABLE ONLY folder
    ADD CONSTRAINT fk_folder_project FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE CASCADE;

ALTER TABLE ONLY knowledge_base_file
    ADD CONSTRAINT fk_kb_file_file_id FOREIGN KEY ("fileId") REFERENCES file(id) ON DELETE CASCADE;

ALTER TABLE ONLY knowledge_base_file
    ADD CONSTRAINT fk_kb_file_project_id FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE CASCADE;

ALTER TABLE ONLY mcp_activity
    ADD CONSTRAINT fk_mcp_activity_payload_file_id FOREIGN KEY ("payloadFileId") REFERENCES file(id) ON DELETE SET NULL;

ALTER TABLE ONLY mcp_activity
    ADD CONSTRAINT fk_mcp_activity_platform_id FOREIGN KEY ("platformId") REFERENCES platform(id) ON DELETE CASCADE;

ALTER TABLE ONLY mcp_activity
    ADD CONSTRAINT fk_mcp_activity_project_id FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE CASCADE;

ALTER TABLE ONLY mcp_server
    ADD CONSTRAINT fk_mcp_server_platform_id FOREIGN KEY ("platformId") REFERENCES platform(id) ON DELETE CASCADE;

ALTER TABLE ONLY otp
    ADD CONSTRAINT fk_otp_identity_id FOREIGN KEY ("identityId") REFERENCES user_identity(id) ON DELETE CASCADE;

ALTER TABLE ONLY piece_metadata
    ADD CONSTRAINT fk_piece_metadata_file FOREIGN KEY ("archiveId") REFERENCES file(id) ON UPDATE RESTRICT ON DELETE RESTRICT;

ALTER TABLE ONLY piece_translation
    ADD CONSTRAINT fk_piece_translation_piece_metadata_id FOREIGN KEY ("pieceMetadataId") REFERENCES piece_metadata(id) ON DELETE CASCADE;

ALTER TABLE ONLY platform_analytics_report
    ADD CONSTRAINT fk_platform_analytics_report_platform_id FOREIGN KEY ("platformId") REFERENCES platform(id) ON DELETE CASCADE;

ALTER TABLE ONLY platform_configuration
    ADD CONSTRAINT fk_platform_configuration_platform_id FOREIGN KEY ("platformId") REFERENCES platform(id) ON DELETE CASCADE;

ALTER TABLE ONLY platform_model_tier
    ADD CONSTRAINT fk_platform_model_tier_platform_id FOREIGN KEY ("platformId") REFERENCES platform(id) ON DELETE CASCADE;

ALTER TABLE ONLY platform_plan
    ADD CONSTRAINT fk_platform_plan_platform_id FOREIGN KEY ("platformId") REFERENCES platform(id) ON DELETE CASCADE;

ALTER TABLE ONLY platform
    ADD CONSTRAINT fk_platform_user FOREIGN KEY ("ownerId") REFERENCES "user"(id) ON UPDATE RESTRICT ON DELETE RESTRICT;

ALTER TABLE ONLY project_member
    ADD CONSTRAINT fk_project_member_project_id FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE CASCADE;

ALTER TABLE ONLY project_member
    ADD CONSTRAINT fk_project_member_project_role_id FOREIGN KEY ("projectRoleId") REFERENCES project_role(id) ON DELETE CASCADE;

ALTER TABLE ONLY project_member
    ADD CONSTRAINT fk_project_member_user_id FOREIGN KEY ("userId") REFERENCES "user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY project
    ADD CONSTRAINT fk_project_owner_id FOREIGN KEY ("ownerId") REFERENCES "user"(id);

ALTER TABLE ONLY project
    ADD CONSTRAINT fk_project_platform_id FOREIGN KEY ("platformId") REFERENCES platform(id) ON UPDATE RESTRICT ON DELETE RESTRICT;

ALTER TABLE ONLY record
    ADD CONSTRAINT fk_record_project_id FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE CASCADE;

ALTER TABLE ONLY record
    ADD CONSTRAINT fk_record_table_id FOREIGN KEY ("tableId") REFERENCES "table"(id) ON DELETE CASCADE;

ALTER TABLE ONLY "table"
    ADD CONSTRAINT fk_table_folder_id FOREIGN KEY ("folderId") REFERENCES folder(id) ON DELETE SET NULL;

ALTER TABLE ONLY "table"
    ADD CONSTRAINT fk_table_project_id FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE CASCADE;

ALTER TABLE ONLY table_webhook
    ADD CONSTRAINT fk_table_webhook_flow_id FOREIGN KEY ("flowId") REFERENCES flow(id) ON DELETE CASCADE;

ALTER TABLE ONLY table_webhook
    ADD CONSTRAINT fk_table_webhook_project_id FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE CASCADE;

ALTER TABLE ONLY table_webhook
    ADD CONSTRAINT fk_table_webhook_table_id FOREIGN KEY ("tableId") REFERENCES "table"(id) ON DELETE CASCADE;

ALTER TABLE ONLY template
    ADD CONSTRAINT fk_template_platform_id FOREIGN KEY ("platformId") REFERENCES platform(id) ON DELETE CASCADE;

ALTER TABLE ONLY trigger_event
    ADD CONSTRAINT fk_trigger_event_file_id FOREIGN KEY ("fileId") REFERENCES file(id) ON DELETE CASCADE;

ALTER TABLE ONLY trigger_event
    ADD CONSTRAINT fk_trigger_event_flow_id FOREIGN KEY ("flowId") REFERENCES flow(id) ON DELETE CASCADE;

ALTER TABLE ONLY trigger_event
    ADD CONSTRAINT fk_trigger_event_project_id FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE CASCADE;

ALTER TABLE ONLY flow_version
    ADD CONSTRAINT fk_updated_by_user_flow FOREIGN KEY ("updatedBy") REFERENCES "user"(id) ON DELETE SET NULL;

ALTER TABLE ONLY user_invitation
    ADD CONSTRAINT fk_user_invitation_project_id FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE CASCADE;

ALTER TABLE ONLY user_invitation
    ADD CONSTRAINT fk_user_invitation_project_role_id FOREIGN KEY ("projectRoleId") REFERENCES project_role(id) ON DELETE CASCADE;

ALTER TABLE ONLY variable
    ADD CONSTRAINT fk_variable_owner_id FOREIGN KEY ("ownerId") REFERENCES "user"(id) ON DELETE SET NULL;

ALTER TABLE ONLY waitpoint
    ADD CONSTRAINT fk_waitpoint_project_id FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE CASCADE;

ALTER TABLE ONLY waitpoint_signal
    ADD CONSTRAINT fk_waitpoint_signal_waitpoint_id FOREIGN KEY ("waitpointId") REFERENCES waitpoint(id) ON DELETE CASCADE;
`
