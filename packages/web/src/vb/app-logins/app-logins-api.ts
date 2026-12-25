import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api';

import { githubForm } from './github-form';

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
  notionUpdates(): Promise<NotionUpdatesAnswer> {
    return api.get<NotionUpdatesAnswer>(NOTION_UPDATES);
  },
  startNotionUpdatesOver(): Promise<NotionUpdatesAnswer> {
    return api.post<NotionUpdatesAnswer>(`${NOTION_UPDATES}/start-over`, {});
  },
  githubApp(): Promise<GithubAppAnswer> {
    return api.get<GithubAppAnswer>(GITHUB_APP);
  },
  githubForm(organization: string | undefined) {
    return api.post<{ address: string; manifest: string }>(
      `${GITHUB_APP}/form`,
      { organization },
    );
  },
  finishGithubApp(code: string): Promise<GithubAppAnswer> {
    return api.post<GithubAppAnswer>(GITHUB_APP, { code });
  },
  retireGithubApp(): Promise<void> {
    return api.delete<void>(GITHUB_APP);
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
  useNotionUpdates() {
    return useQuery({
      queryKey: [NOTION_UPDATES_KEY],
      queryFn: vbAppLoginsApi.notionUpdates,
      staleTime: 0,
      refetchInterval: (query) =>
        query.state.data?.setup?.isLive === false ? WAITING_POLL_MS : false,
    });
  },
  useStartNotionUpdatesOver() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: vbAppLoginsApi.startNotionUpdatesOver,
      onSuccess: (answer) =>
        queryClient.setQueryData([NOTION_UPDATES_KEY], answer),
    });
  },
  useGithubApp() {
    return useQuery({
      queryKey: [GITHUB_APP_KEY],
      queryFn: vbAppLoginsApi.githubApp,
      staleTime: 0,
    });
  },
  useCreateGithubApp() {
    return useChange(async (organization: string | undefined) => {
      const form = await vbAppLoginsApi.githubForm(organization);
      await vbAppLoginsApi.finishGithubApp(await githubForm.send(form));
    });
  },
  useRetireGithubApp() {
    return useChange<void>(vbAppLoginsApi.retireGithubApp);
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
        [LIST_KEY, CONNECT_KEY, KNOWLEDGE_STATUS_KEY, GITHUB_APP_KEY].map(
          (key) => queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
}

const LIST_KEY = 'vb-app-logins';
const CONNECT_KEY = 'oauth-apps';
const KNOWLEDGE_STATUS_KEY = 'vb-library-status';
const NOTION_UPDATES_KEY = 'vb-notion-updates';
const NOTION_UPDATES = '/v1/vb/library/notion/events-setup';
const GITHUB_APP_KEY = 'vb-github-app';
const GITHUB_APP = '/v1/vb/library/github/app';
const WAITING_POLL_MS = 3000;

type NotionUpdatesAnswer = {
  setup: {
    address: string;
    code: string | null;
    isLive: boolean;
    lastEventAt: string | null;
  } | null;
};

type GithubAppAnswer = { isOn: boolean; app: GithubApp | null };

export type GithubApp = {
  name: string;
  address: string;
  lastEventAt: string | null;
};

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
