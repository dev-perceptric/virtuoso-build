import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api';

export const vbAiUseApi = {
  summary(): Promise<AiUseSummary> {
    return api.get<AiUseSummary>('/v1/vb/ai-usage');
  },
  status(): Promise<AiUseStatus> {
    return api.get<AiUseStatus>('/v1/vb/ai-usage/status');
  },
  setLimit(limitUsd: number): Promise<AiUseSummary> {
    return api.post<AiUseSummary>('/v1/vb/ai-usage/limit', { limitUsd });
  },
  companies(): Promise<CompanyAiUse[]> {
    return api.get<CompanyAiUse[]>('/v1/vb/ai-usage/companies');
  },
  setCeiling({ platformId, ceilingUsd }: CeilingChange): Promise<void> {
    return api.post<void>(`/v1/vb/ai-usage/companies/${platformId}/ceiling`, {
      ceilingUsd,
    });
  },
};

export const vbAiUseHooks = {
  useStatus() {
    return useQuery({
      queryKey: [STATUS_KEY],
      queryFn: vbAiUseApi.status,
      staleTime: STATUS_STALE_MS,
    });
  },
  useEnabled(): boolean {
    return vbAiUseHooks.useStatus().data?.enabled ?? false;
  },
  useRefreshStatus() {
    const queryClient = useQueryClient();
    return () => queryClient.invalidateQueries({ queryKey: [STATUS_KEY] });
  },
  useSummary() {
    return useQuery({ queryKey: [SUMMARY_KEY], queryFn: vbAiUseApi.summary });
  },
  useCompanies({ enabled }: { enabled: boolean }) {
    return useQuery({
      queryKey: [COMPANIES_KEY],
      queryFn: vbAiUseApi.companies,
      enabled,
    });
  },
  useSetLimit() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: vbAiUseApi.setLimit,
      onSuccess: async (summary) => {
        queryClient.setQueryData([SUMMARY_KEY], summary);
        await queryClient.invalidateQueries({ queryKey: [STATUS_KEY] });
      },
    });
  },
  useSetCeiling() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: vbAiUseApi.setCeiling,
      onSuccess: async () => {
        await Promise.all(
          [SUMMARY_KEY, STATUS_KEY, COMPANIES_KEY].map((key) =>
            queryClient.invalidateQueries({ queryKey: [key] }),
          ),
        );
      },
    });
  },
};

const STATUS_KEY = 'vb-ai-use-status';
const SUMMARY_KEY = 'vb-ai-use';
const COMPANIES_KEY = 'vb-ai-use-companies';
const STATUS_STALE_MS = 60_000;

type CeilingChange = { platformId: string; ceilingUsd: number | null };

export type AiLimitState = 'ok' | 'near' | 'stopped';

export type AiUseStatus = { enabled: boolean; state: AiLimitState };

export type AiUseLine = {
  source: 'chat' | 'agent' | 'flow' | 'library';
  agentId: string | null;
  agentName: string | null;
  costUsd: number;
  calls: number;
};

export type AiUseSummary = {
  enabled: boolean;
  month: string;
  key: 'shared' | 'own' | 'none';
  state: AiLimitState;
  usedUsd: number;
  limitUsd: number;
  ceilingUsd: number;
  ownKeyUsd: number;
  unpricedCalls: number;
  lines: AiUseLine[];
};

export type CompanyAiUse = {
  platformId: string;
  name: string;
  usedUsd: number;
  ownKeyUsd: number;
  limitUsd: number;
  ceilingUsd: number;
  state: AiLimitState;
};
