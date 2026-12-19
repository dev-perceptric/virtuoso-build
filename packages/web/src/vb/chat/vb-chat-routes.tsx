import { Permission } from '@activepieces/core-utils';
import { ReactElement, Suspense } from 'react';

import { PageTitle } from '@/app/components/page-title';
import { RoutePermissionGuard } from '@/app/guards/permission-guard';
import { RouteLoadingBar } from '@/components/custom/route-loading-bar';
import { lazyWithRetry } from '@/lib/lazy-with-retry';
import { shellHandles } from '@/lib/shell-handle';

export function vbChatRoutes(): ChatRoute[] {
  return [chatRoute('/chat'), chatRoute('/chat/:conversationId')];
}

function chatRoute(path: string): ChatRoute {
  return {
    path,
    handle: shellHandles.project,
    element: (
      <RoutePermissionGuard requiredPermissions={[Permission.WRITE_FLOW]}>
        <PageTitle title="Chat">
          <Suspense fallback={<RouteLoadingBar />}>
            <VbChatPage />
          </Suspense>
        </PageTitle>
      </RoutePermissionGuard>
    ),
  };
}

const VbChatPage = lazyWithRetry(
  () => import('./chat-page').then((m) => ({ default: m.VbChatPage })),
  'vb-chat',
);

type ChatRoute = {
  path: string;
  handle: typeof shellHandles.project;
  element: ReactElement;
};
