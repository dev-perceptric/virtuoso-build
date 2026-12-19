import { useSyncExternalStore } from 'react';

import { vbEntryWorkspace } from './entry-workspace';
import { createVbTokenStore, VbTokenStore } from './token-store';

let tokenStore: VbTokenStore | null = null;
let session: VbSession | null = null;
const listeners = new Set<() => void>();

export const vbAuth = {
  enabled(): boolean {
    return tokenStore !== null;
  },
  store(): VbTokenStore | null {
    return tokenStore;
  },
  session(): VbSession | null {
    return session;
  },
  async bootstrap({ apiUrl }: { apiUrl: string }): Promise<void> {
    const webUrl = await readVbWebUrl({ apiUrl });
    if (webUrl === null) {
      return;
    }
    tokenStore = createVbTokenStore({
      webUrl,
      fetchFn: (url, init) => fetch(url, init),
      now: () => Date.now(),
      navigate: (url) => window.location.assign(url),
      currentUrl: () => window.location.href,
      schedule: (fn, delayMs) => {
        const timer = window.setTimeout(fn, delayMs);
        return () => window.clearTimeout(timer);
      },
    });
    await openEntryWorkspace(tokenStore);
    const token = await tokenStore.getToken();
    const response = await fetch(`${apiUrl}/v1/vb/session`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      window.location.assign(tokenStore.loginUrl());
      throw new Error(`VirtuosoBuild session failed: ${response.status}`);
    }
    session = await response.json();
    listeners.forEach((listener) => listener());
  },
};

export function useVbSession(): VbSession | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => session,
  );
}

async function openEntryWorkspace(store: VbTokenStore): Promise<void> {
  const workspaceId = vbEntryWorkspace.read(window.location.href);
  if (workspaceId === null) {
    return;
  }
  await store.switchWorkspace(workspaceId).catch(() => undefined);
  window.history.replaceState(
    window.history.state,
    '',
    vbEntryWorkspace.strip(window.location.href),
  );
}

async function readVbWebUrl({
  apiUrl,
}: {
  apiUrl: string;
}): Promise<string | null> {
  const response = await fetch(`${apiUrl}/v1/flags`);
  if (!response.ok) {
    return null;
  }
  const flags: Record<string, unknown> = await response.json();
  const value = flags[VB_WEB_URL_FLAG];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

const VB_WEB_URL_FLAG = 'VB_WEB_URL';

export type VbSession = {
  userId: string;
  platformId: string;
  projectId: string | null;
  permissions: string[];
};
