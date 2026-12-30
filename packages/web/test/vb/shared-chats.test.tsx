// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChatConversation, ChatMessage, ChatPerson } from '@/vb/chat/chat-api';
import { VbChatPage } from '@/vb/chat/chat-page';
import { chatUtils } from '@/vb/chat/chat-utils';
import { nextText } from '@/vb/chat/use-smooth-text';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  remove: vi.fn(),
  listeners: new Map<string, (event: { conversationId: string }) => void>(),
}));

vi.mock('i18next', () => ({
  t: (key: string, values: Record<string, unknown> = {}) =>
    key.replace(/{(\w+)}/g, (_, name) => String(values[name])),
}));
vi.mock('@/lib/api', () => ({
  api: {
    get: mocks.get,
    post: mocks.post,
    delete: mocks.remove,
    isError: (error: unknown) => typeof error === 'object' && error !== null && 'response' in error,
    httpStatus: { NotFound: 404, Forbidden: 403, PayloadTooLarge: 413 },
  },
}));
vi.mock('@/lib/authentication-session', () => ({
  authenticationSession: { getProjectId: () => 'p1', getCurrentUserId: () => 'maya' },
}));
vi.mock('@/components/providers/socket-provider', () => ({
  useSocket: () => ({
    on: (name: string, listener: (event: { conversationId: string }) => void) => mocks.listeners.set(name, listener),
    off: (name: string) => mocks.listeners.delete(name),
  }),
}));
vi.mock('@/hooks/authorization-hooks', () => ({
  useAuthorization: () => ({ checkAccess: () => true }),
}));
vi.mock('@/components/custom/user-avatar', () => ({ UserAvatar: () => null }));
vi.mock('@/components/custom/markdown', () => ({
  ApMarkdown: ({ markdown }: { markdown: string }) => <p>{markdown}</p>,
}));
vi.mock('@/vb/library/passage-sheet', () => ({ PassageSheet: () => null }));
vi.mock('@/vb/ai-use/ai-limit-notice', () => ({ AiLimitNotice: () => null }));
vi.mock('@/vb/approvals/approval-card', () => ({
  ApprovalCards: () => <p>approval card</p>,
}));
vi.mock('@/app/connections/create-edit-connection-dialog', () => ({
  CreateOrEditConnectionDialog: () => null,
}));
vi.mock('@/vb/chat/chat-mcp-dialog', () => ({ ChatMcpDialog: () => null }));

const MAYA = person({ userId: 'maya', name: 'Maya Stone', kind: 'owner' });
const BEN = person({ userId: 'ben', name: 'Ben Lopez', kind: 'member', addedAt: '2026-01-02T00:00:00.000Z', addedByUserId: 'maya' });

let status = { isOn: true, canInvite: true, needsTeam: false };
let chat: ChatConversation;

beforeEach(() => {
  vi.clearAllMocks();
  status = { isOn: true, canInvite: true, needsTeam: false };
  chat = conversation({
    people: [MAYA, BEN],
    messages: [
      message({ id: 'q1', position: 1, role: 'user', text: 'Plan the week', created: '2026-01-01T00:00:00.000Z' }),
      message({ id: 'a1', position: 2, text: 'On Monday, call.', created: '2026-01-01T00:00:01.000Z' }),
      message({ id: 'q2', position: 3, role: 'user', userId: 'ben', text: 'Add a row', created: '2026-01-03T00:00:00.000Z' }),
      message({ id: 'a2', position: 4, userId: 'ben', text: 'Waiting.', approvals: ['ap1'], created: '2026-01-03T00:00:01.000Z' }),
    ],
  });
  mocks.get.mockImplementation(async (url: string) => {
    const answers: Record<string, unknown> = {
      '/v1/vb/chat/status': status,
      '/v1/vb/chat/people': [BEN, person({ userId: 'ada', name: 'Ada King' })],
      '/v1/vb/chat/conversations': [],
      '/v1/vb/chat/conversations/c1': chat,
      '/v1/vb/agents': [{ id: 'ag1', name: 'Report writer' }],
    };
    return answers[url] ?? {};
  });
  mocks.post.mockResolvedValue(chat);
});
afterEach(cleanup);

describe('A chat with other people', () => {
  it('shows who wrote what, who was added, and keeps others’ approvals closed', async () => {
    await open();
    expect(screen.getByText('Ben Lopez')).toBeTruthy();
    expect(screen.getByText('You added Ben Lopez')).toBeTruthy();
    expect(screen.getByText('Answer to Ben Lopez')).toBeTruthy();
    expect(screen.getByText('This needs a yes from Ben Lopez. Only they see the details.')).toBeTruthy();
    expect(screen.queryByText('approval card')).toBeNull();
    expect(screen.getByText('Everyone here sees your questions and the answers.')).toBeTruthy();
  });

  it('asks before adding someone, then adds and sends without an answer', async () => {
    await open();
    write('@ada');
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(box().value).toBe('@Ada King ');
    write('@Ada King please look');
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(screen.getByText('Add Ada King to this chat?')).toBeTruthy();
    expect(screen.getByText(/They can read everything written here/)).toBeTruthy();
    expect(mocks.post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Add and send' }));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(2));
    expect(mocks.post).toHaveBeenNthCalledWith(1, '/v1/vb/chat/conversations/c1/people', { userIds: ['ada'] });
    expect(mocks.post).toHaveBeenNthCalledWith(2, '/v1/vb/chat/conversations/c1/messages', expect.objectContaining({ text: '@Ada King please look', wantsAnswer: false }));
  });

  it('naming an agent sends its id and wants an answer', async () => {
    await open();
    write('@rep');
    fireEvent.keyDown(box(), { key: 'Enter' });
    write('@Report writer go');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/v1/vb/chat/conversations/c1/messages', expect.objectContaining({ agentId: 'ag1', wantsAnswer: true })));
  });

  it('keeps the text when sending fails, and says why', async () => {
    await open();
    mocks.post.mockRejectedValue({ response: { status: 409, data: { params: { message: 'still_answering' } } } });
    write('One more thing');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText(/Your last answer is still being written/)).toBeTruthy();
    expect(box().value).toBe('One more thing');
  });

  it('closes the chat for a person who was removed', async () => {
    await open();
    mocks.get.mockRejectedValue({ response: { status: 404, data: {} } });
    mocks.listeners.get('VB_CHAT_CHANGED')?.({ conversationId: 'c1' });
    expect(await screen.findByText('This chat is gone, or you are no longer in it.')).toBeTruthy();
    expect(screen.queryByText('Plan the week')).toBeNull();
  });
});

describe('Answers', () => {
  it('can be stopped while they are written', async () => {
    chat = conversation({ people: [MAYA], messages: [message({ id: 'a1', position: 1, status: 'writing', text: 'So far' })] });
    await open('So far');
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/v1/vb/chat/conversations/c1/messages/a1/stop', {}));
    expect(screen.queryByRole('button', { name: 'Good answer' })).toBeNull();
  });

  it('get a thumb with a reason', async () => {
    await open();
    fireEvent.click(screen.getAllByRole('button', { name: 'Bad answer' })[0]);
    const url = '/v1/vb/chat/conversations/c1/messages/a1/rating';
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith(url, { rating: 'down', reason: undefined }));
    expect(screen.getByText('Admins see your reason, not the chat.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('What went wrong? (optional)'), { target: { value: 'Old price' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Send' }).at(-1)!);
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith(url, { rating: 'down', reason: 'Old price' }));
  });

  it('files are checked before they are sent', async () => {
    await open();
    const input = screen.getByTestId('chat-file-input');
    fireEvent.change(input, { target: { files: [new File(['x'], 'logo.png')] } });
    expect(screen.getByText('Use PDF, Word (.docx), text, Markdown or CSV files.')).toBeTruthy();
    mocks.post.mockImplementation(async (url: string) => (url.endsWith('/files') ? { id: 'f1' } : chat));
    fireEvent.change(input, { target: { files: [new File(['a,b'], 'prices.csv')] } });
    expect(screen.getByText('prices.csv')).toBeTruthy();
    write('What does it cost?');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(mocks.post).toHaveBeenLastCalledWith('/v1/vb/chat/conversations/c1/messages', expect.objectContaining({ fileIds: ['f1'] })));
  });
});

describe('Switched off', () => {
  it('Chat looks as before', async () => {
    status = { isOn: false, canInvite: false, needsTeam: false };
    chat = conversation({ people: [MAYA], messages: [message({ id: 'a1', position: 1, text: 'Hello' })] });
    await open('Hello');
    expect(screen.queryByTestId('chat-file-input')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Good answer' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add people' })).toBeNull();
    write('@a');
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});

describe('Putting changes together', () => {
  it('adds new messages in order and never goes back to an older state', () => {
    const before = conversation({ messages: [message({ id: 'a', position: 1, text: 'done' }), message({ id: 'c', position: 3 })] });
    const changes = conversation({ messages: [message({ id: 'b', position: 2 }), message({ id: 'a', position: 1, status: 'writing', text: 'do' })] });
    const merged = chatUtils.merge({ before, changes });
    expect(merged.messages.map(({ id }) => id)).toEqual(['a', 'b', 'c']);
    expect(merged.messages[0].text).toBe('done');
  });

  it('writes text out bit by bit and starts over when it changed', () => {
    expect(nextText({ current: 'Hel', goal: 'Hello' })).toBe('Hello');
    expect(nextText({ current: '', goal: 'x'.repeat(100) })).toHaveLength(10);
    expect(nextText({ current: 'Looking it up', goal: 'Here it is' })).toBe('He');
  });

  it('finds the name being typed', () => {
    expect(chatUtils.mentionAt({ text: 'Hi @be', caret: 6 })).toEqual({ query: 'be', start: 3 });
    expect(chatUtils.mentionAt({ text: 'mail@be', caret: 7 })).toBeNull();
    expect(chatUtils.mentionAt({ text: '@Ben Lopez hi', caret: 13 })).toBeNull();
  });
});

async function open(text = 'Plan the week') {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/chat/c1']}>
        <Routes>
          <Route path="/chat/:conversationId" element={<VbChatPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
  await screen.findByText(text);
  if (status.isOn) {
    await screen.findByTestId('chat-file-input');
    await waitFor(() => expect(box().placeholder).toContain('@'));
  }
}

function box(): HTMLTextAreaElement {
  return screen.getByLabelText<HTMLTextAreaElement>('Message');
}

function write(value: string) {
  fireEvent.change(box(), { target: { value, selectionStart: value.length, selectionEnd: value.length } });
}

function person(values: Partial<ChatPerson>): ChatPerson {
  return { userId: 'x', name: 'X', email: 'x@oak.test', imageUrl: null, kind: 'member', addedAt: null, addedByUserId: null, ...values };
}

function conversation(values: Partial<ChatConversation>): ChatConversation {
  return { id: 'c1', created: '', updated: '', projectId: 'p1', userId: 'maya', title: 'Our week', messages: [], people: [MAYA], readAt: '2026-01-04T00:00:00.000Z', ...values };
}

function message(values: Partial<ChatMessage>): ChatMessage {
  return { id: 'm', position: 1, userId: 'maya', status: 'done', doing: null, files: [], myRating: null, role: 'assistant', text: '', toolCalls: [], approvals: [], sources: [], cards: [], foundNothing: false, via: 'app', created: '2026-01-01T00:00:00.000Z', ...values };
}
