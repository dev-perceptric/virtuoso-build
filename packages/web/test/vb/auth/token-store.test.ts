import { createVbTokenStore, VbNoAccessError } from '@/vb/auth/token-store';

const WEB_URL = 'https://virtuosobuild.test';
const NOW = Date.parse('2026-12-19T10:00:00Z');
const TEN_MINUTES_MS = 600_000;

function tokenResponse(token: string): Response {
  return new Response(
    JSON.stringify({
      token,
      expiresAt: new Date(NOW + TEN_MINUTES_MS).toISOString(),
    }),
    { status: 200 },
  );
}

function setup(fetchFn: (url: string, init: RequestInit) => Promise<Response>) {
  const navigate = vi.fn();
  let clock = NOW;
  const store = createVbTokenStore({
    webUrl: `${WEB_URL}/`,
    fetchFn,
    now: () => clock,
    navigate,
    currentUrl: () => 'https://automations.virtuosobuild.test/flows?x=1',
    schedule: () => () => undefined,
  });
  return {
    store,
    navigate,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

describe('vb token store', () => {
  it('stops with a no-access error when VirtuosoBuild answers 403', async () => {
    const fetchFn = vi.fn(async () => new Response('{}', { status: 403 }));
    const { store, navigate } = setup(fetchFn);
    await expect(store.getToken()).rejects.toBeInstanceOf(VbNoAccessError);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('fetches the token with the VirtuosoBuild cookie', async () => {
    const fetchFn = vi.fn(async () => tokenResponse('t1'));
    const { store } = setup(fetchFn);
    expect(await store.getToken()).toBe('t1');
    expect(fetchFn).toHaveBeenCalledWith(`${WEB_URL}/api/automations/token`, {
      credentials: 'include',
    });
  });

  it('makes one token request when two callers ask at once', async () => {
    const fetchFn = vi.fn(async () => tokenResponse('t1'));
    const { store } = setup(fetchFn);
    const [first, second] = await Promise.all([
      store.getToken(),
      store.getToken(),
    ]);
    expect([first, second]).toEqual(['t1', 't1']);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(store.current()).toBe('t1');
  });

  it('fetches a new token one minute before the old one expires', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(tokenResponse('t1'))
      .mockResolvedValueOnce(tokenResponse('t2'));
    const { store, advance } = setup(fetchFn);
    await store.getToken();
    advance(TEN_MINUTES_MS - 30_000);
    expect(await store.getToken()).toBe('t2');
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('sends a signed-out person to the VirtuosoBuild login with next set', async () => {
    const fetchFn = vi.fn(async () => new Response('{}', { status: 401 }));
    const { store, navigate } = setup(fetchFn);
    await expect(store.getToken()).rejects.toThrow('Signed out');
    expect(navigate).toHaveBeenCalledWith(
      `${WEB_URL}/login?next=${encodeURIComponent(
        'https://automations.virtuosobuild.test/flows?x=1',
      )}`,
    );
  });

  it('drops the cached token after a workspace switch', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(tokenResponse('t1'))
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
      .mockResolvedValueOnce(tokenResponse('t2'));
    const { store } = setup(fetchFn);
    await store.getToken();
    await store.switchWorkspace('ws_2');
    expect(fetchFn).toHaveBeenNthCalledWith(
      2,
      `${WEB_URL}/api/workspaces/switch`,
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        body: JSON.stringify({ workspaceId: 'ws_2' }),
      }),
    );
    expect(store.current()).toBeNull();
    expect(await store.getToken()).toBe('t2');
  });

  it('links back to the VirtuosoBuild dashboard with the current workspace', () => {
    const { store } = setup(vi.fn(async () => tokenResponse('t1')));
    expect(store.homeUrl('ws_abc')).toBe(`${WEB_URL}/?workspace=ws_abc`);
    expect(store.homeUrl()).toBe(`${WEB_URL}/`);
  });
});
