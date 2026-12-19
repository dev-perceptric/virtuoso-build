import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'fs'
import path from 'path'

const ROOT = path.resolve(__dirname, '..', '..')
const WEB_DIR = path.join(ROOT, 'packages', 'web')
const OUTPUT = path.join(WEB_DIR, 'public', 'vb', 'third-party-licenses.json')
const LICENSE_FILE = /^(licen[cs]e|copying)(\.(md|txt))?$/i
const WORKSPACE_SCOPES = ['@activepieces/', '@vb/']

export function collectLicenses({ webDir }: { webDir: string }): ThirdPartyLicense[] {
    const manifest = readJson(path.join(webDir, 'package.json'))
    return Object.keys(dependenciesOf(manifest))
        .filter((name) => !WORKSPACE_SCOPES.some((scope) => name.startsWith(scope)))
        .sort()
        .flatMap((name) => licenseOf({ webDir, name }))
}

function licenseOf({ webDir, name }: { webDir: string, name: string }): ThirdPartyLicense[] {
    const dir = packageDir({ webDir, name })
    if (dir === null) {
        return []
    }
    const manifest = readJson(path.join(dir, 'package.json'))
    const file = readdirSync(dir).find((entry) => LICENSE_FILE.test(entry))
    return [{
        name,
        version: stringField(manifest, 'version'),
        license: stringField(manifest, 'license'),
        text: file === undefined ? '' : readFileSync(path.join(dir, file), 'utf8').trim(),
    }]
}

function packageDir({ webDir, name }: { webDir: string, name: string }): string | null {
    const candidates = [path.join(webDir, 'node_modules', name), path.join(ROOT, 'node_modules', name)]
    return candidates.find((candidate) => existsSync(path.join(candidate, 'package.json'))) ?? null
}

function readJson(file: string): unknown {
    return JSON.parse(readFileSync(file, 'utf8'))
}

function dependenciesOf(manifest: unknown): Record<string, unknown> {
    if (typeof manifest !== 'object' || manifest === null || !('dependencies' in manifest)) {
        return {}
    }
    const deps = manifest.dependencies
    return typeof deps === 'object' && deps !== null ? { ...deps } : {}
}

function stringField(manifest: unknown, key: string): string {
    if (typeof manifest !== 'object' || manifest === null || !(key in manifest)) {
        return 'UNKNOWN'
    }
    const value: unknown = Object.entries(manifest).find(([entryKey]) => entryKey === key)?.[1]
    return typeof value === 'string' ? value : 'UNKNOWN'
}

if (import.meta.main) {
    const licenses = collectLicenses({ webDir: WEB_DIR })
    mkdirSync(path.dirname(OUTPUT), { recursive: true })
    writeFileSync(OUTPUT, JSON.stringify(licenses))
    console.log(`Wrote ${licenses.length} third-party licenses to ${path.relative(ROOT, OUTPUT)}`)
}

export type ThirdPartyLicense = {
    name: string
    version: string
    license: string
    text: string
}
