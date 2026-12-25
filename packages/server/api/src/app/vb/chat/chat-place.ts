export const vbChatPlace = {
    APP: { type: 'app', isPrivate: true } satisfies ChatPlace,
    loginUser({ place, userId }: { place: ChatPlace, userId: string }): string | null {
        return place.isPrivate ? userId : null
    },
}

export type ChatPlace =
    | { type: 'app', isPrivate: true }
    | { type: 'slack', isPrivate: boolean, threadId: string }
