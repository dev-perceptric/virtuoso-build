const axiosMock = vi.hoisted(() => vi.fn());
const store = vi.hoisted(() => ({
  getToken: vi.fn(),
  invalidate: vi.fn(),
  loginUrl: vi.fn(() => 'https://virtuosobuild.test/login?next=x'),
}));

vi.mock('axios', async (importOriginal) => {
  const actual = await importOriginal<typeof import('axios')>();
  return { ...actual, default: axiosMock };
});
vi.mock('@/vb/auth/use-vb-session', () => ({
  vbAuth: { store: () => store, enabled: () => true, session: () => null },
}));
vi.mock('@/lib/authentication-session', () => ({
  authenticationSession: { getToken: () => null, logOut: vi.fn() },
}));
vi.mock('@/lib/editor-session', () => ({
  editorSession: { getId: () => 'editor-1' },
}));

import { AxiosError, AxiosHeaders } from 'axios';

import { api } from '@/lib/api';

function invalidBearerError(): AxiosError {
  return new AxiosError('Unauthorized', '401', undefined, undefined, {
    status: 401,
    statusText: 'Unauthorized',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { code: 'INVALID_BEARER_TOKEN' },
  });
}

describe('api client in VirtuosoBuild mode', () => {
  beforeEach(() => {
    axiosMock.mockReset();
    store.getToken.mockReset();
    store.invalidate.mockReset();
    vi.stubGlobal('window', { location: { origin: '', assign: vi.fn() } });
  });

  it('sends the VirtuosoBuild token as a bearer token', async () => {
    store.getToken.mockResolvedValue('vb-token');
    axiosMock.mockResolvedValue({ data: { ok: true } });
    await api.get('/v1/flows');
    expect(axiosMock).toHaveBeenCalledWith(
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer vb-token' }),
      }),
    );
  });

  it('fetches a fresh token once after a 401, then retries', async () => {
    store.getToken
      .mockResolvedValueOnce('old-token')
      .mockResolvedValueOnce('new-token');
    axiosMock
      .mockRejectedValueOnce(invalidBearerError())
      .mockResolvedValueOnce({ data: { ok: true } });
    await expect(api.get('/v1/flows')).resolves.toEqual({ ok: true });
    expect(store.invalidate).toHaveBeenCalledTimes(1);
    expect(axiosMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer new-token' }),
      }),
    );
  });

  it('sends the person to sign in when the fresh token is refused too', async () => {
    store.getToken.mockResolvedValue('token');
    axiosMock.mockRejectedValue(invalidBearerError());
    await expect(api.get('/v1/flows')).rejects.toBeInstanceOf(AxiosError);
    expect(axiosMock).toHaveBeenCalledTimes(2);
    expect(window.location.assign).toHaveBeenCalledWith(
      'https://virtuosobuild.test/login?next=x',
    );
  });
});
