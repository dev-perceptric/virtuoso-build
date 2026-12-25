import { createRequire } from 'module'
import { pathToFileURL } from 'url'
import { Worker } from 'worker_threads'
import { isNil } from '@activepieces/core-utils'
import { z } from 'zod'
import { LibraryFileKind } from './file-reader'
import { htmlText } from './html-text'

const packages = createRequire(__filename)

export const fileThread = {
    async read({ kind, data }: { kind: LibraryFileKind, data: Buffer }): Promise<string> {
        if (kind === 'text') {
            return data.toString('utf-8')
        }
        const output = await runThread({ kind, data, library: pathToFileURL(packages.resolve(LIBRARIES[kind])).href, maxLength: MAX_OUTPUT_LENGTH })
        return kind === 'word' ? htmlText.read(output).text : output
    },
}

function runThread(input: ThreadInput): Promise<string> {
    return new Promise((resolve, reject) => {
        const thread = new Worker(THREAD_CODE, { eval: true, workerData: input, execArgv: [], env: {}, resourceLimits: { maxOldGenerationSizeMb: MAX_MEMORY_MB } })
        const timer = setTimeout(() => finish(new Error('The file took too long to read')), MAX_TIME_MS)
        const finish = (error: Error | null, text?: string): void => {
            clearTimeout(timer)
            thread.terminate().catch(() => undefined)
            if (isNil(error) && !isNil(text)) {
                resolve(text)
                return
            }
            reject(error ?? new Error('The file could not be read'))
        }
        thread.once('message', (message: unknown) => {
            const answer = ThreadAnswer.safeParse(message)
            finish(answer.success ? null : new Error('The file could not be read'), answer.data?.text)
        })
        thread.once('error', (error) => finish(error))
        thread.once('exit', () => finish(new Error('The file could not be read')))
    })
}

const ThreadAnswer = z.object({ text: z.string() })
const MAX_TIME_MS = 30_000
const MAX_MEMORY_MB = 512
const MAX_OUTPUT_LENGTH = 5_000_000
const LIBRARIES: Record<Exclude<LibraryFileKind, 'text'>, string> = { pdf: 'unpdf', word: 'mammoth' }
const THREAD_CODE = `
const { parentPort, workerData } = require('node:worker_threads')
const { kind, data, library, maxLength } = workerData
const readers = {
    async pdf(loaded) {
        const { text } = await loaded.extractText(await loaded.getDocumentProxy(new Uint8Array(data)), { mergePages: false })
        return text.map((page, index) => page.trim().length === 0 ? '' : '# Page ' + (index + 1) + '\\n\\n' + page.trim()).filter((page) => page.length > 0).join('\\n\\n')
    },
    async word(loaded) {
        const mammoth = loaded.default ?? loaded
        const { value } = await mammoth.convertToHtml({ buffer: Buffer.from(data) }, { convertImage: mammoth.images.imgElement(async () => ({ src: '' })) })
        return value
    },
}
import(library).then((loaded) => readers[kind](loaded)).then((text) => parentPort.postMessage({ text: text.slice(0, maxLength) })).catch((error) => { throw error })
`

type ThreadInput = {
    kind: Exclude<LibraryFileKind, 'text'>
    data: Buffer
    library: string
    maxLength: number
}
