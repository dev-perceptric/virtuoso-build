import { ReactElement, Suspense } from 'react';

import { PageTitle } from '@/app/components/page-title';
import { PlatformAdminGuard } from '@/app/guards/platform-admin-guard';
import { RouteLoadingBar } from '@/components/custom/route-loading-bar';
import { lazyWithRetry } from '@/lib/lazy-with-retry';
import { shellHandles } from '@/lib/shell-handle';

export function vbPlatformRoutes(): PlatformRoute[] {
  return [
    platformRoute({
      path: '/platform/ai-use',
      title: 'AI use',
      page: <VbAiUsePage />,
    }),
    platformRoute({
      path: '/platform/app-logins',
      title: 'App logins',
      page: <VbAppLoginsPage />,
    }),
    platformRoute({
      path: '/platform/plan',
      title: 'Plan',
      page: <VbPlanPage />,
    }),
    platformRoute({
      path: '/platform/plans',
      title: 'Plans and payments',
      page: <VbPlansAdminPage />,
    }),
  ];
}

function platformRoute({ path, title, page }: PageParams): PlatformRoute {
  return {
    path,
    handle: shellHandles.platform,
    element: (
      <PlatformAdminGuard>
        <PageTitle title={title}>
          <Suspense fallback={<RouteLoadingBar />}>{page}</Suspense>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  };
}

const VbAiUsePage = lazyWithRetry(
  () =>
    import('./ai-use/ai-use-page').then((m) => ({ default: m.VbAiUsePage })),
  'vb-ai-use',
);

const VbAppLoginsPage = lazyWithRetry(
  () =>
    import('./app-logins/app-logins-page').then((m) => ({
      default: m.VbAppLoginsPage,
    })),
  'vb-app-logins',
);

const VbPlanPage = lazyWithRetry(
  () => import('./plans/plan-page').then((m) => ({ default: m.VbPlanPage })),
  'vb-plan',
);

const VbPlansAdminPage = lazyWithRetry(
  () =>
    import('./plans/plans-admin-page').then((m) => ({
      default: m.VbPlansAdminPage,
    })),
  'vb-plans-admin',
);

type PageParams = { path: string; title: string; page: ReactElement };

type PlatformRoute = {
  path: string;
  handle: typeof shellHandles.platform;
  element: ReactElement;
};
