import { t } from 'i18next';
import { ThumbsDown, ThumbsUp } from 'lucide-react';

import { SettingsPanel } from '@/app/components/admin';
import { formatUtils } from '@/lib/format-utils';

import { vbChatHooks } from './chat-api';

export function ChatRatingsPanel() {
  const { data } = vbChatHooks.useRatings();
  if (data === undefined || !data.isOn) {
    return null;
  }
  return (
    <SettingsPanel title={t('Answer ratings in Chat')}>
      <div className="flex flex-col gap-4 py-2">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <span className="flex items-center gap-2">
            <ThumbsUp className="size-4 text-success-11" />
            {t('{count} good', { count: data.up })}
          </span>
          <span className="flex items-center gap-2">
            <ThumbsDown className="size-4 text-danger-11" />
            {t('{count} bad', { count: data.down })}
          </span>
          <span className="text-gray-11">
            {t('Last 30 days. Chats stay private.')}
          </span>
        </div>
        {data.latest.length > 0 && (
          <ul className="flex max-h-96 flex-col divide-y overflow-y-auto border-t">
            {data.latest.map((entry) => (
              <li key={entry.id} className="flex gap-3 py-3 text-sm">
                {entry.rating === 'up' ? (
                  <ThumbsUp
                    aria-label={t('Good answer')}
                    className="mt-0.5 size-4 shrink-0 text-success-11"
                  />
                ) : (
                  <ThumbsDown
                    aria-label={t('Bad answer')}
                    className="mt-0.5 size-4 shrink-0 text-danger-11"
                  />
                )}
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="[overflow-wrap:anywhere]">
                    {entry.reason ?? t('No reason given')}
                  </span>
                  <span className="text-xs text-gray-11">
                    {[
                      entry.personName,
                      entry.teamName,
                      formatUtils.formatDateToAgo(new Date(entry.updated)),
                    ].join(' · ')}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </SettingsPanel>
  );
}
