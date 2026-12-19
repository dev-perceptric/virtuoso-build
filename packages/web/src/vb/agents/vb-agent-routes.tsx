import { Permission } from '@activepieces/core-utils';
import { ReactElement, Suspense } from 'react';

import { PageTitle } from '@/app/components/page-title';
import { RoutePermissionGuard } from '@/app/guards/permission-guard';
import { RouteLoadingBar } from '@/components/custom/route-loading-bar';
import { lazyWithRetry } from '@/lib/lazy-with-retry';
import { shellHandles } from '@/lib/shell-handle';

import { vbAuth } from '../auth/use-vb-session';

export function vbAgentRoutes<
  T extends { path: string; element: ReactElement },
>(routes: T[]): AgentRoute[] | T[] {
  if (!vbAuth.enabled()) {
    return routes;
  }
  return [
    route({
      path: '/agents',
      title: 'Agents',
      page: <VbAgentsListPage />,
      permission: Permission.READ_AGENT,
    }),
    route({
      path: '/agents/new',
      title: 'New agent',
      page: <VbAgentEditorPage />,
      permission: Permission.WRITE_AGENT,
    }),
    route({
      path: '/agents/:agentId/edit',
      title: 'Edit agent',
      page: <VbAgentEditorPage />,
      permission: Permission.WRITE_AGENT,
    }),
    route({
      path: '/agents/:agentId',
      title: 'Agent',
      page: <VbAgentPage />,
      permission: Permission.READ_AGENT,
    }),
  ];
}

function route({
  path,
  title,
  page,
  permission,
}: {
  path: string;
  title: string;
  page: ReactElement;
  permission: Permission;
}): AgentRoute {
  return {
    path,
    handle: shellHandles.project,
    element: (
      <RoutePermissionGuard requiredPermissions={[permission]}>
        <PageTitle title={title}>
          <Suspense fallback={<RouteLoadingBar />}>{page}</Suspense>
        </PageTitle>
      </RoutePermissionGuard>
    ),
  };
}

const VbAgentsListPage = lazyWithRetry(
  () => import('./index').then((m) => ({ default: m.VbAgentsListPage })),
  'vb-agents',
);
const VbAgentEditorPage = lazyWithRetry(
  () => import('./index').then((m) => ({ default: m.VbAgentEditorPage })),
  'vb-agent-editor',
);
const VbAgentPage = lazyWithRetry(
  () => import('./index').then((m) => ({ default: m.VbAgentPage })),
  'vb-agent',
);

type AgentRoute = {
  path: string;
  handle: typeof shellHandles.project;
  element: ReactElement;
};
