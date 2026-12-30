import { t } from 'i18next';

import type {
  ChatCard,
  ChatConversation,
  ChatConversationSummary,
  ChatMessage,
  ChatPerson,
} from './chat-api';

export const chatUtils = {
  waitsForFollowUp(conversation: ChatConversation | undefined): boolean {
    const last = conversation?.messages.at(-1);
    return last?.role === 'assistant' && last.approvals.length > 0;
  },
  currentCards({
    message,
    messages,
  }: {
    message: ChatMessage;
    messages: ChatMessage[];
  }): ChatCard[] {
    const later = messages.filter(
      ({ position }) => position > message.position,
    );
    return message.cards.filter(
      (card) =>
        card.type !== 'automation' ||
        !later.some(({ cards }) =>
          cards.some(
            (next) => next.type === 'automation' && next.flowId === card.flowId,
          ),
        ),
    );
  },
  isWriting(conversation: ChatConversation | undefined): boolean {
    return (
      conversation?.messages.some((message) => message.status === 'writing') ??
      false
    );
  },
  present(people: ChatPerson[]): ChatPerson[] {
    return people.filter((person) => person.kind !== 'past');
  },
  isShared(conversation: ChatConversation | undefined): boolean {
    return chatUtils.present(conversation?.people ?? []).length > 1;
  },
  titleOf({ title }: Pick<ChatConversationSummary, 'title'>): string {
    return title.length > 0 ? title : t('New chat');
  },
  merge({
    before,
    changes,
  }: {
    before: ChatConversation | undefined;
    changes: ChatConversation;
  }): ChatConversation {
    if (before === undefined) {
      return changes;
    }
    const messages = new Map(
      before.messages.map((message) => [message.id, message]),
    );
    for (const message of changes.messages) {
      const known = messages.get(message.id);
      const isOlder =
        message.status === 'writing' &&
        known !== undefined &&
        known.status !== 'writing';
      if (!isOlder) {
        messages.set(message.id, message);
      }
    }
    return {
      ...changes,
      messages: [...messages.values()].sort(
        (left, right) => left.position - right.position,
      ),
    };
  },
  timeline({
    messages,
    people,
  }: Pick<ChatConversation, 'messages' | 'people'>): TimelineItem[] {
    const joined = people
      .flatMap(({ userId, addedAt, addedByUserId }) =>
        addedAt === null
          ? []
          : [{ kind: 'joined' as const, at: addedAt, userId, addedByUserId }],
      )
      .sort((left, right) => left.at.localeCompare(right.at));
    const items: TimelineItem[] = [];
    let next = 0;
    for (const message of messages) {
      while (next < joined.length && joined[next].at <= message.created) {
        items.push(joined[next]);
        next += 1;
      }
      items.push({ kind: 'message', message });
    }
    return [...items, ...joined.slice(next)];
  },
  joinedText({
    userId,
    addedByUserId,
    people,
    myId,
  }: {
    userId: string;
    addedByUserId: string | null;
    people: ChatPerson[];
    myId: string | null;
  }): string {
    const nameOf = (id: string | null) =>
      people.find((person) => person.userId === id)?.name ?? t('Someone');
    if (addedByUserId === myId) {
      return t('You added {name}', { name: nameOf(userId) });
    }
    return userId === myId
      ? t('{name} added you', { name: nameOf(addedByUserId) })
      : t('{by} added {name}', {
          by: nameOf(addedByUserId),
          name: nameOf(userId),
        });
  },
  toolLabel(tool: string): string {
    const labels: Record<string, string> = {
      vb_search_knowledge: t('Searched Knowledge'),
      vb_search_slack: t('Searched Slack'),
      vb_open_page: t('Opened a page'),
      vb_read_chat_file: t('Read a file'),
      vb_ask_to_connect: t('Asked for a login'),
      vb_ask_questions: t('Asked you something'),
      vb_show_automation: t('Showed an automation'),
      ap_build_flow: t('Built an automation'),
    };
    return labels[tool] ?? plainName(tool);
  },
  doingText(tool: string | null): string {
    if (tool === null) {
      return t('Working on it…');
    }
    const labels: Record<string, string> = {
      vb_search_knowledge: t('Searching Knowledge…'),
      vb_search_slack: t('Searching Slack…'),
      vb_open_page: t('Opening a page…'),
      vb_read_chat_file: t('Reading a file…'),
      ap_run_action: t('Working in an app…'),
      ap_build_flow: t('Building the automation…'),
      ap_research_pieces: t('Finding the right apps…'),
    };
    return labels[tool] ?? `${plainName(tool)}…`;
  },
  mentionAt({
    text,
    caret,
  }: {
    text: string;
    caret: number;
  }): MentionQuery | null {
    const match = /(?:^|\s)@([\p{L}\p{N}._-]*)$/u.exec(text.slice(0, caret));
    return match === null
      ? null
      : { query: match[1], start: caret - match[1].length - 1 };
  },
  fileProblem({ name, size }: Pick<File, 'name' | 'size'>): string | null {
    if (!FILE_NAMES.test(name)) {
      return chatUtils.problemText('wrong_file_type');
    }
    return size > MAX_FILE_BYTES ? chatUtils.problemText('file_too_big') : null;
  },
  problemText(code: string): string {
    const texts: Record<string, () => string> = {
      still_answering: () =>
        t(
          'Your last answer is still being written. Wait for it or press Stop.',
        ),
      wrong_file_type: () =>
        t('Use PDF, Word (.docx), text, Markdown or CSV files.'),
      file_too_big: () => t('Files in a chat can be up to 10 MB.'),
      could_not_read: () => t('This file could not be read.'),
      too_many_files: () => t('This chat has the most files it can.'),
      person_not_in_team: () => t('This person is not in the team any more.'),
      too_many_people: () => t('A chat can have up to 30 people.'),
    };
    return texts[code]?.() ?? t('That did not go through. Please try again.');
  },
};

function plainName(tool: string): string {
  return tool.replace(/^ap_|^vb_/, '').replace(/_/g, ' ');
}

const FILE_NAMES = /\.(pdf|docx|txt|md|markdown|csv)$/i;
const MAX_FILE_BYTES = 10 * 1024 * 1024;

export const CHAT_FILES = {
  accept: '.pdf,.docx,.txt,.md,.markdown,.csv',
  maxPerMessage: 5,
};

export type MentionQuery = { query: string; start: number };

export type TimelineItem =
  | { kind: 'message'; message: ChatMessage }
  | {
      kind: 'joined';
      at: string;
      userId: string;
      addedByUserId: string | null;
    };
