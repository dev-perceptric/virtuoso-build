import { isNil } from '@activepieces/core-utils'
import { z } from 'zod'
import { NotionDataSource, NotionPage } from './notion-api'

export const notionText = {
    read(markdown: string): { text: string, children: NotionChild[] } {
        const parts = markdown.split(CODE_BLOCK)
        const children = parts.flatMap((part, index) => index % 2 === 1 ? [] : childrenIn(part))
        const text = parts.map((part, index) => index % 2 === 1 ? part : plain(part)).join('')
        return { text: text.replace(/\n{3,}/g, '\n\n').trim(), children }
    },
    titleOf(page: NotionPage): string {
        const title = Object.values(page.properties).map((property) => TitleProperty.safeParse(property).data).find((property) => !isNil(property))
        return titleFrom(title?.title ?? [])
    },
    titleFrom,
    fieldsOf(page: NotionPage): string {
        return Object.entries(page.properties).flatMap(([name, property]) => {
            const value = valueOf(property)
            return value.length === 0 ? [] : [`${name}: ${value}`]
        }).join('\n')
    },
    tableText({ table, rowTitles }: { table: NotionDataSource, rowTitles: string[] }): string {
        const about = plainText(table.description)
        const columns = Object.keys(table.properties).join(', ')
        const rows = rowTitles.slice(0, MAX_ROW_TITLES).map((title) => `- ${title}`).join('\n')
        return [about, `Columns: ${columns}`, rows].filter((part) => part.length > 0).join('\n\n')
    },
}

function childrenIn(markdown: string): NotionChild[] {
    return [...markdown.matchAll(CHILD_TAG)].flatMap((match) => {
        const url = /\burl="([^"]+)"/.exec(match[2])?.[1]
        const id = isNil(url) ? null : idIn(url)
        return isNil(id) ? [] : [{ id, type: match[1] === 'page' ? 'page' as const : 'database' as const }]
    })
}

function idIn(url: string): string | null {
    const digits = LAST_ID.exec(url.split(/[?#]/)[0])?.[1]?.replace(/-/g, '').toLowerCase()
    return isNil(digits) ? null : digits.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
}

function plain(markdown: string): string {
    return markdown
        .replace(/\\</g, ESCAPED_TAG)
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/<a\b[^>]*\bhref="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_, url: string, text: string) => linkText({ text, url }))
        .replace(/(?<!\\)\[([^\]]+)\]\((\S+?)\)/g, (_, text: string, url: string) => linkText({ text, url }))
        .replace(/[ \t]*<(page|database)\b[^>]*>([\s\S]*?)<\/\1>/g, '- $2')
        .replace(/<h([1-6])\b[^>]*>/gi, (_, level: string) => `\n\n${'#'.repeat(Number(level))} `)
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/\s*<t[dh]\b[^>]*>\s*/gi, '')
        .replace(/\s*<\/t[dh]>\s*/gi, ' | ')
        .replace(/[ |]*<\/tr>/gi, '\n')
        .replace(/<li\b[^>]*>/gi, '\n- ')
        .replace(BLOCK_TAG, '\n\n')
        .replace(ANY_TAG, '')
        .replace(/\s*\{(?:color|toggle)="[^"]*"(?:\s+\w+="[^"]*")*\}/g, '')
        .replace(/(\*\*|__|~~)(?=\S)([\s\S]*?\S)\1/g, '$2')
        .replace(/\\([\\*~`$[\]{}|^_#>+.!()-])/g, '$1')
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&amp;/g, '&')
        .replaceAll(ESCAPED_TAG, '<')
        .replace(/^\t+(?=#)/gm, '')
        .replace(/\t/g, '  ')
        .replace(/[ \t]+$/gm, '')
}

function linkText({ text, url }: { text: string, url: string }): string {
    const isWorthKeeping = /^(?:https?:\/\/|mailto:)/i.test(url) && url.length <= MAX_LINK && !text.includes(url) && !/[?&]X-Amz-/i.test(url)
    return isWorthKeeping ? `${text} (${url.replace(/^mailto:/i, '')})` : text
}

function valueOf(property: unknown): string {
    const { data } = Property.safeParse(property)
    if (isNil(data)) {
        return ''
    }
    switch (data.type) {
        case 'rich_text':
            return plainText(data.rich_text)
        case 'number':
            return data.number?.toString() ?? ''
        case 'select':
            return data.select?.name ?? ''
        case 'status':
            return data.status?.name ?? ''
        case 'multi_select':
            return data.multi_select.map((option) => option.name).join(', ')
        case 'date':
            return dateText(data.date)
        case 'checkbox':
            return data.checkbox ? 'yes' : 'no'
        case 'url':
            return data.url ?? ''
        case 'email':
            return data.email ?? ''
        case 'phone_number':
            return data.phone_number ?? ''
        case 'people':
            return data.people.flatMap((person) => person.name ?? []).join(', ')
        case 'files':
            return data.files.map((file) => file.name).join(', ')
        case 'unique_id':
            return isNil(data.unique_id.number) ? '' : [data.unique_id.prefix, data.unique_id.number].filter((part) => !isNil(part)).join('-')
        case 'place':
            return data.place?.address ?? data.place?.name ?? ''
        case 'formula':
            return typeof data.formula.date === 'object' ? dateText(data.formula.date) : String(data.formula.string ?? data.formula.number ?? data.formula.boolean ?? '')
    }
}

function dateText(date: NotionDate | null): string {
    return isNil(date) ? '' : [date.start, date.end].filter((part) => !isNil(part)).join(' to ')
}

function titleFrom(title: RichText): string {
    const text = plainText(title).replace(/\s+/g, ' ').trim()
    return text.length === 0 ? 'Untitled' : text.slice(0, MAX_TITLE)
}

function plainText(text: RichText): string {
    return text.map((part) => part.plain_text).join('').trim()
}

const ESCAPED_TAG = '\u0001'
const MAX_LINK = 200
const MAX_TITLE = 300
const MAX_ROW_TITLES = 300
const CODE_BLOCK = /(^[ \t]*```[\s\S]*?^[ \t]*```[ \t]*$)/m
const CHILD_TAG = /(?<!\\)<(page|database)\b([^>]*)>/g
const LAST_ID = /([0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12})\/?$/i
const BLOCK_TAG = /<\/?(?:h[1-6]|p|div|ul|ol|li|table|tbody|thead|tr|quote|blockquote|callout|toggle|details|summary|columns?|synced[-_]block(?:[-_]reference)?|page|database|image|video|audio|file|pdf|embed|bookmark|equation|empty-block|table_of_contents|meeting-notes|transcript|notes)\b[^>]*>/gi
const ANY_TAG = /<\/?[a-z][a-z0-9_-]*(?:\s[^<>]*)?\/?>/gi

const RichText = z.array(z.object({ plain_text: z.string() }))
type RichText = z.infer<typeof RichText>
const TitleProperty = z.object({ type: z.literal('title'), title: RichText })
const Option = z.object({ name: z.string() })
const NotionDate = z.object({ start: z.string(), end: z.string().nullish() })
type NotionDate = z.infer<typeof NotionDate>
const Property = z.discriminatedUnion('type', [
    z.object({ type: z.literal('rich_text'), rich_text: RichText }),
    z.object({ type: z.literal('number'), number: z.number().nullable() }),
    z.object({ type: z.literal('select'), select: Option.nullable() }),
    z.object({ type: z.literal('status'), status: Option.nullable() }),
    z.object({ type: z.literal('multi_select'), multi_select: z.array(Option) }),
    z.object({ type: z.literal('date'), date: NotionDate.nullable() }),
    z.object({ type: z.literal('checkbox'), checkbox: z.boolean() }),
    z.object({ type: z.literal('url'), url: z.string().nullable() }),
    z.object({ type: z.literal('email'), email: z.string().nullable() }),
    z.object({ type: z.literal('phone_number'), phone_number: z.string().nullable() }),
    z.object({ type: z.literal('people'), people: z.array(z.object({ name: z.string().nullish() })) }),
    z.object({ type: z.literal('files'), files: z.array(z.object({ name: z.string() })) }),
    z.object({ type: z.literal('unique_id'), unique_id: z.object({ prefix: z.string().nullish(), number: z.number().nullable() }) }),
    z.object({ type: z.literal('place'), place: z.object({ name: z.string().nullish(), address: z.string().nullish() }).nullable() }),
    z.object({ type: z.literal('formula'), formula: z.object({ string: z.string().nullish(), number: z.number().nullish(), boolean: z.boolean().nullish(), date: NotionDate.nullish() }) }),
])

export type NotionChild = { id: string, type: 'page' | 'database' }
