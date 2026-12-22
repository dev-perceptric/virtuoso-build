import { createHmac } from 'node:crypto'

export const betterAuthSecret = {
    derive(encryptionKey: string): string {
        return createHmac('sha256', encryptionKey).update('vb-better-auth').digest('hex')
    },
}
