import { Platform, Project } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'
import { VbDocument, VbPiece, VbSource } from './library-types'

export const VbSourceEntity = new EntitySchema<VbSourceSchema>({
    name: 'vb_source',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: { ...ApIdSchema, nullable: false },
        projectId: { ...ApIdSchema, nullable: false },
        addedByUserId: { ...ApIdSchema, nullable: true },
        kind: { type: String, nullable: false },
        name: { type: String, nullable: false },
        url: { type: String, nullable: true },
        scope: { type: String, nullable: false },
        refresh: { type: String, nullable: false },
        status: { type: String, nullable: false },
        error: { type: String, nullable: true },
        pagesFound: { type: Number, nullable: false, default: 0 },
        pagesRead: { type: Number, nullable: false, default: 0 },
        embeddedWith: { type: String, nullable: true },
        lastSyncedAt: { type: 'timestamp with time zone', nullable: true },
        lastTriedAt: { type: 'timestamp with time zone', nullable: true },
        nextSyncAt: { type: 'timestamp with time zone', nullable: true },
    },
    indices: [
        { name: 'idx_vb_source_platform_id_project_id', columns: ['platformId', 'projectId'] },
    ],
    relations: {
        platform: {
            type: 'many-to-one',
            target: 'platform',
            onDelete: 'CASCADE',
            joinColumn: { name: 'platformId', foreignKeyConstraintName: 'fk_vb_source_platform_id' },
        },
        project: {
            type: 'many-to-one',
            target: 'project',
            onDelete: 'CASCADE',
            joinColumn: { name: 'projectId', foreignKeyConstraintName: 'fk_vb_source_project_id' },
        },
    },
})

export const VbDocumentEntity = new EntitySchema<VbDocumentSchema>({
    name: 'vb_document',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: { ...ApIdSchema, nullable: false },
        projectId: { ...ApIdSchema, nullable: false },
        sourceId: { ...ApIdSchema, nullable: false },
        title: { type: String, nullable: false },
        url: { type: String, nullable: true },
        fileId: { ...ApIdSchema, nullable: true },
        status: { type: String, nullable: false },
        error: { type: String, nullable: true },
        textHash: { type: String, nullable: true },
        text: { type: 'text', nullable: false, default: '' },
        externalId: { type: String, nullable: true },
        externalType: { type: String, nullable: true },
        parentExternalId: { type: String, nullable: true },
        version: { type: String, nullable: true },
        editedAt: { type: 'timestamp with time zone', nullable: true },
        readAt: { type: 'timestamp with time zone', nullable: true },
    },
    indices: [
        { name: 'idx_vb_document_source_id_external_id', columns: ['sourceId', 'externalId'], unique: true },
        { name: 'idx_vb_document_source_id_url', columns: ['sourceId', 'url'], unique: true },
    ],
    relations: {
        source: {
            type: 'many-to-one',
            target: 'vb_source',
            onDelete: 'CASCADE',
            joinColumn: { name: 'sourceId', foreignKeyConstraintName: 'fk_vb_document_source_id' },
        },
    },
})

export const VbPieceEntity = new EntitySchema<VbPieceSchema>({
    name: 'vb_piece',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: { ...ApIdSchema, nullable: false },
        projectId: { ...ApIdSchema, nullable: false },
        sourceId: { ...ApIdSchema, nullable: false },
        documentId: { ...ApIdSchema, nullable: false },
        position: { type: Number, nullable: false },
        heading: { type: 'text', nullable: false },
        content: { type: 'text', nullable: false },
        hash: { type: String, nullable: false },
        words: { type: 'tsvector', nullable: false, select: false, insert: false, update: false, generatedType: 'STORED', asExpression: 'to_tsvector(\'english\'::regconfig, heading || \' \'::text || content)' },
    },
    indices: [
        { name: 'idx_vb_piece_platform_id', columns: ['platformId'] },
        { name: 'idx_vb_piece_source_id', columns: ['sourceId'] },
        { name: 'idx_vb_piece_document_id_position', columns: ['documentId', 'position'] },
    ],
    relations: {
        document: {
            type: 'many-to-one',
            target: 'vb_document',
            onDelete: 'CASCADE',
            joinColumn: { name: 'documentId', foreignKeyConstraintName: 'fk_vb_piece_document_id' },
        },
    },
})

type VbSourceSchema = VbSource & { platform: Platform, project: Project }
type VbDocumentSchema = VbDocument & { source: VbSource }
type VbPieceSchema = VbPiece & { words: string, document: VbDocument }
