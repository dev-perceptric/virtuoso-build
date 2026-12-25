import { Permission } from '@activepieces/core-utils';
import { t } from 'i18next';
import { ShieldCheck } from 'lucide-react';

import { ApSidebarItem } from '@/app/components/sidebar/ap-sidebar-item';
import { useAuthorization } from '@/hooks/authorization-hooks';

import { vbApprovalsHooks } from './approvals-api';

export function ApprovalsNavItem() {
  const { checkAccess } = useAuthorization();
  const { data } = vbApprovalsHooks.useStatus();
  const pending = data?.pending ?? 0;
  if (
    !checkAccess(Permission.WRITE_RUN) ||
    (data?.enabled !== true && pending === 0)
  ) {
    return null;
  }
  return (
    <ApSidebarItem
      type="link"
      to="/approvals"
      icon={ShieldCheck}
      label={t('Approvals')}
      badge={
        pending > 0 ? (
          <span className="rounded-full bg-warning-3 px-1.5 text-xs font-medium text-warning-11">
            {pending}
          </span>
        ) : undefined
      }
    />
  );
}
