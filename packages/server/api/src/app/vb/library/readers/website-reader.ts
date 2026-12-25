import { isNil, tryCatch } from '@activepieces/core-utils'
import { htmlText } from './html-text'
import { FetchProblem, pageFetcher } from './page-fetcher'
import { robots, RobotsRules } from './robots'

export const websiteReader = {
    async *read({ address, limit, pauseMs = PAUSE_MS }: ReadParams): AsyncGenerator<WebsiteEvent> {
        const asked = pageFetcher.urlOf({ address })
        if (isNil(asked)) {
            yield { type: 'stopped', reason: 'unreachable' }
            return
        }
        const first = await pageFetcher.get({ url: asked, accept: isPage })
        if (!first.ok) {
            yield { type: 'stopped', reason: first.reason }
            return
        }
        const site = siteOf(first.url)
        const section = siteOf(asked) === site ? sectionOf(asked) : sectionOf(first.url)
        const rules = await rulesOf(first.url)
        if (!robots.allows({ rules, url: first.url })) {
            yield { type: 'stopped', reason: 'blocked_by_site' }
            return
        }
        const belongs = (url: URL): boolean => siteOf(url) === site && isInside({ url, section }) && isWorthReading(url) && robots.allows({ rules, url })
        const known = new Set<string>()
        const waiting: URL[] = []
        const add = (url: URL | null): void => {
            if (isNil(url) || known.size >= MAX_KNOWN || known.has(keyOf(url)) || !belongs(url)) {
                return
            }
            known.add(keyOf(url))
            waiting.push(url)
        }
        add(first.url)
        const listed = await sitemapUrls({ start: first.url, rules, site })
        listed.sort((a, b) => depthOf(a) - depthOf(b)).forEach(add)
        const read = new Set<string>()
        const pause = Math.min(Math.max(pauseMs, rules.delaySeconds * 1000), MAX_PAUSE_MS)
        for (let index = 0; index < waiting.length && read.size < limit; index++) {
            const url = waiting[index]
            const isFirst = keyOf(url) === keyOf(first.url)
            if (!isFirst) {
                await new Promise((resolve) => setTimeout(resolve, pause))
            }
            const page = isFirst ? first : await pageFetcher.get({ url, accept: isPage })
            if (!page.ok) {
                yield { type: 'missed', url: addressOf(url), gone: page.reason !== 'unreachable', found: known.size }
                continue
            }
            const key = keyOf(page.url)
            if (read.has(key) || (!isFirst && !belongs(page.url))) {
                continue
            }
            known.add(key)
            read.add(key)
            const isHtml = /html/i.test(page.contentType)
            const { data: content } = await tryCatch(async () => isHtml ? htmlText.read(page.text) : { title: '', text: page.text, links: [], base: null })
            if (isNil(content)) {
                yield { type: 'missed', url: addressOf(page.url), gone: false, found: known.size }
                continue
            }
            const base = isNil(content.base) ? page.url : pageFetcher.urlOf({ address: content.base, base: page.url }) ?? page.url
            content.links.forEach((link) => add(cleaned(pageFetcher.urlOf({ address: link, base }))))
            yield {
                type: 'page',
                url: addressOf(page.url),
                title: content.title.length > 0 ? content.title : page.url.pathname,
                text: content.text,
                found: known.size,
            }
        }
    },
}

async function rulesOf(start: URL): Promise<RobotsRules> {
    const page = await pageFetcher.get({ url: new URL('/robots.txt', start), accept: (type) => !/html/i.test(type) })
    return robots.parse(page.ok ? page.text : '')
}

async function sitemapUrls({ start, rules, site }: { start: URL, rules: RobotsRules, site: string }): Promise<URL[]> {
    const addresses = rules.sitemaps.length > 0 ? rules.sitemaps : ['/sitemap.xml']
    const waiting = addresses.flatMap((address) => pageFetcher.urlOf({ address, base: start }) ?? [])
    const seen = new Set<string>()
    const found: URL[] = []
    while (waiting.length > 0 && seen.size < MAX_SITEMAPS && found.length < MAX_KNOWN) {
        const next = waiting.shift()
        if (isNil(next) || seen.has(next.toString()) || siteOf(next) !== site) {
            continue
        }
        seen.add(next.toString())
        const page = await pageFetcher.get({ url: next, accept: () => true })
        if (!page.ok) {
            continue
        }
        const urls = [...page.text.matchAll(LOCATION)].flatMap((match) => cleaned(pageFetcher.urlOf({ address: match[1].replace(/&amp;/g, '&'), base: next })) ?? [])
        if (/<sitemapindex/i.test(page.text)) {
            waiting.push(...urls)
        }
        else {
            found.push(...urls)
        }
    }
    return found
}

function isPage(contentType: string): boolean {
    return contentType.length === 0 || /html|text\/plain|text\/markdown/i.test(contentType)
}

function isWorthReading(url: URL): boolean {
    return !FILE_ENDINGS.test(url.pathname) && [...url.searchParams.keys()].length <= MAX_QUERY_PARTS
}

function cleaned(url: URL | null): URL | null {
    if (isNil(url)) {
        return null
    }
    url.hash = ''
    ;[...url.searchParams.keys()].filter((name) => TRACKING_PARTS.test(name)).forEach((name) => url.searchParams.delete(name))
    return url
}

function siteOf(url: URL): string {
    return `${url.hostname.toLowerCase().replace(/^www\./, '')}:${url.port}`
}

function sectionOf(url: URL): string {
    const { pathname } = url
    const folder = /\.[a-z0-9]+$/i.test(pathname) ? pathname.slice(0, pathname.lastIndexOf('/')) : pathname
    return folder.replace(/\/+$/, '')
}

function isInside({ url, section }: { url: URL, section: string }): boolean {
    return url.pathname === section || url.pathname.startsWith(`${section}/`)
}

function keyOf(url: URL): string {
    return `${siteOf(url)}${url.pathname.replace(/\/+$/, '')}${url.search}`
}

function addressOf(url: URL): string {
    return url.toString().split('#')[0]
}

function depthOf(url: URL): number {
    return url.pathname.split('/').filter((part) => part.length > 0).length
}

const LOCATION = /<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?\s*<\/loc>/gi
const FILE_ENDINGS = /\.(?:jpe?g|png|gif|webp|avif|svg|ico|css|js|mjs|json|xml|rss|atom|pdf|docx?|xlsx?|pptx?|zip|gz|rar|7z|tar|mp[34]|m4[av]|mov|avi|webm|wav|ogg|woff2?|ttf|eot|exe|dmg|apk|ics|csv)$/i
const TRACKING_PARTS = /^(?:utm_|gclid$|fbclid$|msclkid$|mc_[ce]id$|ref$)/i
const MAX_QUERY_PARTS = 2
const MAX_KNOWN = 5000
const MAX_SITEMAPS = 20
const PAUSE_MS = 200
const MAX_PAUSE_MS = 5000

type ReadParams = {
    address: string
    limit: number
    pauseMs?: number
}

export type WebsiteEvent =
    | { type: 'page', url: string, title: string, text: string, found: number }
    | { type: 'missed', url: string, gone: boolean, found: number }
    | { type: 'stopped', reason: FetchProblem | 'blocked_by_site' }
