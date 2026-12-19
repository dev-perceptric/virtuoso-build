import * as Sentry from '@sentry/node'

let enabled = false

export const vbErrorReporting = {
    init({ dsn, environment }: { dsn: string | undefined, environment: string }): boolean {
        if (enabled || dsn === undefined || dsn.length === 0) {
            return enabled
        }
        Sentry.init({ dsn, environment, initialScope: { tags: { service: 'vb-automations-worker' } } })
        enabled = true
        return enabled
    },
    capture(error: unknown): void {
        if (enabled) {
            Sentry.captureException(error)
        }
    },
    async flush(): Promise<void> {
        if (enabled) {
            await Sentry.flush(FLUSH_TIMEOUT_MS)
        }
    },
}

const FLUSH_TIMEOUT_MS = 2_000
