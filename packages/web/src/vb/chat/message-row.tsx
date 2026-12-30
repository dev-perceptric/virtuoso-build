import { t } from 'i18next';
import { Check, FileText, Square, X } from 'lucide-react';
import { ReactNode } from 'react';

import { UserAvatar } from '@/components/custom/user-avatar';
import { Button } from '@/components/ui/button';
import { formatUtils } from '@/lib/format-utils';
import { cn } from '@/lib/utils';

import { ApprovalCards } from '../approvals/approval-card';
import { Approval } from '../approvals/approvals-api';

import { AnswerRating } from './answer-rating';
import {
  ChatCard,
  ChatFile,
  ChatMessage,
  ChatPerson,
  vbChatApi,
} from './chat-api';
import { ChatCards } from './chat-cards';
import { ChatSources } from './chat-sources';
import { chatUtils } from './chat-utils';
import { useSmoothText } from './use-smooth-text';

export function MessageRow(props: MessageRowProps) {
  return props.message.role === 'user' ? (
    <QuestionRow {...props} />
  ) : (
    <AnswerRow {...props} />
  );
}

function QuestionRow({ message, room }: MessageRowProps) {
  const author = authorOf({ message, room });
  const isMine = author === null;
  return (
    <div
      className={cn(
        'flex flex-col gap-1',
        isMine ? 'items-end' : 'items-start',
      )}
    >
      {author !== null && (
        <div className="flex items-center gap-2 text-xs text-gray-11">
          <UserAvatar
            name={author.name}
            email={author.email}
            imageUrl={author.imageUrl}
            size={20}
            disableTooltip
          />
          <span className="font-medium text-gray-12">{author.name}</span>
        </div>
      )}
      <div
        className={cn(
          'max-w-full rounded-lg px-4 py-3 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]',
          isMine ? 'bg-gray-3' : 'border bg-gray-1',
        )}
      >
        {message.text}
      </div>
      {message.files.length > 0 && (
        <ul
          aria-label={t('Files')}
          className={cn('flex flex-wrap gap-1.5', isMine && 'justify-end')}
        >
          {message.files.map((file) => (
            <li key={file.id}>
              <FileButton file={file} conversationId={room.conversationId} />
            </li>
          ))}
        </ul>
      )}
      {message.via === 'slack' && (
        <span className="text-xs text-gray-11">{t('Asked in Slack')}</span>
      )}
    </div>
  );
}

function AnswerRow({
  message,
  room,
  cards,
  isLast,
  isBusy,
  onAsk,
  onDecided,
  onStop,
}: MessageRowProps) {
  const isWriting = message.status === 'writing';
  const { shown, isCatchingUp } = useSmoothText({
    text: message.text,
    isWriting,
  });
  const asker = authorOf({ message, room });
  const isSettled = !isWriting && !isCatchingUp;
  return (
    <div className="flex flex-col gap-2">
      {asker !== null && (
        <span className="text-xs text-gray-11">
          {t('Answer to {name}', { name: asker.name })}
        </span>
      )}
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
              {chatUtils.toolLabel(call.tool)}
            </span>
          ))}
        </div>
      )}
      <ChatSources
        message={isSettled ? message : { ...message, text: shown }}
      />
      {isWriting && (
        <div className="flex items-center gap-3">
          {(message.text.length === 0 || message.doing !== null) && (
            <p className="animate-pulse text-sm text-gray-11" role="status">
              {chatUtils.doingText(message.doing)}
            </p>
          )}
          {onStop !== undefined && asker !== null && (
            <Button
              variant="outline"
              size="sm"
              className="h-7 gap-1.5"
              onClick={() => onStop(message.id)}
            >
              <Square className="size-3 fill-current" />
              {t('Stop')}
            </Button>
          )}
        </div>
      )}
      {isSettled && message.status === 'stopped' && <Note>{t('Stopped')}</Note>}
      {isSettled && message.status === 'failed' && (
        <Note>{t('The answer was cut off. Please ask again.')}</Note>
      )}
      {message.approvals.length > 0 &&
        (asker === null ? (
          <ApprovalCards
            ids={message.approvals}
            place="chat"
            onDecided={onDecided}
          />
        ) : (
          <Note>
            {t('This needs a yes from {name}. Only they see the details.', {
              name: asker.name,
            })}
          </Note>
        ))}
      {isSettled && cards.length > 0 && (
        <ChatCards
          cards={cards}
          isMine={asker === null}
          isOpen={isLast && !isBusy}
          isBusy={isBusy}
          onAsk={onAsk}
        />
      )}
      {room.canRate &&
        isSettled &&
        message.status !== 'failed' &&
        message.text.length > 0 && (
          <AnswerRating
            conversationId={room.conversationId}
            message={message}
          />
        )}
    </div>
  );
}

function FileButton({
  file,
  conversationId,
}: {
  file: ChatFile;
  conversationId: string;
}) {
  const download = async () => {
    const blob = await vbChatApi.downloadFile({
      id: conversationId,
      fileId: file.id,
    });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = file.name;
    link.click();
    URL.revokeObjectURL(link.href);
  };
  return (
    <Button
      variant="outline"
      size="sm"
      className="h-7 max-w-64 gap-1.5 px-2 font-normal"
      aria-label={t('Download {name}', { name: file.name })}
      onClick={() => {
        download().catch(() => undefined);
      }}
    >
      <FileText className="size-3.5 shrink-0" />
      <span className="truncate">{file.name}</span>
      <span className="shrink-0 text-gray-11">
        {formatUtils.formatStorageSize(file.size)}
      </span>
    </Button>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="text-xs text-gray-11">{children}</p>;
}

function authorOf({
  message,
  room,
}: Pick<MessageRowProps, 'message' | 'room'>): Pick<
  ChatPerson,
  'name' | 'email' | 'imageUrl'
> | null {
  if (message.userId === null || message.userId === room.myId) {
    return null;
  }
  return (
    room.people.find((person) => person.userId === message.userId) ?? {
      name: t('A former teammate'),
      email: '',
      imageUrl: null,
    }
  );
}

export type ChatRoom = {
  conversationId: string;
  myId: string | null;
  people: ChatPerson[];
  canRate: boolean;
};

type MessageRowProps = {
  message: ChatMessage;
  room: ChatRoom;
  cards: ChatCard[];
  isLast: boolean;
  isBusy: boolean;
  onAsk: (text: string) => void;
  onDecided?: (approval: Approval) => void;
  onStop?: (messageId: string) => void;
};
