import { Permission } from '@activepieces/core-utils';
import { ReactElement, Suspense } from 'react';
import { Navigate, useParams } from 'react-router-dom';

import { PageTitle } from '@/app/components/page-title';
import { RoutePermissionGuard } from '@/app/guards/permission-guard';
import { TokenCheckerWrapper } from '@/app/guards/project-route-wrapper';
import { RouteLoadingBar } from '@/components/custom/route-loading-bar';
import { lazyWithRetry } from '@/lib/lazy-with-retry';
import { shellHandles } from '@/lib/shell-handle';

export function vbSlackRoutes(): SlackRoute[] {
  return [
    slackRoute({ path: '/slack', page: <VbSlackPage /> }),
    slackRoute({ path: '/slack/return', page: <VbSlackReturnPage /> }),
    ...['/slack', '/approvals', '/chat/:conversationId'].map(linkFromSlack),
  ];
}

function slackRoute({
  path,
  page,
}: {
  path: string;
  page: ReactElement;
}): SlackRoute {
  return {
    path,
    handle: shellHandles.project,
    element: (
      <RoutePermissionGuard requiredPermissions={[Permission.WRITE_FLOW]}>
        <PageTitle title="Slack">
          <Suspense fallback={<RouteLoadingBar />}>{page}</Suspense>
        </PageTitle>
      </RoutePermissionGuard>
    ),
  };
}

function linkFromSlack(path: string): SlackRoute {
  return {
    path: `/projects/:projectId${path}`,
    handle: shellHandles.project,
    element: (
      <TokenCheckerWrapper>
        <OpenInTeam path={path} />
      </TokenCheckerWrapper>
    ),
  };
}

function OpenInTeam({ path }: { path: string }) {
  const { conversationId } = useParams<{ conversationId: string }>();
  return (
    <Navigate
      to={path.replace(':conversationId', conversationId ?? '')}
      replace
    />
  );
}

const VbSlackPage = lazyWithRetry(
  () => import('./slack-page').then((m) => ({ default: m.VbSlackPage })),
  'vb-slack',
);

const VbSlackReturnPage = lazyWithRetry(
  () =>
    import('./slack-return-page').then((m) => ({
      default: m.VbSlackReturnPage,
    })),
  'vb-slack-return',
);

type SlackRoute = {
  path: string;
  handle: typeof shellHandles.project;
  element: ReactElement;
};
