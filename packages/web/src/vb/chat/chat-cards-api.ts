import {
  AppConnectionStatus,
  FlowOperationType,
  FlowStatus,
  isFailedState,
  isFlowRunStateTerminal,
} from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { appConnectionsApi } from '@/features/connections/api/app-connections';
import { flowRunsApi } from '@/features/flow-runs/api/flow-runs-api';
import { flowsApi } from '@/features/flows/api/flows-api';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

export const vbChatCardsHooks = {
  useAutomation(flowId: string) {
    return useQuery({
      queryKey: [AUTOMATION_KEY, flowId],
      queryFn: () => api.get<ChatAutomation>(`${AUTOMATIONS}/${flowId}`),
      retry: false,
    });
  },
  useConnect(flowId: string) {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (request: { pieceName: string; externalId: string }) =>
        api.post<ChatAutomation>(
          `${AUTOMATIONS}/${flowId}/connection`,
          request,
        ),
      onSuccess: (automation) =>
        queryClient.setQueryData([AUTOMATION_KEY, flowId], automation),
    });
  },
  useSwitch(flowId: string) {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (change: 'publish' | 'off') =>
        flowsApi.update(
          flowId,
          change === 'publish'
            ? {
                type: FlowOperationType.LOCK_AND_PUBLISH,
                request: { status: FlowStatus.ENABLED },
              }
            : {
                type: FlowOperationType.CHANGE_STATUS,
                request: { status: FlowStatus.DISABLED },
              },
        ),
      onSettled: () =>
        queryClient.invalidateQueries({ queryKey: [AUTOMATION_KEY, flowId] }),
    });
  },
  useTest(flowId: string) {
    const [runId, setRunId] = useState<string | null>(null);
    const start = useMutation({
      mutationFn: () =>
        api.post<{ runId: string }>(`${AUTOMATIONS}/${flowId}/test`, {}),
      onSuccess: (run) => setRunId(run.runId),
    });
    const { data: run, isError } = useQuery({
      queryKey: [TEST_KEY, runId],
      queryFn: () => flowRunsApi.getPopulated(runId ?? ''),
      enabled: runId !== null,
      refetchInterval: (query) =>
        query.state.data !== undefined && hasEnded(query.state.data)
          ? false
          : TEST_POLL_MS,
    });
    const isRunning =
      start.isPending ||
      (runId !== null && !isError && (run === undefined || !hasEnded(run)));
    return {
      start: () => {
        setRunId(null);
        start.mutate();
      },
      isRunning,
      hasProblem: start.isError || isError,
      result:
        run === undefined || !hasEnded(run)
          ? null
          : {
              runId: run.id,
              worked: !isFailedState(run.status),
              failedStep: run.failedStep?.displayName ?? null,
            },
    };
  },
  useLogins({ pieceName, enabled }: { pieceName: string; enabled: boolean }) {
    const projectId = authenticationSession.getProjectId() ?? '';
    const queryClient = useQueryClient();
    const queryKey = [LOGINS_KEY, projectId, pieceName];
    const { data, isPending } = useQuery({
      queryKey,
      queryFn: async () => {
        const page = await appConnectionsApi.list({
          projectId,
          pieceName: [pieceName],
          limit: MAX_LOGINS,
        });
        return page.data.filter(
          (connection) => typeof connection.privateToUserId !== 'string',
        );
      },
      enabled,
    });
    return {
      logins: data ?? [],
      isPending,
      refresh: () => queryClient.invalidateQueries({ queryKey }),
    };
  },
  isWorking(status: AppConnectionStatus): boolean {
    return status === AppConnectionStatus.ACTIVE;
  },
};

function hasEnded({
  status,
}: Awaited<ReturnType<typeof flowRunsApi.getPopulated>>): boolean {
  return isFlowRunStateTerminal({ status, ignoreInternalError: false });
}

const AUTOMATIONS = '/v1/vb/chat/automations';
const AUTOMATION_KEY = 'vb-chat-automation';
const TEST_KEY = 'vb-chat-automation-test';
const LOGINS_KEY = 'vb-chat-logins';
const TEST_POLL_MS = 1000;
const MAX_LOGINS = 100;

export type ChatAutomation = {
  id: string;
  versionId: string;
  name: string;
  isOn: boolean;
  hasChanges: boolean;
  isReady: boolean;
  testBy: 'run' | 'form' | 'editor';
  steps: {
    name: string;
    label: string;
    appName: string | null;
    pieceName: string | null;
    needs: 'connection' | 'setup' | null;
    problem: string | null;
  }[];
  missingApps: { pieceName: string; appName: string }[];
};
