import { t } from 'i18next';
import { ExternalLink } from 'lucide-react';

import { Button } from '@/components/ui/button';

import { vbAuth } from './auth/use-vb-session';

export function VbMembersNotice() {
  const store = vbAuth.store();
  if (store === null) {
    return null;
  }
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-sm text-gray-11">
        {t('Members and invites are managed in VirtuosoBuild.')}
      </p>
      <Button variant="outline" asChild>
        <a href={store.membersUrl()}>
          <ExternalLink className="size-4" />
          {t('Manage members in VirtuosoBuild')}
        </a>
      </Button>
    </div>
  );
}
