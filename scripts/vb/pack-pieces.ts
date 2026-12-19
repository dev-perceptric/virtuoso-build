import { execFileSync } from 'child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import path from 'path'
import { preparePieceDistForPublish } from '../../packages/cli/src/lib/utils/prepare-piece-utils'
import { PieceMetadata } from '../../packages/pieces/framework/src'

const REPO_ROOT = path.resolve(__dirname, '..', '..')
const CUSTOM_DIR = path.join(REPO_ROOT, 'packages', 'pieces', 'custom')
const OUT_DIR = path.join(REPO_ROOT, 'vb', 'piece-bundles')
const PIECE_PREFIX = '@activepieces/piece-'

async function main(): Promise<void> {
    const pieces = findVbPieces()
    if (pieces.length === 0) {
        throw new Error('No VirtuosoBuild pieces found in packages/pieces/custom')
    }
    execFileSync('npx', ['turbo', 'run', 'build', ...pieces.flatMap((piece) => ['--filter', piece.name])], { cwd: REPO_ROOT, stdio: 'inherit' })
    rmSync(OUT_DIR, { recursive: true, force: true })
    mkdirSync(OUT_DIR, { recursive: true })
    const entries = await pieces.reduce<Promise<ManifestEntry[]>>(async (previous, piece) => [...await previous, await packPiece(piece)], Promise.resolve([]))
    writeFileSync(path.join(OUT_DIR, 'manifest.json'), `${JSON.stringify(entries, null, 2)}\n`)
    console.info(`Packed ${entries.length} VirtuosoBuild pieces into ${path.relative(REPO_ROOT, OUT_DIR)}`)
}

function findVbPieces(): PiecePackage[] {
    return readdirSync(CUSTOM_DIR, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && entry.name.startsWith('vb-'))
        .map((entry) => path.join(CUSTOM_DIR, entry.name))
        .filter((dir) => existsSync(path.join(dir, 'package.json')))
        .map((dir) => ({ dir, ...readManifest(dir) }))
        .filter((piece) => piece.name.startsWith(PIECE_PREFIX))
        .sort((left, right) => left.name.localeCompare(right.name))
}

async function packPiece(piece: PiecePackage): Promise<ManifestEntry> {
    await preparePieceDistForPublish(piece.dir)
    const distDir = path.join(piece.dir, 'dist')
    const metadata = loadMetadata({ distDir, name: piece.name, version: piece.version })
    const output = execFileSync('npm', ['pack', distDir, '--pack-destination', OUT_DIR, '--silent'], { cwd: REPO_ROOT, encoding: 'utf8' })
    const file = output.trim().split('\n').pop() ?? ''
    if (!existsSync(path.join(OUT_DIR, file))) {
        throw new Error(`${piece.name}: npm pack did not write ${file}`)
    }
    return { name: piece.name, version: piece.version, file, metadata }
}

function loadMetadata({ distDir, name, version }: { distDir: string, name: string, version: string }): Record<string, unknown> {
    const manifest = readManifest(distDir)
    const loaded: unknown = require(path.join(distDir, manifest.main))
    const piece = Object.values(isRecord(loaded) ? loaded : {}).find(isPiece)
    if (piece === undefined) {
        throw new Error(`${name}: no piece export found`)
    }
    const metadata = { ...piece.metadata(), name, version, authors: piece.authors }
    const checked = PieceMetadata.safeParse(metadata)
    if (!checked.success) {
        throw new Error(`${name}: metadata does not match the piece schema: ${JSON.stringify(checked.error.issues.map((issue) => issue.path.join('.')))}`)
    }
    return metadata
}

function readManifest(dir: string): { name: string, version: string, main: string } {
    const parsed: unknown = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'))
    const manifest = isRecord(parsed) ? parsed : {}
    return {
        name: String(manifest['name'] ?? ''),
        version: String(manifest['version'] ?? ''),
        main: typeof manifest['main'] === 'string' ? manifest['main'] : './src/index.js',
    }
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isPiece(value: unknown): value is LoadedPiece {
    return isRecord(value) && typeof value['metadata'] === 'function' && Array.isArray(value['authors'])
}

if (require.main === module) {
    main().catch((error: unknown) => {
        console.error(error)
        process.exit(1)
    })
}

type PiecePackage = { dir: string, name: string, version: string }
type ManifestEntry = { name: string, version: string, file: string, metadata: Record<string, unknown> }
type LoadedPiece = { metadata: () => Record<string, unknown>, authors: string[] }
