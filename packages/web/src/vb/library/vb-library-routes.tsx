import { Permission } from '@activepieces/core-utils';
import { ReactElement, Suspense } from 'react';

import { PageTitle } from '@/app/components/page-title';
import { RoutePermissionGuard } from '@/app/guards/permission-guard';
import { RouteLoadingBar } from '@/components/custom/route-loading-bar';
import { lazyWithRetry } from '@/lib/lazy-with-retry';
import { shellHandles } from '@/lib/shell-handle';

export function vbLibraryRoutes(): LibraryRoute[] {
  return [libraryRoute('/knowledge')];
}

function libraryRoute(path: string): LibraryRoute {
  return {
    path,
    handle: shellHandles.project,
    element: (
      <RoutePermissionGuard
        requiredPermissions={[Permission.READ_KNOWLEDGE_BASE]}
      >
        <PageTitle title="Knowledge">
          <Suspense fallback={<RouteLoadingBar />}>
            <VbLibraryPage />
          </Suspense>
        </PageTitle>
      </RoutePermissionGuard>
    ),
  };
}

const VbLibraryPage = lazyWithRetry(
  () => import('./library-page').then((m) => ({ default: m.VbLibraryPage })),
  'vb-library',
);

type LibraryRoute = {
  path: string;
  handle: typeof shellHandles.project;
  element: ReactElement;
};
