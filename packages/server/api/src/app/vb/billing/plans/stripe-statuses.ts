import { isNil } from '@activepieces/core-utils'
import { FindOperator, In } from 'typeorm'

export const stripeStatuses = {
    isRunning(status: string | null): boolean {
        return !isNil(status) && RUNNING.includes(status)
    },
    isPaid(status: string): boolean {
        return PAID.includes(status)
    },
    anyRunning(): FindOperator<string> {
        return In(RUNNING)
    },
}

const PAID = ['active', 'trialing']
const RUNNING = [...PAID, 'past_due', 'unpaid', 'paused']
