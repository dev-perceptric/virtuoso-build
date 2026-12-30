// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChatCard } from '@/vb/chat/chat-api';
import { ChatCards } from '@/vb/chat/chat-cards';
import { ChatAutomation } from '@/vb/chat/chat-cards-api';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  logins: vi.fn(),
  update: vi.fn(),
  run: vi.fn(),
  mayConnect: true,
}));

vi.mock('i18next', () => ({
  t: (key: string, values: Record<string, unknown> = {}) =>
    key.replace(/{(\w+)}/g, (_, name) => String(values[name])),
}));
vi.mock('@/lib/api', () => ({ api: { get: mocks.get, post: mocks.post } }));
vi.mock('@/lib/authentication-session', () => ({
  authenticationSession: { getProjectId: () => 'p1', appendProjectRoutePrefix: (path: string) => path },
}));
vi.mock('@/features/connections/api/app-connections', () => ({ appConnectionsApi: { list: mocks.logins } }));
vi.mock('@/features/flows/api/flows-api', () => ({ flowsApi: { update: mocks.update } }));
vi.mock('@/features/flow-runs/api/flow-runs-api', () => ({ flowRunsApi: { getPopulated: mocks.run } }));
vi.mock('@/features/pieces/components/piece-icon-from-name', () => ({ PieceIconWithPieceName: () => null }));
vi.mock('@/features/pieces/hooks/pieces-hooks', () => ({
  piecesHooks: { usePiece: () => ({ pieceModel: { name: 'slack' } }) },
}));
vi.mock('@/hooks/authorization-hooks', () => ({
  useAuthorization: () => ({ checkAccess: () => mocks.mayConnect }),
}));
vi.mock('@/app/connections/create-edit-connection-dialog', () => ({
  CreateOrEditConnectionDialog: ({ setOpen }: { setOpen: (open: boolean, saved?: { externalId: string; displayName: string }) => void }) => (
    <button onClick={() => setOpen(false, { externalId: 'new-slack', displayName: 'New Slack' })}>finish login</button>
  ),
}));

const SLACK: ChatCard = { type: 'connect', pieceName: 'slack', appName: 'Slack', why: 'To post the lead.' };
const DAY: ChatCard = { type: 'questions', questions: [{ question: 'Which day?', options: [{ label: 'Monday' }, { label: 'Friday' }], many: false, allowOther: true }] };
const AUTOMATION: ChatCard = { type: 'automation', flowId: 'f1', name: 'Lead alert' };

const onAsk = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  mocks.mayConnect = true;
  mocks.logins.mockResolvedValue({ data: [] });
});
afterEach(cleanup);

describe('Login card', () => {
  it('carries on in the chat after a new login', async () => {
    show([SLACK]);
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Slack' }));
    fireEvent.click(screen.getByText('finish login'));
    expect(onAsk).toHaveBeenCalledWith('Use the Slack login “New Slack”.');
    expect(screen.getByText('Using New Slack')).toBeTruthy();
  });

  it('offers team logins, never private ones', async () => {
    mocks.logins.mockResolvedValue({ data: [login({ displayName: 'Team Slack' }), login({ displayName: 'Mine', privateToUserId: 'maya' })] });
    show([SLACK]);
    fireEvent.click(await screen.findByRole('button', { name: 'Use Team Slack' }));
    expect(screen.queryByText('Mine')).toBeNull();
    expect(onAsk).toHaveBeenCalledWith('Use the Slack login “Team Slack”.');
  });

  it('says who can help when the person may not connect apps', async () => {
    mocks.mayConnect = false;
    show([SLACK]);
    expect(await screen.findByText('Ask someone who runs this project to connect Slack.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('sends the login and the answer together', async () => {
    mocks.logins.mockResolvedValue({ data: [login({ displayName: 'Team Slack' })] });
    show([SLACK, DAY]);
    fireEvent.click(screen.getByRole('button', { name: 'Monday' }));
    expect(screen.getByText('Pick a login above to continue.')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Continue' }).disabled).toBe(true);
    fireEvent.click(await screen.findByRole('button', { name: 'Use Team Slack' }));
    expect(onAsk).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(onAsk).toHaveBeenCalledWith('Use the Slack login “Team Slack”.\nMonday');
  });
});

describe('Questions card', () => {
  it('answers one question with one tap, or with own words', () => {
    show([DAY]);
    fireEvent.change(screen.getByLabelText('Which day?'), { target: { value: 'Every Sunday' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(onAsk).toHaveBeenLastCalledWith('Every Sunday');
    fireEvent.click(screen.getByRole('button', { name: 'Friday' }));
    expect(onAsk).toHaveBeenLastCalledWith('Friday');
  });

  it('waits until every question has an answer', () => {
    show([{ type: 'questions', questions: [
      { question: 'Which apps?', options: [{ label: 'Gmail' }, { label: 'Slack' }], many: true, allowOther: false },
      { question: 'Who gets it?', options: [], many: false, allowOther: true },
    ] }]);
    fireEvent.click(screen.getByRole('button', { name: 'Gmail' }));
    fireEvent.click(screen.getByRole('button', { name: 'Slack' }));
    const send = screen.getByRole<HTMLButtonElement>('button', { name: 'Continue' });
    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Who gets it?'), { target: { value: 'Dana' } });
    fireEvent.click(send);
    expect(onAsk).toHaveBeenCalledWith('Which apps? Gmail, Slack\nWho gets it? Dana');
  });

  it('lets someone search a long list', () => {
    const options = Array.from({ length: 20 }, (_, index) => ({ label: `#channel-${index}` }));
    show([{ type: 'questions', questions: [{ question: 'Which channel?', options, many: false, allowOther: false }] }]);
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: '-17' } });
    expect(screen.queryByRole('button', { name: '#channel-3' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '#channel-17' }));
    expect(onAsk).toHaveBeenCalledWith('#channel-17');
  });

  it('closes for other people and once the chat has moved on', () => {
    show([DAY, SLACK], { isMine: false });
    expect(screen.queryByRole('button')).toBeNull();
    cleanup();
    show([DAY, SLACK], { isOpen: false });
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Which day?')).toBeTruthy();
  });
});

describe('Automation card', () => {
  it('connects the missing app, then offers a test and turning it on', async () => {
    mocks.get.mockResolvedValue(automation({ isReady: false, missingApps: [{ pieceName: 'slack', appName: 'Slack' }] }));
    mocks.logins.mockResolvedValue({ data: [login({ displayName: 'Team Slack' })] });
    mocks.post.mockResolvedValue(automation({}));
    show([AUTOMATION]);
    expect(await screen.findByText('Almost ready')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Turn on' })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Use Team Slack' }));
    expect(await screen.findByText('Ready, still off')).toBeTruthy();
    expect(mocks.post).toHaveBeenCalledWith('/v1/vb/chat/automations/f1/connection', { pieceName: 'slack', externalId: 'team' });
    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('f1', { type: 'LOCK_AND_PUBLISH', request: { status: 'ENABLED' } }));
  });

  it('shows where a test stopped and asks Chat to fix it', async () => {
    mocks.get.mockResolvedValue(automation({}));
    mocks.post.mockResolvedValue({ runId: 'r1' });
    mocks.run.mockResolvedValue({ id: 'r1', status: 'FAILED', failedStep: { name: 'step_1', displayName: 'Post it' } });
    show([AUTOMATION]);
    fireEvent.click(await screen.findByRole('button', { name: 'Test' }));
    expect(await screen.findByText('The test stopped at “Post it”.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Fix it for me' }));
    expect(onAsk).toHaveBeenCalledWith('The test of “Lead alert” stopped at “Post it”. Please fix it.');
  });

  it('can be turned off once it is on', async () => {
    mocks.get.mockResolvedValue(automation({ isOn: true, hasChanges: false }));
    show([AUTOMATION]);
    fireEvent.click(await screen.findByRole('button', { name: 'Turn off' }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('f1', { type: 'CHANGE_STATUS', request: { status: 'DISABLED' } }));
    expect(screen.queryByRole('button', { name: 'Turn on' })).toBeNull();
  });
});

function show(cards: ChatCard[], { isMine = true, isOpen = true }: { isMine?: boolean; isOpen?: boolean } = {}) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <ChatCards cards={cards} isMine={isMine} isOpen={isOpen} isBusy={false} onAsk={onAsk} />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function login(values: { displayName: string; privateToUserId?: string }) {
  return { id: values.displayName, externalId: 'team', status: 'ACTIVE', scope: 'PROJECT', privateToUserId: null, ...values };
}

function automation(values: Partial<ChatAutomation>): ChatAutomation {
  return {
    id: 'f1',
    versionId: 'v1',
    name: 'Lead alert',
    isOn: false,
    hasChanges: true,
    isReady: true,
    testBy: 'run',
    steps: [{ name: 'step_1', label: 'Post it', appName: 'Slack', pieceName: 'slack', needs: null, problem: null }],
    missingApps: [],
    ...values,
  };
}
