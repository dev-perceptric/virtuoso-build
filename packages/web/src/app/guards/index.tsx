import { lazy, Suspense, useEffect } from 'react';
import {
  Outlet,
  RouterProvider,
  createBrowserRouter,
  createMemoryRouter,
} from 'react-router-dom';

import { PageTitle } from '@/app/components/page-title';
import { authRoutes } from '@/app/routes/auth-routes';
import { platformRoutes } from '@/app/routes/platform-routes';
import { projectRoutes } from '@/app/routes/project-routes';
import { publicRoutes, templateRoutes } from '@/app/routes/public-routes';
import { RouteLoadingBar } from '@/components/custom/route-loading-bar';
import { useEmbedding } from '@/components/providers/embed-provider';
import { chatPanelUtils } from '@/features/workspace/lib/chat-panel-open';
import { lazyWithRetry } from '@/lib/lazy-with-retry';
import { routeLocation } from '@/lib/route-location';
import { shellHandles } from '@/lib/shell-handle';
import { vbAgentRoutes } from '@/vb/agents/vb-agent-routes';
import { vbApprovalRoutes } from '@/vb/approvals/vb-approval-routes';
import { vbChatRoutes } from '@/vb/chat/vb-chat-routes';
import { vbLibraryRoutes } from '@/vb/library/vb-library-routes';
import { vbSlackRoutes } from '@/vb/slack/vb-slack-routes';
import { vbPlatformRoutes } from '@/vb/vb-platform-routes';
import { vbAuthRoutes } from '@/vb/vb-sign-in-redirect';

import { AppShellRoute } from '../components/app-shell';
import { AppToaster } from '../components/app-toaster';
import { RouteErrorBoundary } from '../components/global-error-boundary';

import { DefaultRoute } from './default-route';
import { TokenCheckerWrapper } from './project-route-wrapper';

const AccountSettingsPage = lazyWithRetry(
  () =>
    import('@/app/routes/account-settings').then((m) => ({
      default: m.AccountSettingsPage,
    })),
  'account-settings',
);

const VbLicensesPage = lazyWithRetry(
  () =>
    import('@/vb/licenses/licenses-page').then((m) => ({
      default: m.VbLicensesPage,
    })),
  'vb-licenses',
);

const accountRoutes = [
  {
    path: '/account-settings',
    handle: shellHandles.project,
    element: (
      <PageTitle title="Account Settings">
        <Suspense fallback={<RouteLoadingBar />}>
          <AccountSettingsPage />
        </Suspense>
      </PageTitle>
    ),
  },
  {
    path: '/licenses',
    handle: shellHandles.project,
    element: (
      <PageTitle title="Licenses">
        <Suspense fallback={<RouteLoadingBar />}>
          <VbLicensesPage />
        </Suspense>
      </PageTitle>
    ),
  },
];

const CrashTestPage = import.meta.env.DEV
  ? lazy(() =>
      import('../routes/crash-test').then((m) => ({
        default: m.CrashTestPage,
      })),
    )
  : null;

const devRoutes =
  import.meta.env.DEV && CrashTestPage
    ? [
        {
          path: '/__crashtest',
          element: (
            <Suspense fallback={<RouteLoadingBar />}>
              <CrashTestPage />
            </Suspense>
          ),
        },
      ]
    : [];

const shellRoutes = [
  ...vbChatRoutes(),
  ...vbApprovalRoutes(),
  ...vbLibraryRoutes(),
  ...vbSlackRoutes(),
  ...vbAgentRoutes(),
  ...vbPlatformRoutes(),
  ...accountRoutes,
  ...projectRoutes,
  ...platformRoutes,
  ...templateRoutes,
  {
    path: '/projects/:projectId',
    handle: shellHandles.projectRedirect,
    element: (
      <TokenCheckerWrapper>
        <DefaultRoute></DefaultRoute>
      </TokenCheckerWrapper>
    ),
  },
  {
    path: '/*',
    handle: shellHandles.publicRedirect,
    element: (
      <PageTitle title="Redirect">
        <DefaultRoute></DefaultRoute>
      </PageTitle>
    ),
  },
];

const routes = [
  {
    element: <AppRoot />,
    errorElement: <RouteErrorBoundary />,
    children: [
      ...[...devRoutes, ...publicRoutes, ...vbAuthRoutes(authRoutes)].map(
        withErrorElement,
      ),
      {
        element: <AppShellRoute />,
        errorElement: <RouteErrorBoundary />,
        children: shellRoutes.map(withErrorElement),
      },
    ],
  },
];

export const memoryRouter = createMemoryRouter(routes);
const browserRouter = createBrowserRouter(routes);
routeLocation.track(memoryRouter);
routeLocation.track(browserRouter);

const ApRouter = () => {
  const { embedState } = useEmbedding();
  const router = embedState.isEmbedded ? memoryRouter : browserRouter;
  useEffect(() => chatPanelUtils.followRouter(router), [router]);
  return <RouterProvider router={router}></RouterProvider>;
};

export { ApRouter };

function AppRoot() {
  return (
    <>
      <Outlet />
      <AppToaster />
    </>
  );
}

function withErrorElement<T extends object>(route: T) {
  return { errorElement: <RouteErrorBoundary />, ...route };
}
