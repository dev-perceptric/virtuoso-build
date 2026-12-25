import { isNil, tryCatchSync } from '@activepieces/core-utils'

export const tokenHost = {
    of(tokenUrl: string): string | null {
        const host = FIXED_HTTPS_HOST.exec(tokenUrl)?.[1]?.toLowerCase()
        if (isNil(host)) {
            return null
        }
        const { data: url } = tryCatchSync(() => new URL(tokenUrl))
        return url?.host === host ? host : null
    },
}

const FIXED_HTTPS_HOST = /^https:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)\//i
