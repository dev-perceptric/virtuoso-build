import { t } from 'i18next';
import { PanelLeft } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { authenticationSession } from '@/lib/authentication-session';
import { cn } from '@/lib/utils';

import { AiLimitNotice } from '../ai-use/ai-limit-notice';
import { Approval } from '../approvals/approvals-api';

import { ChatConversation, isGone, vbChatHooks } from './chat-api';
import { ChatPeopleDialog } from './chat-people-dialog';
import { chatUtils } from './chat-utils';
import { Composer } from './composer';
import { ChatRoom, MessageRow } from './message-row';
import { Question, useAsk } from './use-ask';
import { useStayAtBottom } from './use-stay-at-bottom';

export function ConversationView({
  conversationId,
  onOpenList,
}: {
  conversationId: string | undefined;
  onOpenList: () => void;
}) {
  const myId = authenticationSession.getCurrentUserId();
  const [pollUntil, setPollUntil] = useState(0);
  const {
    data: conversation,
    error,
    isLoadingError,
    refetch,
  } = vbChatHooks.useConversation({ id: conversationId, pollUntil });
  const status = vbChatHooks.useStatus();
  const stop = vbChatHooks.useStop();
  const { ask, pending, problem } = useAsk({ conversationId });
  const { box, content, onScroll, toBottom } = useStayAtBottom();

  const onAsk = (question: Question) => {
    toBottom();
    return ask(question);
  };

  const onDecided = (approval: Approval) => {
    if (approval.source === 'chat') {
      setPollUntil(Date.now() + FOLLOW_UP_WAIT_MS);
    }
  };

  const onStop = (messageId: string) => {
    if (conversationId !== undefined) {
      stop.mutate({ id: conversationId, messageId });
    }
  };

  if (conversationId !== undefined && isGone(error)) {
    return <NoAccess />;
  }

  if (conversationId !== undefined && isLoadingError) {
    return (
      <div className="flex-1 p-10">
        <DataFetchErrorState entity={t('chat')} onRetry={() => refetch()} />
      </div>
    );
  }

  const messages = conversation?.messages ?? [];
  const isBusy = pending !== null;
  const isEmpty = messages.length === 0 && !isBusy;
  const isWaitingForFollowUp =
    !isBusy &&
    Date.now() < pollUntil &&
    chatUtils.waitsForFollowUp(conversation);
  const myAnswer = messages.find(
    (message) => message.status === 'writing' && message.userId === myId,
  );

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <ConversationHeader
        conversation={status.isOn ? conversation : undefined}
        myId={myId}
        onOpenList={onOpenList}
      />
      <div ref={box} onScroll={onScroll} className="flex-1 overflow-y-auto">
        <div
          ref={content}
          className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-10 md:px-6"
        >
          {conversationId !== undefined && conversation === undefined ? (
            <Skeleton className="h-40" />
          ) : isEmpty ? (
            <EmptyState
              onPick={(text) => {
                onAsk({ ...NO_EXTRAS, text }).catch(() => undefined);
              }}
            />
          ) : (
            conversation !== undefined && (
              <Timeline
                conversation={conversation}
                room={{
                  conversationId: conversation.id,
                  myId,
                  people: conversation.people,
                  canRate: status.isOn,
                }}
                isBusy={isBusy || myAnswer !== undefined}
                onAsk={(text) => {
                  onAsk({ ...NO_EXTRAS, text }).catch(() => undefined);
                }}
                onDecided={onDecided}
                onStop={conversation.userId === myId ? onStop : undefined}
              />
            )
          )}
          {pending !== null && (
            <div className="self-end rounded-lg bg-gray-3 px-4 py-3 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
              {pending}
            </div>
          )}
          {(isBusy || isWaitingForFollowUp) && (
            <p className="animate-pulse text-sm text-gray-11">
              {t('Working on it…')}
            </p>
          )}
        </div>
      </div>
      <div className="border-t">
        <div className="mx-auto w-full max-w-3xl px-4 pt-3 empty:hidden md:px-6">
          <AiLimitNotice />
        </div>
        <Composer
          conversation={conversation}
          status={status}
          myId={myId}
          isBusy={isBusy}
          myAnswerId={myAnswer?.id ?? null}
          problem={problem}
          onAsk={onAsk}
          onStop={onStop}
        />
      </div>
    </div>
  );
}

function ConversationHeader({
  conversation,
  myId,
  onOpenList,
}: {
  conversation: ChatConversation | undefined;
  myId: string | null;
  onOpenList: () => void;
}) {
  return (
    <header
      className={cn(
        'flex min-h-13 items-center gap-2 border-b px-4 py-2 md:px-6',
        conversation === undefined && 'md:hidden',
      )}
    >
      <Button
        variant="ghost"
        size="sm"
        className="gap-2 md:hidden"
        onClick={onOpenList}
      >
        <PanelLeft className="size-4" />
        {t('Chats')}
      </Button>
      {conversation !== undefined && (
        <>
          <h1 className="min-w-0 flex-1 truncate text-sm font-medium">
            {chatUtils.titleOf(conversation)}
          </h1>
          <ChatPeopleDialog conversation={conversation} myId={myId} />
        </>
      )}
    </header>
  );
}

function Timeline({
  conversation,
  room,
  isBusy,
  onAsk,
  onDecided,
  onStop,
}: {
  conversation: ChatConversation;
  room: ChatRoom;
  isBusy: boolean;
  onAsk: (text: string) => void;
  onDecided: (approval: Approval) => void;
  onStop: ((messageId: string) => void) | undefined;
}) {
  const lastId = conversation.messages.at(-1)?.id;
  return chatUtils.timeline(conversation).map((item) =>
    item.kind === 'message' ? (
      <MessageRow
        key={item.message.id}
        message={item.message}
        room={room}
        cards={chatUtils.currentCards({
          message: item.message,
          messages: conversation.messages,
        })}
        isLast={item.message.id === lastId}
        isBusy={isBusy}
        onAsk={onAsk}
        onDecided={onDecided}
        onStop={onStop}
      />
    ) : (
      <p
        key={`${item.userId}-${item.at}`}
        className="text-center text-xs text-gray-11"
      >
        {chatUtils.joinedText({
          ...item,
          people: conversation.people,
          myId: room.myId,
        })}
      </p>
    ),
  );
}

function NoAccess() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-10 text-center">
      <p className="text-sm text-gray-11">
        {t('This chat is gone, or you are no longer in it.')}
      </p>
      <Button asChild variant="outline">
        <Link to="/chat">{t('New chat')}</Link>
      </Button>
    </div>
  );
}

function EmptyState({ onPick }: { onPick: (text: string) => void }) {
  const ideas = [
    t('When someone fills in my form, save it and email me'),
    t('Summarize my unread emails from today'),
    t('Find the 5 newest leads and post them in Slack'),
    t('Every Monday, email me a report of last week’s runs'),
  ];
  return (
    <div className="flex flex-col gap-6 pt-10">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">
          {t('What can I help with?')}
        </h1>
        <p className="text-sm text-gray-11">
          {t(
            'Say what you want done. Chat builds it and asks here for anything it needs.',
          )}
        </p>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {ideas.map((idea) => (
          <Button
            key={idea}
            variant="outline"
            className="h-auto justify-start whitespace-normal py-3 text-left"
            onClick={() => onPick(idea)}
          >
            {idea}
          </Button>
        ))}
      </div>
    </div>
  );
}

const FOLLOW_UP_WAIT_MS = 180_000;
const NO_EXTRAS: Omit<Question, 'text'> = {
  files: [],
  newPeople: [],
  agentId: undefined,
  wantsAnswer: true,
};
