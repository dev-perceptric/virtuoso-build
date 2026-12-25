export const returnedRows = {
    count(result: unknown): number {
        if (!Array.isArray(result)) {
            return 0
        }
        const rows: unknown = result[0]
        return Array.isArray(rows) ? rows.length : result.length
    },
    ids(result: unknown): string[] {
        if (!Array.isArray(result)) {
            return []
        }
        const first: unknown = result[0]
        const rows: unknown[] = Array.isArray(first) ? first : result
        return rows.flatMap((row) => typeof row === 'object' && row !== null && 'id' in row && typeof row.id === 'string' ? [row.id] : [])
    },
}
