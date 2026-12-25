import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect } from 'react';

import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

export const vbApprovalsApi = {
  list(projectId: string): Promise<Approval[]> {
    return api.get<Approval[]>('/v1/vb/approvals', { projectId });
  },
  status(projectId: string): Promise<ApprovalsStatus> {
    return api.get<ApprovalsStatus>('/v1/vb/approvals/status', { projectId });
  },
  get(id: string): Promise<Approval> {
    return api.get<Approval>(`/v1/vb/approvals/${id}`);
  },
  decide({ id, decision }: Decision): Promise<Approval> {
    return api.post<Approval>(`/v1/vb/approvals/${id}/${decision}`, {});
  },
};

export const vbApprovalsHooks = {
  useStatus() {
    const projectId = authenticationSession.getProjectId();
    return useQuery({
      queryKey: [STATUS_KEY, projectId],
      queryFn: () => vbApprovalsApi.status(projectId ?? ''),
      enabled: projectId !== null,
      refetchInterval: (query) =>
        query.state.data?.enabled === true ? STATUS_POLL_MS : false,
    });
  },
  useEnabled(): boolean {
    return vbApprovalsHooks.useStatus().data?.enabled ?? false;
  },
  useRefreshStatus(changedWith: string) {
    const queryClient = useQueryClient();
    useEffect(() => {
      queryClient
        .invalidateQueries({ queryKey: [STATUS_KEY] })
        .catch(() => undefined);
    }, [queryClient, changedWith]);
  },
  useList() {
    const projectId = authenticationSession.getProjectId();
    return useQuery({
      queryKey: [LIST_KEY, projectId],
      queryFn: () => vbApprovalsApi.list(projectId ?? ''),
      enabled: projectId !== null,
      refetchInterval: LIST_POLL_MS,
    });
  },
  useApprovals(ids: string[]) {
    return useQueries({
      queries: ids.map((id) => ({
        queryKey: [ONE_KEY, id],
        queryFn: () => vbApprovalsApi.get(id),
        retry: false,
        refetchInterval: (query: { state: { data?: Approval } }) =>
          query.state.data?.status === 'running' ? RUNNING_POLL_MS : false,
      })),
    });
  },
  useDecide() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: vbApprovalsApi.decide,
      onSuccess: async (approval) => {
        queryClient.setQueryData([ONE_KEY, approval.id], approval);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: [STATUS_KEY] }),
          queryClient.invalidateQueries({ queryKey: [LIST_KEY] }),
        ]);
      },
    });
  },
};

const STATUS_KEY = 'vb-approvals-status';
const LIST_KEY = 'vb-approvals';
const ONE_KEY = 'vb-approval';
const STATUS_POLL_MS = 20_000;
const LIST_POLL_MS = 10_000;
const RUNNING_POLL_MS = 1500;

type Decision = { id: string; decision: 'approve' | 'decline' };

type ApprovalsStatus = { enabled: boolean; pending: number };

export type ApprovalStatus =
  | 'pending'
  | 'running'
  | 'done'
  | 'failed'
  | 'declined'
  | 'expired';

export type Approval = {
  id: string;
  created: string;
  source: 'chat' | 'agent' | 'flow';
  conversationId: string | null;
  agentRunId: string | null;
  agentId: string | null;
  agentName: string | null;
  title: string;
  pieceName: string | null;
  connectionName: string | null;
  classification: string | null;
  details: { label: string; value: string }[];
  status: ApprovalStatus;
  decidedAt: string | null;
  expiresAt: string;
  error: string | null;
};
