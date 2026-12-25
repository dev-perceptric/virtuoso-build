import { LanguageModelV4StreamPart, LanguageModelV4Usage } from '@ai-sdk/provider'

export const watchedStream = {
    watch({ stream, signal, onEnd }: WatchParams): ReadableStream<LanguageModelV4StreamPart> {
        const reader = stream.getReader()
        const seen: StreamedAnswer = { usage: null, outputBytes: 0 }
        const state = { hasEnded: false }
        const end = async (): Promise<void> => {
            if (state.hasEnded) {
                return
            }
            state.hasEnded = true
            signal?.removeEventListener('abort', endOnStop)
            await onEnd(seen)
        }
        const endOnStop = (): void => {
            end().catch(() => undefined)
        }
        signal?.addEventListener('abort', endOnStop)
        return new ReadableStream<LanguageModelV4StreamPart>({
            async pull(controller) {
                try {
                    const { done, value } = await reader.read()
                    if (done) {
                        await end()
                        controller.close()
                        return
                    }
                    if (value.type === 'finish') {
                        seen.usage = value.usage
                    }
                    else if (value.type === 'text-delta' || value.type === 'reasoning-delta' || value.type === 'tool-input-delta') {
                        seen.outputBytes += Buffer.byteLength(value.delta)
                    }
                    controller.enqueue(value)
                }
                catch (error) {
                    await end()
                    controller.error(error)
                }
            },
            async cancel(reason) {
                await end()
                await reader.cancel(reason)
            },
        })
    },
}

export type StreamedAnswer = {
    usage: LanguageModelV4Usage | null
    outputBytes: number
}

type WatchParams = {
    stream: ReadableStream<LanguageModelV4StreamPart>
    signal: AbortSignal | undefined
    onEnd: (seen: StreamedAnswer) => Promise<void>
}
