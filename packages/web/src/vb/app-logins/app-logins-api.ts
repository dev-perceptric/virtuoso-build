import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api';

export const vbAppLoginsApi = {
  list(): Promise<AppLoginService[]> {
    return api.get<AppLoginService[]>('/v1/vb/app-logins');
  },
  clients(): Promise<Record<string, { clientId: string }>> {
    return api.get<Record<string, { clientId: string }>>(
      '/v1/vb/app-logins/clients',
    );
  },
  save(login: AppLoginInput): Promise<void> {
    return api.post<void>('/v1/vb/app-logins', login);
  },
  retire(host: string): Promise<void> {
    return api.delete<void>(`/v1/vb/app-logins/${host}`);
  },
};

export const vbAppLoginsHooks = {
  useList({ enabled }: { enabled: boolean }) {
    return useQuery({
      queryKey: [LIST_KEY],
      queryFn: vbAppLoginsApi.list,
      enabled,
    });
  },
  useSave() {
    return useChange(vbAppLoginsApi.save);
  },
  useRetire() {
    return useChange(vbAppLoginsApi.retire);
  },
};

function useChange<T>(mutationFn: (input: T) => Promise<void>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: async () => {
      await Promise.all(
        [LIST_KEY, CONNECT_KEY].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
}

const LIST_KEY = 'vb-app-logins';
const CONNECT_KEY = 'oauth-apps';

export type AppLoginInput = {
  host: string;
  clientId: string;
  clientSecret: string;
};

export type AppLoginService = {
  host: string;
  name: string;
  apps: { displayName: string; logoUrl: string }[];
  clientId: string | null;
};
