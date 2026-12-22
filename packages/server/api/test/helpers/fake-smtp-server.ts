import { AddressInfo, createServer, Server } from 'node:net'

export async function startFakeSmtpServer(): Promise<FakeSmtpServer> {
    const messages: ReceivedEmail[] = []
    const state = { rejectsMail: false }
    const server = createServer((socket) => {
        let recipient = ''
        let body: string | null = null
        let pending = ''
        socket.on('error', () => undefined)
        socket.write('220 fake ESMTP\r\n')
        socket.on('data', (chunk) => {
            pending += chunk.toString('utf8')
            const lines = pending.split('\r\n')
            pending = lines.pop() ?? ''
            for (const line of lines) {
                if (body !== null) {
                    if (line === '.') {
                        messages.push({ to: recipient, raw: decodeQuotedPrintable(body) })
                        body = null
                        socket.write('250 queued\r\n')
                    }
                    else {
                        body += `${line}\r\n`
                    }
                    continue
                }
                const command = line.toUpperCase()
                if (command.startsWith('EHLO')) {
                    socket.write('250-fake\r\n250 AUTH PLAIN\r\n')
                }
                else if (command.startsWith('AUTH')) {
                    socket.write('235 ok\r\n')
                }
                else if (command.startsWith('RCPT')) {
                    recipient = line.slice(line.indexOf('<') + 1, line.indexOf('>'))
                    socket.write(state.rejectsMail ? '550 rejected\r\n' : '250 ok\r\n')
                }
                else if (command === 'DATA') {
                    body = ''
                    socket.write('354 go\r\n')
                }
                else if (command === 'QUIT') {
                    socket.end('221 bye\r\n')
                }
                else {
                    socket.write('250 ok\r\n')
                }
            }
        })
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    return { server, port: portOf(server), messages, state }
}

function portOf(server: Server): number {
    const address: AddressInfo | string | null = server.address()
    if (address === null || typeof address === 'string') {
        throw new Error('The fake SMTP server is not listening on a port')
    }
    return address.port
}

function decodeQuotedPrintable(value: string): string {
    return value
        .replace(/=\r\n/g, '')
        .replace(/(?:=[0-9A-F]{2})+/g, (encoded) => Buffer.from(encoded.replaceAll('=', ''), 'hex').toString('utf8'))
}

export type ReceivedEmail = {
    to: string
    raw: string
}

export type FakeSmtpServer = {
    server: Server
    port: number
    messages: ReceivedEmail[]
    state: { rejectsMail: boolean }
}
