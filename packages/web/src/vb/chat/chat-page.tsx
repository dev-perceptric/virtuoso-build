import { t } from 'i18next';
import {
  Check,
  Hash,
  MessageSquarePlus,
  Plug,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { KeyboardEvent, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

import { AiLimitNotice } from '../ai-use/ai-limit-notice';
import { vbAiUseHooks } from '../ai-use/ai-use-api';
import { ApprovalCards } from '../approvals/approval-card';
import { Approval } from '../approvals/approvals-api';
import { vbSlackHooks } from '../slack/slack-api';

import { ChatMessage, vbChatHooks } from './chat-api';
import { ChatMcpDialog } from './chat-mcp-dialog';
import { ChatSources } from './chat-sources';
import { chatUtils } from './chat-utils';

export function VbChatPage() {
  const { conversationId } = useParams<{ conversationId: string }>();
  const [mcpOpen, setMcpOpen] = useState(false);
  return (
    <div className="flex h-full min-h-0 w-full">
      <ConversationList
        activeId={conversationId}
        onOpenMcp={() => setMcpOpen(true)}
      />
      <ConversationView
        key={conversationId ?? 'new'}
        conversationId={conversationId}
      />
      <ChatMcpDialog open={mcpOpen} onOpenChange={setMcpOpen} />
    </div>
  );
}

function ConversationList({
  activeId,
  onOpenMcp,
}: {
  activeId: string | undefined;
  onOpenMcp: () => void;
}) {
  const navigate = useNavigate();
  const { data, isLoadingError, refetch } = vbChatHooks.useConversations();
  const remove = vbChatHooks.useRemove();
  const slack = vbSlackHooks.useStatus();

  const removeConversation = async (id: string) => {
    await remove.mutateAsync(id);
    if (id === activeId) {
      navigate('/chat');
    }
  };

  return (
    <aside className="hidden w-64 shrink-0 flex-col gap-2 border-r p-3 md:flex">
      <Button asChild variant="outline" className="justify-start gap-2">
        <Link to="/chat">
          <MessageSquarePlus className="size-4" />
          {t('New chat')}
        </Link>
      </Button>
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
        {isLoadingError ? (
          <DataFetchErrorState
            entity={t('chats')}
            onRetry={() => refetch()}
            variant="inline"
          />
        ) : (
          (data ?? []).map((conversation) => (
            <div
              key={conversation.id}
              className={cn(
                'group flex items-center gap-1 rounded-md pr-1',
                conversation.id === activeId && 'bg-gray-3',
              )}
            >
              <Link
                to={`/chat/${conversation.id}`}
                className="min-w-0 flex-1 truncate px-2 py-1.5 text-sm"
              >
                {conversation.title.length > 0
                  ? conversation.title
                  : t('New chat')}
              </Link>
              <Button
                variant="ghost"
                size="icon"
                className="size-7 opacity-0 group-hover:opacity-100"
                aria-label={t('Delete chat')}
                onClick={() => removeConversation(conversation.id)}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          ))
        )}
      </div>
      {slack.data?.isReady && (
        <Button asChild variant="ghost" className="justify-start gap-2">
          <Link to="/slack">
            <Hash className="size-4" />
            Slack
          </Link>
        </Button>
      )}
      <Button
        variant="ghost"
        className="justify-start gap-2"
        onClick={onOpenMcp}
      >
        <Plug className="size-4" />
        {t('Outside tools (MCP)')}
      </Button>
    </aside>
  );
}

function ConversationView({
  conversationId,
}: {
  conversationId: string | undefined;
}) {
  const navigate = useNavigate();
  const [pollUntil, setPollUntil] = useState(0);
  const {
    data: conversation,
    isLoadingError,
    refetch,
  } = vbChatHooks.useConversation({ id: conversationId, pollUntil });
  const create = vbChatHooks.useCreate();
  const send = vbChatHooks.useSend();
  const refreshAiStatus = vbAiUseHooks.useRefreshStatus();
  const [text, setText] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const busy = pending !== null;

  const onDecided = (approval: Approval) => {
    if (approval.source === 'chat') {
      setPollUntil(Date.now() + FOLLOW_UP_WAIT_MS);
    }
  };

  const submit = async (value: string) => {
    const message = value.trim();
    if (message.length === 0 || busy) {
      return;
    }
    setPending(message);
    setText('');
    try {
      const id = conversationId ?? (await create.mutateAsync()).id;
      await send.mutateAsync({ id, text: message });
      refreshAiStatus().catch(() => undefined);
      if (conversationId === undefined) {
        navigate(`/chat/${id}`);
      }
    } catch {
      setText(message);
    } finally {
      setPending(null);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submit(text);
    }
  };

  if (conversationId !== undefined && isLoadingError) {
    return (
      <div className="flex-1 p-10">
        <DataFetchErrorState entity={t('chat')} onRetry={() => refetch()} />
      </div>
    );
  }

  const messages = conversation?.messages ?? [];
  const empty = messages.length === 0 && !busy;

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-10">
          {conversationId !== undefined && conversation === undefined ? (
            <Skeleton className="h-40" />
          ) : empty ? (
            <EmptyState onPick={submit} />
          ) : (
            messages.map((message, index) => (
              <MessageRow
                key={`${message.created}-${index}`}
                message={message}
                onDecided={onDecided}
              />
            ))
          )}
          {!busy &&
            Date.now() < pollUntil &&
            chatUtils.waitsForFollowUp(conversation) && (
              <p className="animate-pulse text-sm text-gray-11">
                {t('Working on it…')}
              </p>
            )}
          {pending !== null && (
            <>
              <MessageRow
                message={{
                  role: 'user',
                  text: pending,
                  toolCalls: [],
                  approvals: [],
                  sources: [],
                  foundNothing: false,
                  via: 'app',
                  created: '',
                }}
              />
              <p className="animate-pulse text-sm text-gray-11">
                {t('Working on it…')}
              </p>
            </>
          )}
        </div>
      </div>
      <div className="border-t">
        <div className="mx-auto w-full max-w-3xl px-6 pt-3 empty:hidden">
          <AiLimitNotice />
        </div>
        <div className="mx-auto flex w-full max-w-3xl items-end gap-2 px-6 py-4">
          <Textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder={t('Ask anything, or give a task')}
            aria-label={t('Message')}
            className="min-h-12 resize-none"
            rows={2}
          />
          <Button
            onClick={() => submit(text)}
            disabled={busy || text.trim().length === 0}
            aria-label={t('Send')}
            size="icon"
          >
            <Send className="size-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

function EmptyState({ onPick }: { onPick: (text: string) => void }) {
  const ideas = [
    t('Which apps are connected to this project?'),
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
            'Chat looks things up and gets work done in the apps your team has connected.',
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

function MessageRow({
  message,
  onDecided,
}: {
  message: ChatMessage;
  onDecided?: (approval: Approval) => void;
}) {
  if (message.role === 'user') {
    return (
      <div className="flex flex-col items-end gap-1">
        <div className="rounded-lg bg-gray-3 px-4 py-3 text-sm whitespace-pre-wrap">
          {message.text}
        </div>
        {message.via === 'slack' && (
          <span className="text-xs text-gray-11">{t('Asked in Slack')}</span>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {message.toolCalls.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {message.toolCalls.map((call, index) => (
            <span
              key={`${call.tool}-${index}`}
              className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs text-gray-11"
            >
              {call.ok ? (
                <Check className="size-3" />
              ) : (
                <X className="size-3" />
              )}
              {toolLabel(call.tool)}
            </span>
          ))}
        </div>
      )}
      <ChatSources message={message} />
      {message.approvals.length > 0 && (
        <ApprovalCards
          ids={message.approvals}
          place="chat"
          onDecided={onDecided}
        />
      )}
    </div>
  );
}

function toolLabel(tool: string): string {
  if (tool === 'vb_search_knowledge') {
    return t('Searched Knowledge');
  }
  if (tool === 'vb_search_slack') {
    return t('Searched Slack');
  }
  if (tool === 'vb_open_page') {
    return t('Opened a page');
  }
  return tool.replace(/^ap_|^vb_/, '').replace(/_/g, ' ');
}

const FOLLOW_UP_WAIT_MS = 180_000;
