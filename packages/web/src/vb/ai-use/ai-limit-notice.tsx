import { t } from 'i18next';
import { Link } from 'react-router-dom';

import { useIsPlatformAdmin } from '@/hooks/authorization-hooks';
import { cn } from '@/lib/utils';

import { vbAiUseHooks } from './ai-use-api';

export function AiLimitNotice() {
  const { data } = vbAiUseHooks.useStatus();
  const isAdmin = useIsPlatformAdmin();
  if (data === undefined || !data.enabled || data.state === 'ok') {
    return null;
  }
  const stopped = data.state === 'stopped';
  return (
    <div
      role="status"
      className={cn(
        'flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-md px-3 py-2 text-sm',
        stopped ? 'bg-danger-3 text-danger-11' : 'bg-warning-3 text-warning-11',
      )}
    >
      <span>
        {stopped
          ? t('Your company has used its AI limit for this month.')
          : t('Your company has used over 80% of its AI limit for this month.')}
      </span>
      {isAdmin && (
        <Link to="/platform/ai-use" className="font-medium underline">
          {t('See AI use')}
        </Link>
      )}
    </div>
  );
}
