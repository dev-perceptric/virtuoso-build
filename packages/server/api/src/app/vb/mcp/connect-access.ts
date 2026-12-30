const CONNECT_PATH = 'mcp/connect'
const CONNECT_SCOPE = 'mcp:connect'

export const connectAccess = {
    path: CONNECT_PATH,
    limitScopes({ scopes, resource }: { scopes: string[], resource: string | null }): string[] {
        const others = scopes.filter((scope) => scope !== CONNECT_SCOPE)
        const isConnect = resource?.replace(/\/+$/, '').endsWith(`/${CONNECT_PATH}`) ?? false
        return isConnect ? [...others, CONNECT_SCOPE] : others
    },
    isLimited(scopes: string[] | undefined): boolean {
        return scopes?.includes(CONNECT_SCOPE) ?? false
    },
}
