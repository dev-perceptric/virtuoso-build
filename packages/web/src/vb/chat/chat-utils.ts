import { ChatConversation } from './chat-api';

export const chatUtils = {
  waitsForFollowUp(conversation: ChatConversation | undefined): boolean {
    const last = conversation?.messages.at(-1);
    return last?.role === 'assistant' && last.approvals.length > 0;
  },
};
