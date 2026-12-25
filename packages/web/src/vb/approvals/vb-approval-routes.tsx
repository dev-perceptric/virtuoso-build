import { Permission } from '@activepieces/core-utils';
import { ReactElement, Suspense } from 'react';

import { PageTitle } from '@/app/components/page-title';
import { RoutePermissionGuard } from '@/app/guards/permission-guard';
import { RouteLoadingBar } from '@/components/custom/route-loading-bar';
import { lazyWithRetry } from '@/lib/lazy-with-retry';
import { shellHandles } from '@/lib/shell-handle';

export function vbApprovalRoutes(): ApprovalRoute[] {
  return [approvalRoute('/approvals')];
}

function approvalRoute(path: string): ApprovalRoute {
  return {
    path,
    handle: shellHandles.project,
    element: (
      <RoutePermissionGuard requiredPermissions={[Permission.WRITE_RUN]}>
        <PageTitle title="Approvals">
          <Suspense fallback={<RouteLoadingBar />}>
            <VbApprovalsPage />
          </Suspense>
        </PageTitle>
      </RoutePermissionGuard>
    ),
  };
}

const VbApprovalsPage = lazyWithRetry(
  () =>
    import('./approvals-page').then((m) => ({ default: m.VbApprovalsPage })),
  'vb-approvals',
);

type ApprovalRoute = {
  path: string;
  handle: typeof shellHandles.project;
  element: ReactElement;
};
