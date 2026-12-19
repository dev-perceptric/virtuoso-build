import { readdirSync, readFileSync, statSync } from 'fs'
import path from 'path'

const ROOT = path.resolve(__dirname, '..', '..')
const WEB_SRC = path.join(ROOT, 'packages', 'web', 'src')
const LOCALES = path.join(ROOT, 'packages', 'web', 'public', 'locales')
const EXTRA_FILES = [path.join(ROOT, 'packages', 'web', 'index.html'), path.join(ROOT, 'packages', 'web', 'vite.config.mts')]
const ALLOWED_FILES = new Set([path.join(WEB_SRC, 'vb', 'licenses', 'licenses-page.tsx'), path.join(WEB_SRC, 'vb', 'licenses', 'notices.ts')])
const BRAND = /activepieces/i
const ALLOWED_PATTERNS = [
    /@activepieces\/[\w./-]*/g,
    /@activepieces\\\//g,
    /===\s*'activepieces'/g,
    /https?:\/\/(cdn|secrets|cloud)\.activepieces\.com[^\s'"`)]*/g,
    /\b(cdn|secrets|cloud)\.activepieces\.com\b/g,
    /\b[A-Za-z_$][\w$]*(activepieces|Activepieces|ACTIVEPIECES)[\w$]*\b/g,
    /\b(activepieces|Activepieces)[A-Z_$][\w$]*\b/g,
    /\bACTIVEPIECES\b/g,
]

export function findBrandLeaks(): BrandLeak[] {
    const codeLeaks = sourceFiles(WEB_SRC)
        .filter((file) => !ALLOWED_FILES.has(file) && !file.endsWith('.test.ts') && !file.endsWith('.test.tsx'))
        .flatMap((file) => codeLeaksIn(file))
    const extraLeaks = EXTRA_FILES.flatMap((file) => codeLeaksIn(file))
    const localeLeaks = readdirSync(LOCALES).flatMap((locale) => localeLeaksIn(path.join(LOCALES, locale, 'translation.json')))
    return [...codeLeaks, ...extraLeaks, ...localeLeaks]
}

export function lineLeaks(line: string): boolean {
    const trimmed = line.trim()
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*') || /^(import|export)\b.*\bfrom\b/.test(trimmed)) {
        return false
    }
    return BRAND.test(ALLOWED_PATTERNS.reduce((text, pattern) => text.replace(pattern, ''), line))
}

function codeLeaksIn(file: string): BrandLeak[] {
    return readFileSync(file, 'utf8').split('\n').flatMap((line, index) => {
        const trimmed = line.trim()
        return lineLeaks(line) ? [{ file: path.relative(ROOT, file), line: index + 1, text: trimmed }] : []
    })
}

function localeLeaksIn(file: string): BrandLeak[] {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
    const entries = typeof parsed === 'object' && parsed !== null ? Object.entries(parsed) : []
    return entries
        .filter(([, value]) => typeof value === 'string' && BRAND.test(value))
        .map(([key]) => ({ file: path.relative(ROOT, file), line: 0, text: key }))
}

function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
        const full = path.join(dir, name)
        if (statSync(full).isDirectory()) {
            return sourceFiles(full)
        }
        return /\.(ts|tsx)$/.test(name) ? [full] : []
    })
}

if (require.main === module) {
    const leaks = findBrandLeaks()
    leaks.forEach((leak) => console.error(`${leak.file}:${leak.line}: ${leak.text}`))
    if (leaks.length > 0) {
        console.error(`Found ${leaks.length} user-facing "Activepieces" strings. Use "VirtuosoBuild Automations" instead.`)
        process.exit(1)
    }
    console.log('No user-facing Activepieces strings found')
}

type BrandLeak = {
    file: string
    line: number
    text: string
}
