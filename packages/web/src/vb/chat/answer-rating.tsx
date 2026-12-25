import { t } from 'i18next';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

import { ChatMessage, ChatRatingValue, vbChatHooks } from './chat-api';

export function AnswerRating({
  conversationId,
  message,
}: {
  conversationId: string;
  message: ChatMessage;
}) {
  const rate = vbChatHooks.useRate();
  const [askingFor, setAskingFor] = useState<ChatRatingValue | null>(null);
  const [reason, setReason] = useState('');
  const target = { id: conversationId, messageId: message.id };

  const pick = (value: ChatRatingValue) => {
    const rating = message.myRating === value ? null : value;
    setReason('');
    setAskingFor(rating);
    rate.mutate({ ...target, rating });
  };

  const sendReason = () => {
    if (askingFor !== null && reason.trim().length > 0) {
      rate.mutate({ ...target, rating: askingFor, reason: reason.trim() });
    }
    setAskingFor(null);
  };

  return (
    <Popover
      open={askingFor !== null}
      onOpenChange={(open) => !open && setAskingFor(null)}
    >
      <PopoverAnchor asChild>
        <div className="flex w-fit items-center gap-0.5">
          {THUMBS.map(({ value, Icon }) => (
            <Button
              key={value}
              variant="ghost"
              size="icon"
              className="size-7 text-gray-11"
              aria-label={value === 'up' ? t('Good answer') : t('Bad answer')}
              aria-pressed={message.myRating === value}
              onClick={() => pick(value)}
            >
              <Icon
                className={cn(
                  'size-3.5',
                  message.myRating === value && 'fill-current text-accent-11',
                )}
              />
            </Button>
          ))}
          {rate.isError && (
            <span className="text-xs text-danger-11">
              {t('That did not go through. Please try again.')}
            </span>
          )}
        </div>
      </PopoverAnchor>
      <PopoverContent align="start" className="flex w-80 flex-col gap-3">
        <Textarea
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={REASON_MAX_LENGTH}
          rows={3}
          className="min-h-20 resize-none"
          aria-label={reasonQuestion(askingFor)}
          placeholder={reasonQuestion(askingFor)}
        />
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-gray-11">
            {t('Admins see your reason, not the chat.')}
          </p>
          <Button
            size="sm"
            onClick={sendReason}
            disabled={reason.trim().length === 0}
          >
            {t('Send')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function reasonQuestion(rating: ChatRatingValue | null): string {
  return rating === 'down'
    ? t('What went wrong? (optional)')
    : t('What was good? (optional)');
}

const REASON_MAX_LENGTH = 1000;
const THUMBS = [
  { value: 'up' as const, Icon: ThumbsUp },
  { value: 'down' as const, Icon: ThumbsDown },
];
