import { describe, expect, test } from 'bun:test'
import { findBrandLeaks, lineLeaks } from './check-brand'

describe('brand check', () => {
    test('flags visible text', () => {
        expect(lineLeaks('<span>Powered by Activepieces</span>')).toBe(true)
        expect(lineLeaks("toast.success(t('Welcome to activepieces'))")).toBe(true)
        expect(lineLeaks("href=\"https://www.activepieces.com/docs\"")).toBe(true)
    })

    test('allows package names, asset hosts and identifiers', () => {
        expect(lineLeaks("import { x } from '@activepieces/shared';")).toBe(false)
        expect(lineLeaks("pieceName: '@activepieces/piece-slack',")).toBe(false)
        expect(lineLeaks("logo: 'https://cdn.activepieces.com/pieces/slack.png',")).toBe(false)
        expect(lineLeaks('if (provider === AIProviderName.ACTIVEPIECES) {')).toBe(false)
        expect(lineLeaks('type: ActivepiecesClientEventName.CLIENT_INIT,')).toBe(false)
        expect(lineLeaks('// the old activepieces cookie')).toBe(false)
    })

    test('the web app has no leaks', () => {
        expect(findBrandLeaks()).toEqual([])
    })
})
