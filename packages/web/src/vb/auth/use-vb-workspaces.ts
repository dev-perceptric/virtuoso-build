import { useQuery } from '@tanstack/react-query';

import { vbAuth } from './use-vb-session';

export function useVbWorkspaces() {
  const store = vbAuth.store();
  return useQuery({
    queryKey: ['vb-workspaces'],
    queryFn: () => {
      if (store === null) {
        throw new Error('VirtuosoBuild sign-in is off');
      }
      return store.listWorkspaces();
    },
    enabled: store !== null,
    staleTime: WORKSPACES_STALE_MS,
  });
}

const WORKSPACES_STALE_MS = 60_000;
