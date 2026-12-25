import { createHmac, timingSafeEqual } from 'node:crypto'
import { isNil, tryCatchSync } from '@activepieces/core-utils'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { vbBillingSetup } from './billing-setup.service'
import { vbCompanyPlans } from './company-plan.service'

export const vbStripeEvents = (log: FastifyBaseLogger) => ({
    async receive({ rawBody, signature }: { rawBody: string, signature: string }): Promise<'accepted' | 'refused'> {
        const setup = await vbBillingSetup(log).current()
        if (isNil(setup)) {
            return 'refused'
        }
        const { webhookSecret } = await vbBillingSetup(log).secretsOf(setup)
        if (!stripeSignature.isValid({ rawBody, signature, secret: webhookSecret })) {
            return 'refused'
        }
        await vbBillingSetup(log).heardFrom({ id: setup.id })
        const { data: body } = tryCatchSync((): unknown => JSON.parse(rawBody))
        const customerId = StripeEvent.safeParse(body).data?.data.object.customer
        if (!isNil(customerId)) {
            await vbCompanyPlans(log).refreshCustomer({ customerId })
        }
        return 'accepted'
    },
})

export const stripeSignature = {
    isValid({ rawBody, signature, secret }: { rawBody: string, signature: string, secret: string }): boolean {
        const parts = signature.split(',').map((part) => part.trim().split('='))
        const sentAt = Number(parts.find(([name]) => name === 't')?.[1])
        if (!Number.isInteger(sentAt) || Math.abs(dayjs().unix() - sentAt) > TOLERANCE_SECONDS) {
            return false
        }
        const expected = Buffer.from(createHmac('sha256', secret).update(`${sentAt}.${rawBody}`).digest('hex'))
        return parts.some(([name, value]) => {
            const received = Buffer.from(value ?? '')
            return name === 'v1' && received.length === expected.length && timingSafeEqual(received, expected)
        })
    },
}

const TOLERANCE_SECONDS = 300
const StripeEvent = z.object({
    data: z.object({
        object: z.object({
            customer: z.union([z.string(), z.object({ id: z.string() }).transform(({ id }) => id)]).nullish(),
        }),
    }),
})
