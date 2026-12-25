import { isNil } from '@activepieces/core-utils'

export const robots = {
    parse(text: string): RobotsRules {
        const groups: Group[] = []
        const sitemaps: string[] = []
        let current: Group | null = null
        let lastWasAgent = false
        for (const line of text.slice(0, MAX_LENGTH).split(/\r?\n/)) {
            const match = /^\s*([a-z-]+)\s*:\s*(.*?)\s*(?:#.*)?$/i.exec(line)
            if (isNil(match)) {
                continue
            }
            const field = match[1].toLowerCase()
            const value = match[2]
            if (field === 'sitemap') {
                sitemaps.push(value)
                continue
            }
            if (field === 'user-agent') {
                if (!lastWasAgent || isNil(current)) {
                    current = { agents: [], rules: [], delaySeconds: 0 }
                    groups.push(current)
                }
                current.agents.push(value.toLowerCase())
                lastWasAgent = true
                continue
            }
            lastWasAgent = false
            if (isNil(current)) {
                continue
            }
            if ((field === 'allow' || field === 'disallow') && value.length > 0) {
                current.rules.push({ allow: field === 'allow', path: value })
            }
            if (field === 'crawl-delay' && Number.isFinite(Number(value))) {
                current.delaySeconds = Math.max(0, Number(value))
            }
        }
        const own = groups.filter((group) => group.agents.some((agent) => agent !== '*' && agent.length > 0 && READER_NAME.toLowerCase().includes(agent)))
        const used = own.length > 0 ? own : groups.filter((group) => group.agents.includes('*'))
        return {
            sitemaps,
            rules: used.flatMap((group) => group.rules),
            delaySeconds: Math.max(0, ...used.map((group) => group.delaySeconds)),
        }
    },
    allows({ rules, url }: { rules: RobotsRules, url: URL }): boolean {
        const path = `${url.pathname}${url.search}`
        const matches = rules.rules.filter((rule) => pathMatches({ pattern: rule.path, path }))
        const longest = Math.max(0, ...matches.map((rule) => rule.path.length))
        const strongest = matches.filter((rule) => rule.path.length === longest)
        return strongest.length === 0 || strongest.some((rule) => rule.allow)
    },
}

function pathMatches({ pattern, path }: { pattern: string, path: string }): boolean {
    const toEnd = pattern.endsWith('$')
    const parts = (toEnd ? pattern.slice(0, -1) : pattern).split('*')
    let position = 0
    for (const [index, part] of parts.entries()) {
        const isLast = index === parts.length - 1
        if (index === 0) {
            if (!path.startsWith(part)) {
                return false
            }
            position = part.length
            if (isLast) {
                return !toEnd || path.length === position
            }
            continue
        }
        if (isLast && toEnd) {
            return path.length - part.length >= position && path.endsWith(part)
        }
        const found = path.indexOf(part, position)
        if (found === -1) {
            return false
        }
        position = found + part.length
    }
    return true
}

const MAX_LENGTH = 500_000

export const READER_NAME = 'VirtuosoBuildBot'

export type RobotsRules = {
    sitemaps: string[]
    rules: { allow: boolean, path: string }[]
    delaySeconds: number
}

type Group = {
    agents: string[]
    rules: RobotsRules['rules']
    delaySeconds: number
}
