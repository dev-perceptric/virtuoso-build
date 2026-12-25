// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChatMessage } from '@/vb/chat/chat-api';
import { ChatSources } from '@/vb/chat/chat-sources';
import { SlackStatus } from '@/vb/slack/slack-api';
import { VbSlackPage } from '@/vb/slack/slack-page';
import { VbSlackReturnPage } from '@/vb/slack/slack-return-page';

const mocks = vi.hoisted(() => ({
  useStatus: vi.fn(),
  useFinishSignIn: vi.fn(),
  start: vi.fn(),
}));

vi.mock('i18next', () => ({
  t: (key: string, values: Record<string, unknown> = {}) =>
    key.replace(/{(\w+)}/g, (_, name) => String(values[name])),
}));
vi.mock('@/hooks/authorization-hooks', () => ({
  useAuthorization: () => ({ checkAccess: () => true }),
}));
vi.mock('@/vb/library/passage-sheet', () => ({
  PassageSheet: ({ request }: { request: unknown }) =>
    request === null ? null : <p>passage</p>,
}));
vi.mock('@/vb/slack/slack-api', () => ({
  vbSlackHooks: {
    useStatus: mocks.useStatus,
    useFinishSignIn: mocks.useFinishSignIn,
    useStartSignIn: () => ({
      mutate: mocks.start,
      isPending: false,
      isSuccess: false,
      isError: false,
    }),
    useDisconnect: () => ({ mutateAsync: vi.fn() }),
  },
}));

const NOBODY: SlackStatus = {
  isReady: true,
  canReply: true,
  canManage: true,
  me: null,
  workspace: null,
};

afterEach(cleanup);
beforeEach(() => vi.clearAllMocks());

function showPage(status: Partial<SlackStatus>) {
  mocks.useStatus.mockReturnValue({
    data: { ...NOBODY, ...status },
    isLoadingError: false,
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <VbSlackPage />
    </QueryClientProvider>
  );
}

function Place() {
  const { pathname } = useLocation();
  return <p>at {pathname}</p>;
}

function comeBack(search: string) {
  render(
    <MemoryRouter initialEntries={[`/slack/return${search}`]}>
      <Routes>
        <Route path="/slack/return" element={<VbSlackReturnPage />} />
        <Route path="*" element={<Place />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('Slack page', () => {
  it('starts the right sign-in', () => {
    showPage({});
    fireEvent.click(screen.getByRole('button', { name: 'Connect my Slack' }));
    expect(mocks.start).toHaveBeenLastCalledWith('me');
    fireEvent.click(screen.getByRole('button', { name: 'Add to Slack' }));
    expect(mocks.start).toHaveBeenLastCalledWith('workspace');
  });

  it('lets only admins add or remove the workspace', () => {
    showPage({ canManage: false });
    expect(screen.queryByRole('button', { name: 'Add to Slack' })).toBeNull();
    cleanup();
    showPage({
      canManage: false,
      workspace: { teamName: 'Acme', connectedBy: 'Ada' },
    });
    expect(screen.getByText('Added to Acme by Ada.')).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'Disconnect the workspace' })
    ).toBeNull();
  });

  it('says so when Slack is off or half set up', () => {
    showPage({ isReady: false });
    expect(screen.getByText('Slack is not turned on yet')).toBeTruthy();
    cleanup();
    showPage({
      canReply: false,
      workspace: { teamName: 'Acme', connectedBy: null },
    });
    expect(screen.getByText(/can’t answer in Slack yet/)).toBeTruthy();
    expect(screen.queryByText('How to use it')).toBeNull();
  });
});

describe('coming back from Slack', () => {
  it('opens the page of the team that asked', () => {
    mocks.useFinishSignIn.mockReturnValue({
      data: { kind: 'me', teamName: 'Acme', projectId: 'p1' },
      error: null,
    });
    comeBack('?code=c&state=s');
    expect(mocks.useFinishSignIn).toHaveBeenCalledWith({
      code: 'c',
      state: 's',
    });
    expect(screen.getByText('at /projects/p1/slack')).toBeTruthy();
  });

  it('goes back when the person said no', () => {
    mocks.useFinishSignIn.mockReturnValue({ data: undefined, error: null });
    comeBack('?error=access_denied&state=s');
    expect(screen.getByText('at /slack')).toBeTruthy();
  });

  it('shows a problem with a way back', () => {
    mocks.useFinishSignIn.mockReturnValue({
      data: undefined,
      error: new Error('no'),
    });
    comeBack('?code=c&state=s');
    expect(
      screen.getByText('Slack could not be connected. Try again.')
    ).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Back to Slack settings' })
    ).toBeTruthy();
  });
});

describe('Slack sources in chat', () => {
  it('open the message in Slack, not a stored copy', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const url = 'https://acme.slack.com/archives/C1/p1';
    const message: ChatMessage = {
      role: 'assistant',
      text: 'On Friday [1].',
      toolCalls: [],
      approvals: [],
      sources: [
        {
          number: 1,
          documentId: null,
          pieceId: null,
          title: '#shop',
          kind: 'slack',
          url,
        },
      ],
      foundNothing: false,
      via: 'app',
      created: '2026-01-01T00:00:00.000Z',
    };
    render(<ChatSources message={message} />);
    fireEvent.click(screen.getByRole('button', { name: /#shop/ }));
    expect(open).toHaveBeenCalledWith(url, '_blank', 'noopener,noreferrer');
    expect(screen.queryByText('passage')).toBeNull();
  });
});
