import { execFileSync, spawnSync } from 'child_process'
import { existsSync, readdirSync, readFileSync } from 'fs'
import path from 'path'

const REPO_ROOT = path.resolve(__dirname, '..', '..')
const ALLOWLIST_FILE = path.join(REPO_ROOT, 'vb', 'pieces-allowlist.json')
const PIECE_FOLDERS = ['core', 'community', 'custom'].map((group) => path.join(REPO_ROOT, 'packages', 'pieces', group))
const PAID_LICENSE_DIRS = [path.join('packages', 'ee'), path.join('packages', 'server', 'api', 'src', 'app', 'ee')]
const ALLOWED_LICENSES = ['MIT', undefined]
const TIERS = ['free', 'paid']
const PROBE_OUTPUT_BYTES = 16_777_216
const PROBE_PREFIX = 'VB_PROBE '

function main(): void {
    const build = process.argv.includes('--build')
    const rows = readAllowlist(ALLOWLIST_FILE)
    const packages = indexPiecePackages(PIECE_FOLDERS)
    const errors = compare({ rows, packages })
    const listed = rows.flatMap((row) => {
        const found = packages.get(row.name)
        return found === undefined ? [] : [found]
    })
    if (build) {
        buildPieces(listed)
    }
    const built = listed.filter((piece) => existsSync(piece.entry))
    const unbuilt = listed.filter((piece) => !existsSync(piece.entry))
    const importErrors = findImportTimeNetworkCalls(built)
    const buildErrors = build ? unbuilt.map((piece) => `${piece.name}: no build output at ${path.relative(REPO_ROOT, piece.entry)}`) : []
    const allErrors = [...errors, ...importErrors, ...buildErrors]
    process.stdout.write(`Checked ${rows.length} pieces (${built.length} built, ${unbuilt.length} not built${build ? '' : ', import check skipped for those; pass --build to build them'}).\n`)
    if (allErrors.length > 0) {
        process.stderr.write(`${allErrors.map((error) => `- ${error}`).join('\n')}\n`)
        process.exit(1)
    }
    process.stdout.write('Piece allowlist is valid.\n')
}

export function compare({ rows, packages }: { rows: AllowlistRow[], packages: Map<string, PiecePackage> }): string[] {
    const seen = new Set<string>()
    return rows.flatMap((row) => {
        const duplicate = seen.has(row.name) ? [`${row.name}: listed twice`] : []
        seen.add(row.name)
        const found = packages.get(row.name)
        if (found === undefined) {
            return [...duplicate, `${row.name}: not found in packages/pieces`]
        }
        const version = found.version === row.version ? [] : [`${row.name}: list pins ${row.version} but the repo has ${found.version}`]
        const tier = TIERS.includes(row.tier) ? [] : [`${row.name}: tier must be free or paid`]
        const license = ALLOWED_LICENSES.includes(found.license) ? [] : [`${row.name}: license ${found.license} is not MIT`]
        const paidDir = PAID_LICENSE_DIRS.some((dir) => path.relative(REPO_ROOT, found.dir).startsWith(dir)) ? [`${row.name}: lives under a paid-license folder`] : []
        return [...duplicate, ...version, ...tier, ...license, ...paidDir]
    })
}

function readAllowlist(file: string): AllowlistRow[] {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
    if (!Array.isArray(parsed)) {
        throw new Error(`${file} must be a list`)
    }
    return parsed.map((row) => ({
        name: String(row.name),
        version: String(row.version),
        tier: String(row.tier),
    }))
}

function indexPiecePackages(folders: string[]): Map<string, PiecePackage> {
    const entries = folders.filter((folder) => existsSync(folder)).flatMap((folder) => readdirSync(folder, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => path.join(folder, entry.name))
        .filter((dir) => existsSync(path.join(dir, 'package.json')))
        .map((dir) => toPiecePackage(dir)))
    return new Map(entries.map((piece) => [piece.name, piece]))
}

function toPiecePackage(dir: string): PiecePackage {
    const manifest = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'))
    return {
        name: String(manifest.name),
        version: String(manifest.version),
        license: typeof manifest.license === 'string' ? manifest.license : undefined,
        dir,
        entry: path.join(dir, typeof manifest.main === 'string' ? manifest.main : path.join('dist', 'src', 'index.js')),
    }
}

function buildPieces(pieces: PiecePackage[]): void {
    const filters = pieces.flatMap((piece) => ['--filter', piece.name])
    const result = spawnSync('npx', ['turbo', 'run', 'build', '--continue', ...filters], { cwd: REPO_ROOT, stdio: 'inherit' })
    if (result.status !== 0) {
        process.stderr.write('Some pieces failed to build\n')
    }
}

function findImportTimeNetworkCalls(pieces: PiecePackage[]): string[] {
    return pieces.flatMap((piece) => probePiece(piece))
}

function probePiece(piece: PiecePackage): string[] {
    const output = execFileSync('node', ['-e', IMPORT_PROBE], {
        env: { ...process.env, VB_PIECES_TO_IMPORT: JSON.stringify([{ name: piece.name, entry: piece.entry }]) },
        encoding: 'utf8',
        maxBuffer: PROBE_OUTPUT_BYTES,
    })
    return output.split('\n').filter((line) => line.startsWith(PROBE_PREFIX)).map((line) => line.slice(PROBE_PREFIX.length))
}

const IMPORT_PROBE = `
const http = require('http')
const https = require('https')
const net = require('net')
let current = null
const calls = new Set()
const block = (kind) => function () {
    calls.add(current + ': makes a ' + kind + ' call when imported')
    throw new Error('network blocked while importing ' + current)
}
http.request = block('http'); http.get = block('http')
https.request = block('https'); https.get = block('https')
net.connect = block('socket'); net.createConnection = block('socket')
globalThis.fetch = block('fetch')
for (const piece of JSON.parse(process.env.VB_PIECES_TO_IMPORT)) {
    current = piece.name
    try { require(piece.entry) } catch (error) {
        if (!String(error && error.message).startsWith('network blocked')) {
            calls.add(piece.name + ': fails to import (' + String(error && error.message).split('\\n')[0] + ')')
        }
    }
}
process.on('exit', () => { for (const call of calls) process.stdout.write('VB_PROBE ' + call + '\\n') })
setTimeout(() => process.exit(0), 500)
`

if (require.main === module) {
    main()
}

export type AllowlistRow = {
    name: string
    version: string
    tier: string
}

export type PiecePackage = {
    name: string
    version: string
    license: string | undefined
    dir: string
    entry: string
}
