import { isNil } from '@activepieces/core-utils'
import { htmlText } from './html-text'

export const fileReader = {
    kindOf(fileName: string): LibraryFileKind | null {
        const ending = /\.([a-z0-9]+)$/i.exec(fileName)?.[1]?.toLowerCase()
        return isNil(ending) ? null : FILE_KINDS[ending] ?? null
    },
    looksRight({ kind, data }: { kind: LibraryFileKind, data: Buffer }): boolean {
        switch (kind) {
            case 'pdf':
                return data.subarray(0, 1024).includes('%PDF-')
            case 'word':
                return data.subarray(0, 2).toString('latin1') === 'PK'
            case 'text':
                return !data.subarray(0, 8000).includes(0)
        }
    },
    async read({ kind, data }: { kind: LibraryFileKind, data: Buffer }): Promise<string> {
        switch (kind) {
            case 'pdf': {
                const { extractText, getDocumentProxy } = await import('unpdf')
                const { text } = await extractText(await getDocumentProxy(new Uint8Array(data)), { mergePages: false })
                return text.map((page, index) => page.trim().length === 0 ? '' : `# Page ${index + 1}\n\n${page.trim()}`).filter((page) => page.length > 0).join('\n\n')
            }
            case 'word': {
                const mammoth = await import('mammoth')
                const { value } = await mammoth.convertToHtml({ buffer: data }, { convertImage: mammoth.images.imgElement(async () => ({ src: '' })) })
                return htmlText.read(value).text
            }
            case 'text':
                return data.toString('utf-8')
        }
    },
}

const FILE_KINDS: Record<string, LibraryFileKind> = {
    pdf: 'pdf',
    docx: 'word',
    txt: 'text',
    md: 'text',
    markdown: 'text',
}

export type LibraryFileKind = 'pdf' | 'word' | 'text'
