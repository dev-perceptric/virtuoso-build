import { t } from 'i18next';

import { Approval, ApprovalStatus } from './approvals-api';

export const approvalCardUtils = {
  statusLabel(status: ApprovalStatus): { text: string; tone: Tone } {
    const labels: Record<ApprovalStatus, { text: string; tone: Tone }> = {
      pending: { text: t('Waiting for you'), tone: 'waiting' },
      running: { text: t('Going ahead'), tone: 'busy' },
      done: { text: t('Done'), tone: 'good' },
      failed: { text: t('Did not work'), tone: 'bad' },
      declined: { text: t('Declined'), tone: 'quiet' },
      expired: { text: t('Expired'), tone: 'quiet' },
    };
    return labels[status];
  },
  origin({ source, agentName }: Pick<Approval, 'source' | 'agentName'>) {
    if (source === 'chat' || agentName === null) {
      return t('From your chat');
    }
    return source === 'flow'
      ? t('From {agent}, started by an automation', { agent: agentName })
      : t('From {agent}', { agent: agentName });
  },
  outcome({ status }: Pick<Approval, 'status'>): string {
    const outcomes: Record<ApprovalStatus, string> = {
      pending: '',
      running: t('Working on it…'),
      done: t('Approved and done.'),
      failed: t('Approved, but the app reported a problem.'),
      declined: t('You said no. Nothing was done.'),
      expired: t('Nobody answered within 24 hours. Nothing was done.'),
    };
    return outcomes[status];
  },
  sourcePath({
    agentId,
    conversationId,
    place,
  }: Pick<Approval, 'agentId' | 'conversationId'> & {
    place: ApprovalPlace;
  }): string | null {
    if (agentId !== null) {
      return place === 'agent' ? null : `/agents/${agentId}`;
    }
    return conversationId === null || place === 'chat'
      ? null
      : `/chat/${conversationId}`;
  },
  waitingText(count: number): string {
    if (count === 0) {
      return t('Nothing is waiting for you.');
    }
    return count === 1
      ? t('1 action is waiting for you.')
      : t('{count} actions are waiting for you.', { count });
  },
};

export type ApprovalPlace = 'chat' | 'agent' | 'inbox';

type Tone = 'waiting' | 'busy' | 'good' | 'bad' | 'quiet';
