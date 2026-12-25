import { isNil } from '@activepieces/core-utils'
import { LibraryCitation } from '../library/library-types'

export const vbChatCitations = {
    book(): CitationBook {
        const cited = new Map<string, LibraryCitation>()
        return {
            numberOf({ key, ...citation }) {
                const known = cited.get(key)
                if (!isNil(known)) {
                    return known.number
                }
                const number = cited.size + 1
                cited.set(key, { number, ...citation })
                return number
            },
            citationsIn(text) {
                const used = new Set([...text.matchAll(CITATION)].flatMap((match) => match[1].split(',').map(Number)))
                return [...cited.values()].filter((citation) => used.has(citation.number))
            },
        }
    },
    withoutNumbers(text: string): string {
        return text.replace(CITATION, '').replace(/ +([.,;:!?])/g, '$1')
    },
}

const CITATION = /\s?\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\](?!\()/g

export type CitationBook = {
    numberOf: (citation: Omit<LibraryCitation, 'number'> & { key: string }) => number
    citationsIn: (text: string) => LibraryCitation[]
}
