import http, { createServer, Server } from 'node:http'
import { AddressInfo } from 'node:net'
import { NetworkMode } from '@activepieces/shared'
import axios from 'axios'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { ssrfGuard } from '../../src/lib/network/ssrf-guard'

const BLOCKED = [
    '169.254.169.254',
    'fd00:ec2::254',
    '127.0.0.1',
    '::1',
    '::ffff:127.0.0.1',
    '0.0.0.0',
    '10.0.0.1',
    '172.16.0.1',
    '192.168.1.1',
    '100.64.0.1',
    'fd12:3456:789a::1',
    'fe80::1',
    '224.0.0.1',
    '255.255.255.255',
]
const PUBLIC = ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']

const BLOCKED_ERROR = 'SSRFBlockedError'
const BLOCKED_MESSAGE = 'SSRF protection'
const REQUEST_TIMEOUT_MS = 1_500

let target: Server
let redirector: Server

beforeAll(async () => {
    target = createServer((_req, res) => res.end('internal'))
    await listen(target)
    redirector = createServer((_req, res) => {
        res.writeHead(302, { location: `http://127.0.0.1:${portOf(target)}/secret` })
        res.end()
    })
    await listen(redirector)
})

afterAll(async () => {
    await Promise.all([close(target), close(redirector)])
})

afterEach(() => {
    ssrfGuard.uninstall()
})

describe('VirtuosoBuild outbound network guard', () => {
    it('turns on from AP_NETWORK_MODE=STRICT, the value the Render blueprint sets', () => {
        const previous = process.env['AP_NETWORK_MODE']
        process.env['AP_NETWORK_MODE'] = NetworkMode.STRICT
        ssrfGuard.install()
        process.env['AP_NETWORK_MODE'] = previous
        expect(ssrfGuard.isEnabled()).toBe(true)
    })

    it.each(BLOCKED)('blocks %s', (ip) => {
        ssrfGuard.install({ enabled: true, allowList: [] })
        expect(ssrfGuard.isBlockedIp(ip)).toBe(true)
    })

    it.each(PUBLIC)('allows public address %s', (ip) => {
        ssrfGuard.install({ enabled: true, allowList: [] })
        expect(ssrfGuard.isBlockedIp(ip)).toBe(false)
    })

    it('blocks fetch to an internal host', async () => {
        ssrfGuard.install({ enabled: true, allowList: [] })
        expect(await fetchError(`http://127.0.0.1:${portOf(target)}/`)).toBe(BLOCKED_ERROR)
    })

    it.each(['169.254.169.254', '10.255.255.1', '127.0.0.1'])('blocks http.get to %s', async (ip) => {
        ssrfGuard.install({ enabled: true, allowList: [] })
        expect(await httpGetError(`http://${ip}:${portOf(target)}/latest/meta-data/`)).toBe(BLOCKED_ERROR)
    })

    it('blocks axios, which the HTTP piece uses, from reaching the cloud metadata address', async () => {
        ssrfGuard.install({ enabled: true, allowList: [] })
        const { error } = await settle(axios.get(`http://169.254.169.254:${portOf(target)}/latest/meta-data/`, { timeout: REQUEST_TIMEOUT_MS }))
        expect(errorName(error)).toBe(BLOCKED_ERROR)
    })

    it('blocks a redirect that points to an internal host', async () => {
        ssrfGuard.install({ enabled: true, allowList: ['127.0.0.1/32'] })
        ssrfGuard.uninstall()
        ssrfGuard.install({ enabled: true, allowList: [], allowedLoopbackPorts: [portOf(redirector)] })
        expect(await fetchError(`http://127.0.0.1:${portOf(redirector)}/`)).toBe(BLOCKED_ERROR)
    })

    it('lets the internal host through when the guard is off', async () => {
        ssrfGuard.install({ enabled: false })
        const res = await fetch(`http://127.0.0.1:${portOf(target)}/`)
        expect(await res.text()).toBe('internal')
    })
})

async function fetchError(url: string): Promise<string> {
    const { error } = await settle(fetch(url))
    return errorName(isRecord(error) && 'cause' in error ? error.cause : error)
}

async function httpGetError(url: string): Promise<string> {
    const { error } = await settle(new Promise<void>((resolve, reject) => {
        const req = http.get(url, { timeout: REQUEST_TIMEOUT_MS }, () => resolve())
        req.on('error', reject)
        req.on('timeout', () => req.destroy(new Error('timeout')))
    }))
    return errorName(error)
}

async function settle(promise: Promise<unknown>): Promise<{ error: unknown }> {
    return promise.then(() => ({ error: null }), (error: unknown) => ({ error }))
}

function errorName(error: unknown): string {
    if (!isRecord(error)) {
        return 'none'
    }
    const message = typeof error['message'] === 'string' ? error['message'] : ''
    return message.includes(BLOCKED_MESSAGE) ? BLOCKED_ERROR : `${String(error['name'])}: ${message}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null
}

function listen(server: Server): Promise<void> {
    return new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
}

function close(server: Server): Promise<void> {
    return new Promise((resolve) => server.close(() => resolve()))
}

function portOf(server: Server): number {
    const address = server.address()
    if (address === null || typeof address === 'string') {
        throw new Error('server has no port')
    }
    const info: AddressInfo = address
    return info.port
}
