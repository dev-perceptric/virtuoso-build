export const vbEntryWorkspace = {
  read(url: string): string | null {
    const value = new URL(url).searchParams.get(PARAM);
    return value !== null && value.length > 0 ? value : null;
  },
  strip(url: string): string {
    const parsed = new URL(url);
    parsed.searchParams.delete(PARAM);
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  },
};

const PARAM = 'workspace';
