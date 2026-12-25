import { Permission } from '@activepieces/core-utils';
import { t } from 'i18next';
import { BookOpen } from 'lucide-react';

import { ApSidebarItem } from '@/app/components/sidebar/ap-sidebar-item';
import { useAuthorization } from '@/hooks/authorization-hooks';

import { vbLibraryHooks } from './library-api';

export function KnowledgeNavItem() {
  const { checkAccess } = useAuthorization();
  const enabled = vbLibraryHooks.useEnabled();
  if (!enabled || !checkAccess(Permission.READ_KNOWLEDGE_BASE)) {
    return null;
  }
  return (
    <ApSidebarItem
      type="link"
      to="/knowledge"
      icon={BookOpen}
      label={t('Knowledge')}
    />
  );
}
