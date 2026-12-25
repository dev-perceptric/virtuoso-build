// @vitest-environment jsdom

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
    expect(libraryUtils.percent({ pagesFound: 0, pagesRead: 0 })).toBe(0);
    expect(libraryUtils.percent({ pagesFound: 900, pagesRead: 200 })).toBe(99);
  });

  it('has a text for a code it does not know', () => {
    expect(libraryUtils.problemText('new_code')).toBe('Something went wrong. Try again.');
  });
});

function show(path = '/knowledge') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <VbLibraryPage />
    </MemoryRouter>,
  );
}

function showMessage(message: Partial<ChatMessage>) {
  return render(
    <MemoryRouter>
      <ChatSources
        message={{ role: 'assistant', text: '', toolCalls: [], approvals: [], sources: [], foundNothing: false, created: '', ...message }}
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
