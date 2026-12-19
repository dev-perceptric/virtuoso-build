import { z } from 'zod';

export function createVbTokenStore({
  webUrl,
  fetchFn,
  now,
  navigate,
  currentUrl,
  schedule,
}: VbTokenStoreDeps): VbTokenStore {
  const base = webUrl.replace(/\/$/, '');
  let cached: CachedToken | null = null;
  let inFlight: Promise<string> | null = null;
  let cancelRefresh: (() => void) | null = null;

  const loginUrl = (): string =>
    `${base}/login?next=${encodeURIComponent(currentUrl())}`;

  const isFresh = (token: CachedToken): boolean =>
    now() < token.expiresAtMs - REFRESH_BEFORE_EXPIRY_MS;

  const fetchToken = async (): Promise<string> => {
    const response = await fetchFn(`${base}/api/automations/token`, {
      credentials: 'include',
    });
    if (response.status === UNAUTHORIZED) {
      navigate(loginUrl());
      throw new VbSignedOutError();
    }
    if (response.status === FORBIDDEN) {
      throw new VbNoAccessError();
    }
    if (!response.ok) {
      throw new Error(`VirtuosoBuild token request failed: ${response.status}`);
    }
    const body = VbTokenResponse.parse(await response.json());
    cached = { token: body.token, expiresAtMs: Date.parse(body.expiresAt) };
    cancelRefresh?.();
    cancelRefresh = schedule(() => {
      cached = null;
      store.getToken().catch(() => undefined);
    }, Math.max(0, cached.expiresAtMs - REFRESH_BEFORE_EXPIRY_MS - now()));
    return body.token;
  };

  const store: VbTokenStore = {
    current() {
      return cached !== null && now() < cached.expiresAtMs
        ? cached.token
        : null;
    },
    async getToken() {
      if (cached !== null && isFresh(cached)) {
        return cached.token;
      }
      if (inFlight === null) {
        inFlight = fetchToken().finally(() => {
          inFlight = null;
        });
      }
      return inFlight;
    },
    invalidate() {
      cached = null;
    },
    loginUrl,
    logoutUrl() {
      return `${base}/logout`;
    },
    homeUrl(workspaceId?: string) {
      return workspaceId === undefined
        ? `${base}/`
        : `${base}/?${ENTRY_WORKSPACE_PARAM}=${encodeURIComponent(
            workspaceId,
          )}`;
    },
    membersUrl() {
      return `${base}/settings/members`;
    },
    async listWorkspaces() {
      const response = await fetchFn(`${base}/api/automations/workspaces`, {
        credentials: 'include',
      });
      if (response.status === UNAUTHORIZED) {
        navigate(loginUrl());
        throw new VbSignedOutError();
      }
      return VbWorkspaceList.parse(await response.json());
    },
    async switchWorkspace(workspaceId: string) {
      const response = await fetchFn(`${base}/api/workspaces/switch`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ workspaceId }),
      });
      if (!response.ok) {
        throw new Error(`Workspace switch failed: ${response.status}`);
      }
      cached = null;
      cancelRefresh?.();
    },
  };
  return store;
}

export class VbSignedOutError extends Error {
  constructor() {
    super('Signed out of VirtuosoBuild');
  }
}

export class VbNoAccessError extends Error {
  constructor() {
    super('No automations access in this workspace');
  }
}

const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const ENTRY_WORKSPACE_PARAM = 'workspace';
const REFRESH_BEFORE_EXPIRY_MS = 60_000;

const VbTokenResponse = z.object({
  token: z.string(),
  expiresAt: z.string(),
});

export const VbWorkspace = z.object({
  id: z.string(),
  name: z.string(),
  role: z.enum(['owner', 'editor']),
  agency: z.object({ id: z.string(), name: z.string() }).nullable(),
});
export type VbWorkspace = z.infer<typeof VbWorkspace>;

export const VbWorkspaceList = z.object({
  currentWorkspaceId: z.string(),
  workspaces: z.array(VbWorkspace),
});
export type VbWorkspaceList = z.infer<typeof VbWorkspaceList>;

export type VbTokenStore = {
  current: () => string | null;
  getToken: () => Promise<string>;
  invalidate: () => void;
  loginUrl: () => string;
  logoutUrl: () => string;
  homeUrl: (workspaceId?: string) => string;
  membersUrl: () => string;
  listWorkspaces: () => Promise<VbWorkspaceList>;
  switchWorkspace: (workspaceId: string) => Promise<void>;
};

export type VbTokenStoreDeps = {
  webUrl: string;
  fetchFn: (url: string, init: RequestInit) => Promise<Response>;
  now: () => number;
  navigate: (url: string) => void;
  currentUrl: () => string;
  schedule: (fn: () => void, delayMs: number) => () => void;
};

type CachedToken = {
  token: string;
  expiresAtMs: number;
};
