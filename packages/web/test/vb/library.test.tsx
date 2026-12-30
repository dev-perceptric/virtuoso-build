// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChatMessage } from '@/vb/chat/chat-api';
import { ChatSources } from '@/vb/chat/chat-sources';
import { LibrarySource } from '@/vb/library/library-api';
import { VbLibraryPage } from '@/vb/library/library-page';
import { libraryUtils } from '@/vb/library/library-utils';

const mocks = vi.hoisted(() => ({
  useStatus: vi.fn(),
  useSources: vi.fn(),
  useFind: vi.fn(),
  usePassage: vi.fn(),
  useNotionChoices: vi.fn(),
  useNotionConnection: vi.fn(),
  addNotion: vi.fn(),
  usePlaceChoices: vi.fn(),
  useConnection: vi.fn(),
  addConnected: vi.fn(),
  changeConnected: vi.fn(),
  openPopup: vi.fn(),
  checkAccess: vi.fn(),
}));

vi.mock('i18next', () => ({
  t: (key: string, values: Record<string, unknown> = {}) =>
    key.replace(/{(\w+)}/g, (_, name) => String(values[name])),
}));
vi.mock('@/vb/library/library-api', () => {
  const mutation = () => ({ mutate: vi.fn(), isPending: false, isError: false });
  return {
    vbLibraryHooks: {
      useStatus: mocks.useStatus,
      useSources: mocks.useSources,
      useFind: mocks.useFind,
      usePassage: mocks.usePassage,
      useDocuments: () => ({ data: [], isLoadingError: false }),
      useAddWebsite: mutation,
      useAddFiles: mutation,
      useNotionChoices: mocks.useNotionChoices,
      useNotionConnection: mocks.useNotionConnection,
      useConnectNotion: () => ({
        ...mutation(),
        mutate: (_code: string, options: { onSuccess: (login: { id: string }) => void }) => options.onSuccess({ id: 'login1' }),
      }),
      useAddNotion: () => ({ ...mutation(), error: null, mutate: mocks.addNotion }),
      useChangeNotion: () => ({ ...mutation(), error: null }),
      usePlaceChoices: mocks.usePlaceChoices,
      useConnection: mocks.useConnection,
      useConnect: () => ({
        ...mutation(),
        mutate: (_input: unknown, options: { onSuccess: (login: { id: string }) => void }) => options.onSuccess({ id: 'login2' }),
      }),
      useAddConnected: () => ({ ...mutation(), error: null, mutate: mocks.addConnected }),
      useChangeConnected: () => ({ ...mutation(), error: null, mutate: mocks.changeConnected }),
      useUpdate: mutation,
      useReadAgain: mutation,
      useRemove: mutation,
      useRemoveFile: mutation,
      useDownload: mutation,
    },
  };
});
vi.mock('@/hooks/authorization-hooks', () => ({
  useAuthorization: () => ({ checkAccess: mocks.checkAccess }),
  useIsPlatformPrivileged: () => true,
}));
vi.mock('@/hooks/flags-hooks', () => ({ flagsHooks: { useFlag: () => ({ data: 'https://vb.test/redirect' }) } }));
vi.mock('@/features/connections/utils/oauth2-utils', () => ({ oauth2Utils: { openOAuth2Popup: mocks.openPopup } }));
vi.mock('@/features/projects', () => ({
  projectCollectionUtils: {
    useCurrentProject: () => ({ project: { displayName: 'Sales' } }),
  },
  getProjectName: (project: { displayName: string }) => project.displayName,
}));

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

afterEach(cleanup);

beforeEach(() => {
  mocks.checkAccess.mockReturnValue(true);
  mocks.useStatus.mockReturnValue({ data: { enabled: true, findsMeaning: true } });
  mocks.useSources.mockReturnValue({ data: [source({})] });
  mocks.useFind.mockReturnValue({ data: undefined, isFetching: false });
  mocks.usePassage.mockReturnValue({ data: undefined });
});

describe('Knowledge page', () => {
  it('shows each source with who can search it and its state', () => {
    mocks.useSources.mockReturnValue({
      data: [
        source({ name: 'acme.test', status: 'reading', pagesFound: 50, pagesRead: 20 }),
        source({ name: 'Broken site', scope: 'company', status: 'failed', error: 'blocked_by_site' }),
      ],
    });
    show();
    expect(screen.getByText('Reading pages, 40%')).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40');
    expect(screen.getByText('Everyone in Sales')).toBeTruthy();
    expect(screen.getByText('Everyone in the company')).toBeTruthy();
    expect(screen.getByText(/asks readers like us to stay out/)).toBeTruthy();
  });

  it('starts with one clear step when there is nothing yet', () => {
    mocks.useSources.mockReturnValue({ data: [] });
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Add a source' }));
    expect(screen.getByRole('button', { name: /Website/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Files/ })).toBeTruthy();
  });

  it('does not offer adding to people who may only look', () => {
    mocks.checkAccess.mockReturnValue(false);
    show('/knowledge?add');
    expect(screen.queryByRole('button', { name: 'Add a source' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says there is no good match instead of showing a poor one', () => {
    mocks.useFind.mockImplementation((query: string) => ({ data: query ? [] : undefined, isFetching: false }));
    show();
    fireEvent.change(screen.getByLabelText('What to look for'), { target: { value: 'parking' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(screen.getByText(/No good match/)).toBeTruthy();
  });

  it('is an explanation, not an error, when it is turned off', () => {
    mocks.useStatus.mockReturnValue({ data: { enabled: false, findsMeaning: false } });
    show();
    expect(screen.getByText('Knowledge is not turned on yet')).toBeTruthy();
  });
});

describe('GitHub and Confluence', () => {
  const place = { groupId: '1', groupName: 'Acme', url: 'https://x.test', isPrivate: false };
  const places = [
    { ...place, id: 'r1', title: 'acme/docs' },
    { ...place, id: 'r2', title: 'acme/salaries', isPrivate: true },
  ];

  beforeEach(() => {
    mocks.addConnected.mockReset();
    mocks.changeConnected.mockReset();
    mocks.openPopup.mockReset();
    mocks.openPopup.mockResolvedValue({ code: 'code1' });
    mocks.useStatus.mockReturnValue({
      data: {
        enabled: true,
        findsMeaning: true,
        notion: null,
        github: { clientId: 'our-github', installAddress: 'https://github.com/apps/oak/installations/new', isLive: false },
        confluence: { clientId: 'our-atlassian', scope: 'read:page:confluence offline_access' },
      },
    });
    mocks.usePlaceChoices.mockReturnValue({ data: { accountName: 'ada', places, chosen: [], isCutOff: false }, refetch: vi.fn() });
    mocks.useConnection.mockReturnValue({ data: { kind: 'github', accountName: 'ada', connectedBy: 'Ada Oak', places: [places[0]] } });
  });

  it('offers only what is set up on this server', () => {
    show('/knowledge?add');
    expect(screen.getByRole('button', { name: /GitHub/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Confluence/ })).toBeTruthy();
    cleanup();
    mocks.useStatus.mockReturnValue({ data: { enabled: true, findsMeaning: true, notion: null, github: null, confluence: null } });
    show('/knowledge?add');
    expect(screen.queryByRole('button', { name: /GitHub/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Confluence/ })).toBeNull();
  });

  it('adds picked repositories, picks none by itself, and marks private ones', async () => {
    show('/knowledge?add');
    fireEvent.click(screen.getByRole('button', { name: /GitHub/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in to GitHub' }));
    const address = new URL(mocks.openPopup.mock.calls[0][0].authorizationUrl);
    expect(address.origin + address.pathname).toBe('https://github.com/login/oauth/authorize');
    expect(address.searchParams.get('client_id')).toBe('our-github');
    expect(address.searchParams.get('state')).toBeTruthy();
    expect(await screen.findByText('0 of 2 picked')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start reading' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByText('Private')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Choose repositories on GitHub' }).getAttribute('href')).toBe('https://github.com/apps/oak/installations/new');
    fireEvent.click(screen.getByRole('checkbox', { name: /acme\/docs/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Start reading' }));
    expect(mocks.addConnected).toHaveBeenCalledWith({ kind: 'github', loginId: 'login2', placeIds: ['r1'], scope: 'team', name: 'acme/docs' }, expect.anything());
  });

  it('asks Atlassian for reading rights that last, and says who will see the pages', async () => {
    show('/knowledge?add');
    fireEvent.click(screen.getByRole('button', { name: /Confluence/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in to Confluence' }));
    const address = new URL(mocks.openPopup.mock.calls[0][0].authorizationUrl);
    expect(address.origin + address.pathname).toBe('https://auth.atlassian.com/authorize');
    expect(Object.fromEntries(address.searchParams)).toMatchObject({ audience: 'api.atlassian.com', client_id: 'our-atlassian', prompt: 'consent', response_type: 'code', scope: 'read:page:confluence offline_access', redirect_uri: 'https://vb.test/redirect' });
    expect(await screen.findByText(/people who can’t open them in Confluence/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Choose repositories on GitHub' })).toBeNull();
  });

  it('changes repositories after a new sign-in, and offers to connect again', async () => {
    mocks.usePlaceChoices.mockReturnValue({ data: { accountName: 'ada', places, chosen: ['r1'], isCutOff: false }, refetch: vi.fn() });
    mocks.useSources.mockReturnValue({ data: [source({ kind: 'github', name: 'Docs' })] });
    show();
    fireEvent.click(screen.getByRole('button', { name: /Docs/ }));
    expect(screen.getByText('Connected to ada by Ada Oak.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Change repositories' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in to GitHub' }));
    fireEvent.click(await screen.findByRole('checkbox', { name: /acme\/salaries/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(mocks.changeConnected).toHaveBeenCalledWith({ id: 'Docs', loginId: 'login2', placeIds: ['r1', 'r2'] }, expect.anything());
    cleanup();
    mocks.useSources.mockReturnValue({ data: [source({ kind: 'confluence', name: 'Wiki', status: 'failed', error: 'confluence_sign_in' })] });
    show();
    fireEvent.click(screen.getByRole('button', { name: /Wiki/ }));
    expect(screen.getByRole('button', { name: 'Connect again' })).toBeTruthy();
  });
});

describe('Notion', () => {
  const pages = [
    { id: 'p1', type: 'page', title: 'Handbook' },
    { id: 'p2', type: 'page', title: 'Salaries' },
  ];

  beforeEach(() => {
    mocks.addNotion.mockReset();
    mocks.useStatus.mockReturnValue({ data: { enabled: true, findsMeaning: true, notion: { clientId: 'our-notion', isLive: true } } });
    mocks.openPopup.mockResolvedValue({ code: 'code1' });
    mocks.useNotionChoices.mockReturnValue({ data: { workspaceName: 'Acme', pages, chosen: [], isCutOff: false }, refetch: vi.fn() });
    mocks.useNotionConnection.mockReturnValue({ data: { workspaceName: 'Acme', connectedBy: 'Ada Oak', isMine: true, pages: [pages[0]] } });
  });

  it('is only offered when it is set up', () => {
    show('/knowledge?add');
    expect(screen.getByRole('button', { name: /Notion/ })).toBeTruthy();
    cleanup();
    mocks.useStatus.mockReturnValue({ data: { enabled: true, findsMeaning: true, notion: null } });
    show('/knowledge?add');
    expect(screen.queryByRole('button', { name: /Notion/ })).toBeNull();
  });

  it('signs in, lets me leave pages out, and says who will see them', async () => {
    show('/knowledge?add');
    fireEvent.click(screen.getByRole('button', { name: /Notion/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue to Notion' }));
    const salaries = await screen.findByRole('checkbox', { name: 'Salaries' });
    const address = new URL(mocks.openPopup.mock.calls[0][0].authorizationUrl);
    expect(address.origin + address.pathname).toBe('https://api.notion.com/v1/oauth/authorize');
    expect(Object.fromEntries(address.searchParams)).toMatchObject({ client_id: 'our-notion', owner: 'user', response_type: 'code', redirect_uri: 'https://vb.test/redirect' });
    expect(address.searchParams.get('state')?.length).toBeGreaterThan(20);
    fireEvent.click(salaries);
    expect(screen.getByText('1 of 2 picked')).toBeTruthy();
    expect(screen.getByText('This includes people who can’t open these pages in Notion.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Start reading' }));
    expect(mocks.addNotion).toHaveBeenCalledWith({ loginId: 'login1', pageIds: ['p1'], scope: 'team', name: 'Handbook' }, expect.anything());
  });

  it('asks to connect again when Notion lets us in no longer', () => {
    mocks.useSources.mockReturnValue({ data: [source({ kind: 'notion', name: 'Handbook', status: 'failed', error: 'notion_sign_in', pages: 0 })] });
    show();
    expect(screen.getByText('Notion no longer lets us in, so its pages were removed. Connect again.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Handbook' }));
    expect(screen.getByRole('button', { name: 'Connect again' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Change pages' })).toBeNull();
  });
});

describe('Links in Chat answers', () => {
  it('opens the page a number belongs to', () => {
    showMessage({ text: 'You have 30 days [2]. Not ours [7].', sources: [citation(1), citation(2)] });
    expect(screen.queryByText(/\[7\]/)).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: '2' }));
    expect(mocks.usePassage).toHaveBeenLastCalledWith(expect.objectContaining({ documentId: 'doc2' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('offers to add a source only when nothing was found', () => {
    showMessage({ text: 'I could not find it.', foundNothing: true });
    expect(screen.getByRole('link', { name: 'Add a source' }).getAttribute('href')).toBe('/knowledge?add');
    cleanup();
    showMessage({ text: 'Hello.' });
    expect(screen.queryByRole('link', { name: 'Add a source' })).toBeNull();
  });
});

describe('Knowledge texts', () => {
  it('turns numbers into links and leaves other brackets alone', () => {
    const link = (text: string) => libraryUtils.withCitationLinks({ text, numbers: [1, 2] });
    expect(link('Yes [1, 2].')).toBe('Yes [1](#source-1) [2](#source-2).');
    expect(link('See [1](https://x.test) and [note]')).toBe('See [1](https://x.test) and [note]');
  });

  it('never says 100% while it is still reading', () => {
    expect(libraryUtils.percent({ kind: 'website', pagesFound: 0, pagesRead: 0 })).toBe(0);
    expect(libraryUtils.percent({ kind: 'website', pagesFound: 900, pagesRead: 200 })).toBe(99);
    expect(libraryUtils.percent({ kind: 'notion', pagesFound: 800, pagesRead: 200 })).toBe(25);
  });

  it('has a text for a code it does not know', () => {
    expect(libraryUtils.problemText('new_code')).toBe('Something went wrong. Try again.');
  });
});

function show(path = '/knowledge') {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <VbLibraryPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function showMessage(message: Partial<ChatMessage>) {
  return render(
    <MemoryRouter>
      <ChatSources
        message={{ role: 'assistant', text: '', toolCalls: [], approvals: [], sources: [], cards: [], foundNothing: false, created: '', ...message }}
      />
    </MemoryRouter>,
  );
}

function citation(number: number): ChatMessage['sources'][number] {
  return { number, documentId: `doc${number}`, pieceId: `piece${number}`, title: `Page ${number}`, kind: 'website', url: null };
}

function source(patch: Partial<LibrarySource>): LibrarySource {
  return {
    id: patch.name ?? 'one',
    created: '2026-12-25T00:00:00.000Z',
    projectId: 'p',
    kind: 'website',
    name: 'example.com',
    url: 'https://example.com',
    scope: 'team',
    refresh: 'weekly',
    status: 'ready',
    error: null,
    pagesFound: 3,
    pagesRead: 3,
    lastSyncedAt: '2026-12-25T00:00:00.000Z',
    pages: 3,
    failedPages: 0,
    canChange: true,
    ...patch,
  };
}
