import { isNil } from '@activepieces/core-utils'
import { DomUtils, parseDocument } from 'htmlparser2'

export const htmlText = {
    read(html: string): HtmlPage {
        const document = parseDocument(html)
        const title = titleOf(document)
        const links = DomUtils.findAll((element) => element.name === 'a' && !isNil(element.attribs['href']), document.children)
            .filter((element) => !(element.attribs['rel'] ?? '').includes('nofollow'))
            .map((element) => element.attribs['href'] ?? '')
        const base = DomUtils.findOne((element) => element.name === 'base', document.children)?.attribs['href']
        const main = DomUtils.findAll((element) => MAIN_TAGS.includes(element.name) || element.attribs['role'] === 'main', document.children)
        const mainText = tidy(main.filter((element) => !hasAncestorIn({ element, elements: main })).map((element) => render(element)).join('\n\n'))
        const text = mainText.length >= ENOUGH_TEXT ? mainText : tidy(render(document))
        return { title, text, links, base: base ?? null }
    },
}

function titleOf(document: HtmlDocument): string {
    const nodes = document.children
    const title = DomUtils.findOne((element) => element.name === 'title', nodes)
    const heading = DomUtils.findOne((element) => element.name === 'h1', nodes)
    return [title, heading].map((element) => isNil(element) ? '' : oneLine(DomUtils.textContent(element))).find((text) => text.length > 0) ?? ''
}

function render(node: HtmlNode): string {
    if (DomUtils.isText(node)) {
        return node.data.replace(/\s+/g, ' ')
    }
    if (!DomUtils.isTag(node)) {
        return 'children' in node ? renderAll(node.children) : ''
    }
    if (SKIPPED_TAGS.has(node.name) || isHidden(node.attribs)) {
        return ''
    }
    const inner = node.name === 'pre' ? DomUtils.textContent(node) : renderAll(node.children)
    const level = /^h([1-6])$/.exec(node.name)?.[1]
    if (!isNil(level)) {
        const heading = oneLine(inner)
        return heading.length === 0 ? '' : `\n\n${'#'.repeat(Number(level))} ${heading}\n\n`
    }
    if (node.name === 'br') {
        return '\n'
    }
    if (node.name === 'li') {
        return `\n- ${inner.trim()}`
    }
    if (node.name === 'td' || node.name === 'th') {
        return `${oneLine(inner)} | `
    }
    if (node.name === 'tr') {
        return `\n${inner.trim().replace(/\|$/, '').trim()}`
    }
    return BLOCK_TAGS.has(node.name) ? `\n\n${inner}\n\n` : inner
}

function renderAll(nodes: HtmlNode[]): string {
    return nodes.map((node) => render(node)).join('')
}

function isHidden(attributes: Record<string, string>): boolean {
    return 'hidden' in attributes || attributes['aria-hidden'] === 'true' || /display\s*:\s*none/i.test(attributes['style'] ?? '')
}

function hasAncestorIn({ element, elements }: { element: HtmlNode, elements: HtmlNode[] }): boolean {
    let parent = element.parent
    while (!isNil(parent)) {
        const current = parent
        if (elements.some((candidate) => candidate === current)) {
            return true
        }
        parent = parent.parent
    }
    return false
}

function oneLine(text: string): string {
    return text.replace(/\s+/g, ' ').trim()
}

function tidy(text: string): string {
    return text.split('\n').map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

const ENOUGH_TEXT = 200
const MAIN_TAGS = ['main', 'article']
const SKIPPED_TAGS = new Set(['script', 'style', 'noscript', 'template', 'svg', 'iframe', 'nav', 'footer', 'form', 'button', 'select', 'object', 'canvas', 'head', 'title', 'dialog'])
const BLOCK_TAGS = new Set(['p', 'div', 'section', 'article', 'main', 'header', 'aside', 'ul', 'ol', 'dl', 'dt', 'dd', 'table', 'blockquote', 'pre', 'figure', 'figcaption', 'details', 'summary', 'address', 'hr'])

type HtmlDocument = ReturnType<typeof parseDocument>
type HtmlNode = HtmlDocument | HtmlDocument['children'][number]

type HtmlPage = {
    title: string
    text: string
    links: string[]
    base: string | null
}
