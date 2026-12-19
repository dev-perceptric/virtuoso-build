import { describe, expect, it } from 'bun:test'
import path from 'path'
import { collectLicenses } from './third-party-licenses'

const WEB_DIR = path.resolve(__dirname, '..', '..', 'packages', 'web')

describe('third-party licenses', () => {
    const licenses = collectLicenses({ webDir: WEB_DIR })

    it('lists the web dependencies with their license', () => {
        const react = licenses.find((entry) => entry.name === 'react')
        expect(react?.license).toBe('MIT')
        expect(react?.text).toContain('Permission is hereby granted')
    })

    it('leaves out workspace packages', () => {
        expect(licenses.some((entry) => entry.name.startsWith('@activepieces/') || entry.name.startsWith('@vb/'))).toBe(false)
    })
})
