import { isNil } from '@activepieces/core-utils'
import { parseDocument } from 'htmlparser2'
import { htmlText } from '../readers/html-text'

export const confluenceText = {
    read(storage: string): string {
        const { children } = parseDocument(storage, { recognizeCDATA: true, recognizeSelfClosing: true })
        return htmlText.read(`<main>${render(children)}</main>`).text
    },
}

function render(nodes: StorageNode[]): string {
    return nodes.map((node) => renderOne(node)).join('')
}

function renderOne(node: StorageNode): string {
    if (node.type === 'text') {
        return escaped(node.data)
    }
    if (!('children' in node)) {
        return ''
    }
    if (!('name' in node)) {
        return render(node.children)
    }
    switch (node.name) {
        case 'ac:structured-macro':
        case 'ac:macro':
            return macro({ name: node.attribs['ac:name'] ?? '', nodes: node.children })
        case 'ac:plain-text-body':
            return `<pre>${render(node.children)}</pre>`
        case 'ac:plain-text-link-body':
        case 'ac:link-body':
            return render(node.children)
        case 'ac:rich-text-body':
        case 'ac:layout':
        case 'ac:layout-section':
        case 'ac:layout-cell':
            return `<div>${render(node.children)}</div>`
        case 'ac:task-list':
            return `<ul>${render(node.children)}</ul>`
        case 'ac:task-body':
            return render(node.children)
        case 'ac:link':
            return linkText(node.children)
        case 'ac:task':
            return `<li>${render(node.children)}</li>`
        case 'ac:task-status':
            return textIn(node.children).trim() === 'complete' ? '[x] ' : '[ ] '
        case 'time':
            return escaped(node.attribs['datetime'] ?? '')
        case 'a':
            return anchor({ url: node.attribs['href'] ?? '', inside: render(node.children) })
        default:
            return PLAIN_TAG.test(node.name) ? `<${node.name}>${render(node.children)}</${node.name}>` : ''
    }
}

function macro({ name, nodes }: { name: string, nodes: StorageNode[] }): string {
    if (SILENT_MACROS.has(name)) {
        return ''
    }
    const title = nodes.flatMap((node) => 'attribs' in node && node.name === 'ac:parameter' && node.attribs['ac:name'] === 'title' ? [textIn(node.children).trim()] : []).join(' ')
    const inside = render(nodes.filter((node) => !('name' in node) || node.name.endsWith('-body')))
    return name === 'status' ? `${escaped(title)} ` : `${title.length === 0 ? '' : `<p>${escaped(title)}</p>`}${inside}`
}

function linkText(nodes: StorageNode[]): string {
    const own = render(nodes.filter((node) => 'name' in node && node.name.endsWith('link-body')))
    if (own.trim().length > 0) {
        return own
    }
    const target = nodes.find((node) => 'name' in node && (node.name === 'ri:page' || node.name === 'ri:attachment'))
    return isNil(target) || !('attribs' in target) ? '' : escaped(target.attribs['ri:content-title'] ?? target.attribs['ri:filename'] ?? '')
}

function anchor({ url, inside }: { url: string, inside: string }): string {
    const isWorthKeeping = /^https?:\/\//i.test(url) && url.length <= MAX_LINK && !inside.includes(escaped(url))
    return isWorthKeeping ? `${inside} (${escaped(url)})` : inside
}

function textIn(nodes: StorageNode[]): string {
    return nodes.map((node) => node.type === 'text' ? node.data : 'children' in node ? textIn(node.children) : '').join('')
}

function escaped(text: string): string {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

const MAX_LINK = 300
const PLAIN_TAG = /^[a-z][a-z0-9]*$/
const SILENT_MACROS = new Set(['toc', 'children', 'pagetree', 'anchor', 'recently-updated', 'livesearch', 'contentbylabel', 'gallery'])

type StorageNode = ReturnType<typeof parseDocument>['children'][number]
