import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

export const vbSlackApi = {
  status(projectId: string): Promise<SlackStatus> {
    return api.get<SlackStatus>(`${SLACK}/status`, { projectId });
  },
  startSignIn(kind: SlackSignInKind): Promise<{ url: string }> {
    return api.post<{ url: string }>(`${SLACK}/sign-in/${kind}`, {
      projectId: authenticationSession.getProjectId() ?? '',
    });
  },
  finishSignIn(answer: { code: string; state: string }): Promise<SlackSignIn> {
    return api.post<SlackSignIn>(`${SLACK}/connect`, answer);
  },
  disconnect(kind: SlackSignInKind): Promise<void> {
    return kind === 'me'
      ? api.delete<void>(`${SLACK}/me`)
      : api.delete<void>(`${SLACK}/workspace`, {
          projectId: authenticationSession.getProjectId() ?? '',
        });
  },
  setup(): Promise<SlackSetup> {
    return api.get<SlackSetup>(`${SLACK}/setup`);
  },
  saveSigningSecret(signingSecret: string): Promise<SlackSetup> {
    return api.post<SlackSetup>(`${SLACK}/setup`, { signingSecret });
  },
};

export const vbSlackHooks = {
  useStatus() {
    const projectId = authenticationSession.getProjectId();
    return useQuery({
      queryKey: [STATUS_KEY, projectId],
      queryFn: () => vbSlackApi.status(projectId ?? ''),
      enabled: projectId !== null,
    });
  },
  useStartSignIn() {
    return useMutation({
      mutationFn: vbSlackApi.startSignIn,
      onSuccess: ({ url }) => window.location.assign(url),
    });
  },
  useFinishSignIn({ code, state }: { code: string; state: string }) {
    return useQuery({
      queryKey: [SIGN_IN_KEY, state],
      queryFn: () => vbSlackApi.finishSignIn({ code, state }),
      enabled: code.length > 0 && state.length > 0,
      retry: false,
      staleTime: Infinity,
      refetchOnMount: false,
      refetchOnReconnect: false,
      refetchOnWindowFocus: false,
    });
  },
  useDisconnect() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: vbSlackApi.disconnect,
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: [STATUS_KEY] }),
    });
  },
  useSetup() {
    return useQuery({
      queryKey: [SETUP_KEY],
      queryFn: vbSlackApi.setup,
      staleTime: 0,
    });
  },
  useSaveSigningSecret() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: vbSlackApi.saveSigningSecret,
      onSuccess: (setup) => queryClient.setQueryData([SETUP_KEY], setup),
    });
  },
};

const SLACK = '/v1/vb/slack';
const STATUS_KEY = 'vb-slack-status';
const SIGN_IN_KEY = 'vb-slack-sign-in';
const SETUP_KEY = 'vb-slack-setup';

export type SlackSignInKind = 'me' | 'workspace';

export type SlackStatus = {
  isReady: boolean;
  canReply: boolean;
  canManage: boolean;
  me: { teamName: string } | null;
  workspace: { teamName: string; connectedBy: string | null } | null;
};

type SlackSignIn = {
  kind: SlackSignInKind;
  teamName: string;
  projectId: string;
};

type SlackSetup = {
  manifest: string;
  hasSigningSecret: boolean;
  lastEventAt: string | null;
};
