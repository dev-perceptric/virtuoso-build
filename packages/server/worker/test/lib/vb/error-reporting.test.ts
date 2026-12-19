import { beforeEach, describe, expect, it, vi } from 'vitest'

const sentry = vi.hoisted(() => ({
    init: vi.fn(),
    captureException: vi.fn(),
    flush: vi.fn(async () => true),
}))
vi.mock('@sentry/node', () => sentry)

describe('worker error reporting', () => {
    beforeEach(() => {
        vi.resetModules()
        sentry.init.mockClear()
        sentry.captureException.mockClear()
    })

    it('stays off without a DSN', async () => {
        const { vbErrorReporting } = await import('../../../src/lib/vb/error-reporting')
        expect(vbErrorReporting.init({ dsn: undefined, environment: 'prod' })).toBe(false)
        vbErrorReporting.capture(new Error('boom'))
        expect(sentry.init).not.toHaveBeenCalled()
        expect(sentry.captureException).not.toHaveBeenCalled()
    })

    it('sends errors once the app gives a DSN', async () => {
        const { vbErrorReporting } = await import('../../../src/lib/vb/error-reporting')
        expect(vbErrorReporting.init({ dsn: 'https://key@sentry.example/1', environment: 'prod' })).toBe(true)
        expect(vbErrorReporting.init({ dsn: 'https://key@sentry.example/1', environment: 'prod' })).toBe(true)
        expect(sentry.init).toHaveBeenCalledTimes(1)
        expect(sentry.init).toHaveBeenCalledWith(expect.objectContaining({ environment: 'prod', initialScope: { tags: { service: 'vb-automations-worker' } } }))
        const error = new Error('boom')
        vbErrorReporting.capture(error)
        expect(sentry.captureException).toHaveBeenCalledWith(error)
    })
})
