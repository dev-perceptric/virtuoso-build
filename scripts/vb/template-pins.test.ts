import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dir, '..', '..')
const TEMPLATE_DIR = join(ROOT, 'vb', 'templates')
const allowlist = readAllowlist()

describe('template piece pins', () => {
    test('every template step uses the piece version on the allowlist', () => {
        const mismatches = readdirSync(TEMPLATE_DIR)
            .filter((file) => file.endsWith('.json'))
            .flatMap((file) => piecePins(JSON.parse(readFileSync(join(TEMPLATE_DIR, file), 'utf8'))).map((pin) => ({ file, ...pin })))
            .filter((pin) => allowlist.has(pin.pieceName) && allowlist.get(pin.pieceName) !== pin.pieceVersion)
        expect(mismatches).toEqual([])
    })
})

function piecePins(value: unknown): { pieceName: string, pieceVersion: string }[] {
    if (Array.isArray(value)) {
        return value.flatMap(piecePins)
    }
    if (typeof value !== 'object' || value === null) {
        return []
    }
    const entries = Object.entries(value)
    const record = Object.fromEntries(entries)
    const own = typeof record['pieceName'] === 'string' && typeof record['pieceVersion'] === 'string'
        ? [{ pieceName: record['pieceName'], pieceVersion: record['pieceVersion'] }]
        : []
    return [...own, ...entries.flatMap(([, child]) => piecePins(child))]
}

function readAllowlist(): Map<string, string> {
    const parsed: { name: string, version: string }[] = JSON.parse(readFileSync(join(ROOT, 'vb', 'pieces-allowlist.json'), 'utf8'))
    return new Map(parsed.map((piece) => [piece.name, piece.version]))
}
