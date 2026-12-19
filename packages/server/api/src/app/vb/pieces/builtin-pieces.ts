import { existsSync, readFileSync } from 'fs'
import path from 'path'
import { isNil, tryCatch } from '@activepieces/core-utils'
import { PieceMetadata } from '@activepieces/pieces-framework'
import { PackageType, PieceType } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { IsNull } from 'typeorm'
import { z } from 'zod'
import { pieceMetadataService, pieceRepos } from '../../pieces/metadata/piece-metadata-service'

let bundles: LoadedBundle[] = []

export const vbBuiltinPieces = {
    load(log: FastifyBaseLogger): void {
        const manifestFile = findManifestFile()
        if (isNil(manifestFile)) {
            bundles = []
            log.info('[vbBuiltinPieces] No packed VirtuosoBuild pieces found, skipping')
            return
        }
        const directory = path.dirname(manifestFile)
        const entries = BundleManifest.parse(JSON.parse(readFileSync(manifestFile, 'utf8')))
        bundles = entries.map((entry) => ({
            name: entry.name,
            version: entry.version,
            file: path.join(directory, path.basename(entry.file)),
            metadata: entry.metadata,
        }))
        const missing = bundles.filter((bundle) => !existsSync(bundle.file)).map((bundle) => bundle.file)
        if (missing.length > 0) {
            throw new Error(`Packed VirtuosoBuild pieces are missing: ${missing.join(', ')}`)
        }
    },
    names(): string[] {
        return bundles.map((bundle) => bundle.name)
    },
    bundleFile({ name, version }: { name: string, version: string }): string | null {
        return bundles.find((bundle) => bundle.name === name && bundle.version === version)?.file ?? null
    },
    async register(log: FastifyBaseLogger): Promise<number> {
        const added = await Promise.all(bundles.map(async (bundle): Promise<boolean> => {
            const exists = await pieceRepos().exists({ where: { name: bundle.name, version: bundle.version, platformId: IsNull() } })
            if (exists) {
                return false
            }
            const { error } = await tryCatch(() => pieceMetadataService(log).create({
                pieceMetadata: { ...bundle.metadata, name: bundle.name, version: bundle.version },
                packageType: PackageType.REGISTRY,
                pieceType: PieceType.OFFICIAL,
            }))
            if (!isNil(error)) {
                const registeredElsewhere = await pieceRepos().exists({ where: { name: bundle.name, version: bundle.version, platformId: IsNull() } })
                if (!registeredElsewhere) {
                    throw error
                }
                return false
            }
            return true
        }))
        const count = added.filter(Boolean).length
        log.info({ vb: { piecesRegistered: count, piecesPacked: bundles.length } }, '[vbBuiltinPieces] VirtuosoBuild pieces ready')
        return count
    },
}

function findManifestFile(): string | null {
    const candidates = [process.cwd(), __dirname].flatMap((start) => ancestorsOf(start))
    return candidates.map((dir) => path.join(dir, MANIFEST_RELATIVE_PATH)).find((file) => existsSync(file)) ?? null
}

function ancestorsOf(start: string): string[] {
    const parent = path.dirname(start)
    if (parent === start) {
        return [start]
    }
    return [start, ...ancestorsOf(parent)]
}

const MANIFEST_RELATIVE_PATH = path.join('vb', 'piece-bundles', 'manifest.json')

const BundleManifest = z.array(z.object({
    name: z.string().startsWith('@activepieces/piece-vb-'),
    version: z.string(),
    file: z.string(),
    metadata: z.custom<PieceMetadata>((value) => PieceMetadata.safeParse(value).success, { message: 'invalid piece metadata' }),
}))

type LoadedBundle = {
    name: string
    version: string
    file: string
    metadata: PieceMetadata
}
