import { t } from 'i18next';
import {
  Hash,
  LogOut,
  MessageSquarePlus,
  Plug,
  Trash2,
  Users,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Button } from '@/components/ui/button';
import { authenticationSession } from '@/lib/authentication-session';
import { cn } from '@/lib/utils';

import { vbSlackHooks } from '../slack/slack-api';

import { ChatConversationSummary, vbChatHooks } from './chat-api';
import { chatUtils } from './chat-utils';

export function ConversationList({
  activeId,
  onOpenMcp,
}: {
  activeId: string | undefined;
  onOpenMcp: () => void;
}) {
  const { data, isLoadingError, refetch } = vbChatHooks.useConversations();
  const slack = vbSlackHooks.useStatus();

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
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
            <ConversationRow
              key={conversation.id}
              conversation={conversation}
              isActive={conversation.id === activeId}
            />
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
    </div>
  );
}

function ConversationRow({
  conversation,
  isActive,
}: {
  conversation: ChatConversationSummary;
  isActive: boolean;
}) {
  const isNew = conversation.isNew && !isActive;
  return (
    <div
      className={cn(
        'group flex items-center gap-1 rounded-md pr-1',
        isActive && 'bg-gray-3',
      )}
    >
      <Link
        to={`/chat/${conversation.id}`}
        className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-sm"
      >
        {conversation.isShared && (
          <Users
            aria-label={
              conversation.ownerName === null
                ? t('Shared by you')
                : t('Shared by {name}', { name: conversation.ownerName })
            }
            className="size-3.5 shrink-0 text-gray-11"
          />
        )}
        <span className={cn('truncate', isNew && 'font-medium')}>
          {chatUtils.titleOf(conversation)}
        </span>
        {isNew && (
          <span className="ml-auto shrink-0 rounded-full bg-accent-3 px-1.5 text-xs text-accent-11">
            {t('New')}
          </span>
        )}
      </Link>
      <RemoveButton conversation={conversation} isActive={isActive} />
    </div>
  );
}

function RemoveButton({
  conversation,
  isActive,
}: {
  conversation: ChatConversationSummary;
  isActive: boolean;
}) {
  const navigate = useNavigate();
  const remove = vbChatHooks.useRemove();
  const removePerson = vbChatHooks.useRemovePerson();
  const isMine = conversation.ownerName === null;
  const label = isMine ? t('Delete chat') : t('Leave chat');

  const removeChat = async () => {
    if (isMine) {
      await remove.mutateAsync(conversation.id);
    } else {
      await removePerson.mutateAsync({
        id: conversation.id,
        userId: authenticationSession.getCurrentUserId() ?? '',
      });
    }
    if (isActive) {
      navigate('/chat');
    }
  };

  const button = (
    <Button
      variant="ghost"
      size="icon"
      className="size-7 opacity-0 focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100"
      aria-label={label}
      onClick={conversation.isShared ? undefined : removeChat}
    >
      {isMine ? (
        <Trash2 className="size-3.5" />
      ) : (
        <LogOut className="size-3.5" />
      )}
    </Button>
  );

  return conversation.isShared ? (
    <ConfirmationDeleteDialog
      title={label}
      message={
        isMine
          ? t('This deletes the chat and its files for everyone in it.')
          : t('You can’t open it again unless you are added back.')
      }
      buttonText={isMine ? t('Delete') : t('Leave')}
      mutationFn={removeChat}
    >
      {button}
    </ConfirmationDeleteDialog>
  ) : (
    button
  );
}
