export const pieceTiers = {
    tierOf(pieceName: string): PieceTier {
        return PAID_PIECES.has(pieceName) ? 'paid' : 'free'
    },
}

const PAID_PIECES = new Set([
    '@activepieces/piece-hubspot',
    '@activepieces/piece-salesforce',
    '@activepieces/piece-shopify',
    '@activepieces/piece-stripe',
    '@activepieces/piece-quickbooks',
    '@activepieces/piece-xero',
    '@activepieces/piece-zendesk',
    '@activepieces/piece-intercom',
    '@activepieces/piece-pipedrive',
    '@activepieces/piece-zoho-crm',
])

export type PieceTier = 'free' | 'paid'
