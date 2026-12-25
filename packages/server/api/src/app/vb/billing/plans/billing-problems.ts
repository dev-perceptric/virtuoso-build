import { ActivepiecesError, ErrorCode, isNil, tryCatch } from '@activepieces/core-utils'
import { FastifyBaseLogger } from 'fastify'
import { StripeProblem } from './stripe-client'

export const billingProblems = {
    of(message: string): ActivepiecesError {
        return new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message } })
    },
    async explain<T>({ fn, isOperator, log }: { fn: () => Promise<T>, isOperator: boolean, log: FastifyBaseLogger }): Promise<T> {
        const { data, error } = await tryCatch(async () => ({ value: await fn() }))
        if (!isNil(data)) {
            return data.value
        }
        if (!(error instanceof StripeProblem)) {
            throw error
        }
        log.warn({ stripe: { status: error.status, code: error.code, detail: error.detail } }, '[billingProblems] Stripe said no')
        throw billingProblems.of(isOperator ? operatorReason(error) : 'payment_page_unavailable')
    },
}

function operatorReason({ status, detail }: StripeProblem): string {
    if (status === 401) {
        return 'stripe_key_refused'
    }
    return isNil(status) || status >= 500 || detail.length === 0 ? 'stripe_unreachable' : detail
}
