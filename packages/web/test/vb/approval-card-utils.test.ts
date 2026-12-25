import { describe, expect, it } from 'vitest';

import { approvalCardUtils } from '@/vb/approvals/approval-card-utils';
import { ChatMessage } from '@/vb/chat/chat-api';
import { chatUtils } from '@/vb/chat/chat-utils';

describe('approval cards', () => {
  it('link back to the agent first, then the chat', () => {
    expect(
      approvalCardUtils.sourcePath({
        agentId: 'a1',
        conversationId: 'c1',
        place: 'inbox',
      }),
    ).toBe('/agents/a1');
    expect(
      approvalCardUtils.sourcePath({
        agentId: null,
        conversationId: 'c1',
        place: 'inbox',
      }),
    ).toBe('/chat/c1');
    expect(
      approvalCardUtils.sourcePath({
        agentId: null,
        conversationId: null,
        place: 'inbox',
      }),
    ).toBeNull();
  });

  it('do not link to the page they are already on', () => {
    const fromAgent = { agentId: 'a1', conversationId: 'c1' };
    const fromChat = { agentId: null, conversationId: 'c1' };
    expect(
      approvalCardUtils.sourcePath({ ...fromAgent, place: 'agent' }),
    ).toBeNull();
    expect(
      approvalCardUtils.sourcePath({ ...fromChat, place: 'chat' }),
    ).toBeNull();
    expect(approvalCardUtils.sourcePath({ ...fromAgent, place: 'chat' })).toBe(
      '/agents/a1',
    );
  });

  it('chat waits only while the last message still has cards', () => {
    const conversation = (messages: ChatMessage[]) => ({
      id: 'c1',
      created: '',
      updated: '',
      projectId: 'p1',
      userId: 'u1',
      title: '',
      messages,
    });
    const message = (approvals: string[]): ChatMessage => ({
      role: 'assistant',
      text: 'x',
      toolCalls: [],
      approvals,
      created: '',
    });
    expect(chatUtils.waitsForFollowUp(undefined)).toBe(false);
    expect(chatUtils.waitsForFollowUp(conversation([message(['ap1'])]))).toBe(
      true,
    );
    expect(
      chatUtils.waitsForFollowUp(conversation([message(['ap1']), message([])])),
    ).toBe(false);
  });
});
