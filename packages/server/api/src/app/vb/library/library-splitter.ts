import { createHash } from 'node:crypto'
import { isNil } from '@activepieces/core-utils'

export const librarySplitter = {
    split({ title, text }: { title: string, text: string }): LibraryPieceText[] {
        const pieces: LibraryPieceText[] = []
        const trail: string[] = []
        let waiting: string[] = []
        const flush = (): void => {
            const content = waiting.join('\n\n').trim()
            waiting = []
            if (content.length > 0) {
                const heading = [title, ...trail.filter((part) => !isNil(part) && part !== title)].join(' > ').slice(0, MAX_HEADING)
                pieces.push({ heading, content, hash: librarySplitter.hash(`${heading}\n${content}`) })
            }
        }
        for (const block of blocksOf(text)) {
            const match = HEADING.exec(block)
            if (!isNil(match)) {
                flush()
                trail.length = Math.min(trail.length, match[1].length - 1)
                trail[match[1].length - 1] = match[2].trim()
                continue
            }
            const size = waiting.reduce((total, part) => total + part.length + 2, 0)
            if (size > 0 && size + block.length > PIECE_LENGTH) {
                flush()
            }
            waiting.push(block)
        }
        flush()
        return pieces
    },
    hash(text: string): string {
        return createHash('sha256').update(text).digest('hex')
    },
}

function blocksOf(text: string): string[] {
    return text.replace(/\r\n?/g, '\n')
        .replace(/^(#{1,6} .+)$/gm, '\n\n$1\n\n')
        .split(/\n\s*\n/)
        .map((block) => block.trim())
        .filter((block) => block.length > 0)
        .flatMap((block) => block.length <= PIECE_LENGTH ? [block] : cutLong(block))
}

function cutLong(block: string): string[] {
    const parts: string[] = []
    let rest = block
    while (rest.length > PIECE_LENGTH) {
        const slice = rest.slice(0, PIECE_LENGTH)
        const cut = CUT_PLACES.map((place) => lastMatchEnd({ text: slice, place })).find((end) => end > PIECE_LENGTH / 2) ?? PIECE_LENGTH
        parts.push(rest.slice(0, cut).trim())
        rest = rest.slice(cut)
    }
    parts.push(rest.trim())
    return parts.filter((part) => part.length > 0)
}

function lastMatchEnd({ text, place }: { text: string, place: RegExp }): number {
    return [...text.matchAll(place)].reduce((_, match) => match.index + match[0].length, 0)
}

const PIECE_LENGTH = 1800
const MAX_HEADING = 400
const HEADING = /^(#{1,6}) (.+)$/
const CUT_PLACES = [/\n/g, /[.!?。！？]\s*/g, /\s/g]

export type LibraryPieceText = {
    heading: string
    content: string
    hash: string
}
