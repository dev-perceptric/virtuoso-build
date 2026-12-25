import { t } from 'i18next';
import { Bot } from 'lucide-react';

import { UserAvatar } from '@/components/custom/user-avatar';
import { cn } from '@/lib/utils';

import { vbAgentsHooks } from '../agents/agents-api';

import {
  ChatCandidate,
  ChatConversation,
  ChatStatus,
  vbChatHooks,
} from './chat-api';
import { chatUtils } from './chat-utils';

export function MentionList({
  options,
  highlighted,
  onPick,
}: {
  options: Mentionable[];
  highlighted: number;
  onPick: (option: Mentionable) => void;
}) {
  return (
    <ul
      role="listbox"
      aria-label={t('People and agents')}
      className="absolute inset-x-4 bottom-full z-10 mb-1 flex max-h-72 flex-col overflow-y-auto rounded-lg border bg-panel p-1 shadow-lg md:inset-x-6"
    >
      {options.map((option, index) => (
        <li
          key={`${option.kind}-${option.id}`}
          role="option"
          aria-selected={index === highlighted}
          className={cn(
            'flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-gray-3',
            index === highlighted && 'bg-gray-3',
          )}
          onMouseDown={(event) => {
            event.preventDefault();
            onPick(option);
          }}
        >
          {option.person === null ? (
            <Bot className="size-6 shrink-0 p-1 text-gray-11" />
          ) : (
            <UserAvatar
              name={option.name}
              email={option.person.email}
              imageUrl={option.person.imageUrl}
              size={24}
              disableTooltip
            />
          )}
          <span className="truncate">{option.name}</span>
          <span className="ml-auto shrink-0 text-xs text-gray-11">
            {hintOf(option.kind)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function useMentionables({
  conversation,
  status,
  myId,
}: {
  conversation: ChatConversation | undefined;
  status: ChatStatus;
  myId: string | null;
}): Mentionable[] {
  const { data: agents } = vbAgentsHooks.useAgents();
  const { data: candidates } = vbChatHooks.useCandidates();
  if (!status.isOn) {
    return [];
  }
  const present = chatUtils.present(conversation?.people ?? []);
  const presentIds = new Set(present.map((person) => person.userId));
  const mayInvite =
    status.canInvite &&
    (conversation === undefined || conversation.userId === myId);
  return [
    ...present
      .filter((person) => person.userId !== myId)
      .map((person) => ({
        kind: 'member' as const,
        id: person.userId,
        name: person.name,
        person,
      })),
    ...(mayInvite ? candidates ?? [] : [])
      .filter((person) => !presentIds.has(person.userId))
      .map((person) => ({
        kind: 'outsider' as const,
        id: person.userId,
        name: person.name,
        person,
      })),
    ...(agents ?? []).map((agent) => ({
      kind: 'agent' as const,
      id: agent.id,
      name: agent.name,
      person: null,
    })),
  ];
}

function hintOf(kind: Mentionable['kind']): string {
  const hints: Record<Mentionable['kind'], string> = {
    member: t('In this chat'),
    outsider: t('Add to chat'),
    agent: t('Agent'),
  };
  return hints[kind];
}

export type Mentionable = {
  kind: 'member' | 'outsider' | 'agent';
  id: string;
  name: string;
  person: ChatCandidate | null;
};
