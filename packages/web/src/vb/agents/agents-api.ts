import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

export const vbAgentsApi = {
  list(projectId: string): Promise<AgentSummary[]> {
    return api.get<AgentSummary[]>('/v1/vb/agents', { projectId });
  },
  get(id: string): Promise<VbAgent> {
    return api.get<VbAgent>(`/v1/vb/agents/${id}`);
  },
  create(input: AgentInput & { projectId: string }): Promise<VbAgent> {
    return api.post<VbAgent>('/v1/vb/agents', input);
  },
  update({ id, input }: { id: string; input: AgentInput }): Promise<VbAgent> {
    return api.post<VbAgent>(`/v1/vb/agents/${id}`, input);
  },
  remove(id: string): Promise<void> {
    return api.delete<void>(`/v1/vb/agents/${id}`);
  },
  runs(id: string): Promise<VbAgentRun[]> {
    return api.get<VbAgentRun[]>(`/v1/vb/agents/${id}/runs`);
  },
  run(id: string): Promise<VbAgentRun> {
    return api.get<VbAgentRun>(`/v1/vb/agents/runs/${id}`);
  },
  start({ id, prompt }: { id: string; prompt: string }): Promise<VbAgentRun> {
    return api.post<VbAgentRun>(`/v1/vb/agents/${id}/runs`, { prompt });
  },
};

export const vbAgentsHooks = {
  useAgents() {
    const projectId = authenticationSession.getProjectId();
    return useQuery({
      queryKey: ['vb-agents', projectId],
      queryFn: () => vbAgentsApi.list(projectId ?? ''),
      enabled: projectId !== null,
    });
  },
  useAgent(id: string | undefined) {
    return useQuery({
      queryKey: ['vb-agent', id],
      queryFn: () => vbAgentsApi.get(id ?? ''),
      enabled: id !== undefined,
    });
  },
  useRuns(id: string) {
    return useQuery({
      queryKey: ['vb-agent-runs', id],
      queryFn: () => vbAgentsApi.runs(id),
      refetchInterval: (query) =>
        query.state.data?.some(
          (run) => run.status === 'running' || run.status === 'waiting',
        )
          ? RUNNING_POLL_MS
          : false,
    });
  },
  useSave(id: string | undefined) {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (input: AgentInput) =>
        id === undefined
          ? vbAgentsApi.create({
              ...input,
              projectId: authenticationSession.getProjectId() ?? '',
            })
          : vbAgentsApi.update({ id, input }),
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: ['vb-agents'] });
        await queryClient.invalidateQueries({ queryKey: ['vb-agent', id] });
      },
    });
  },
  useStart(id: string) {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (prompt: string) => vbAgentsApi.start({ id, prompt }),
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: ['vb-agent-runs', id],
        });
      },
    });
  },
};

const RUNNING_POLL_MS = 1500;

export type AgentTier = 'fast' | 'smart';

export type AgentToolRule = 'auto' | 'ask' | 'off';

export type AgentTool = {
  pieceName: string;
  pieceVersion: string;
  actionName: string;
  fixed: Record<string, unknown>;
  rule?: AgentToolRule;
};

export type AgentOutputField = {
  name: string;
  description: string;
  type: 'text' | 'number' | 'boolean';
};

export type AgentInput = {
  name: string;
  description: string;
  instructions: string;
  tier: AgentTier;
  tools: AgentTool[];
  outputFields: AgentOutputField[];
  maxSteps: number;
  searchesLibrary: boolean;
};

export type VbAgent = AgentInput & {
  id: string;
  created: string;
  updated: string;
  projectId: string;
  avatarSeed: string;
};

export type AgentSummary = VbAgent & {
  lastRun: { status: AgentRunStatus; created: string } | null;
  pieces: string[];
};

export type AgentRunStatus = 'running' | 'waiting' | 'succeeded' | 'failed';

export type TranscriptEntry =
  | { type: 'user'; text: string }
  | { type: 'text'; text: string }
  | { type: 'approval'; tool: string; approvalId: string }
  | {
      type: 'tool_call';
      tool: string;
      input: unknown;
      output: unknown;
      ok: boolean;
    };

export type VbAgentRun = {
  id: string;
  created: string;
  agentId: string;
  source: 'chat' | 'flow';
  prompt: string;
  status: AgentRunStatus;
  transcript: TranscriptEntry[];
  output: unknown;
  error: string | null;
  toolCalls: number;
  finished: string | null;
};

export const AGENT_LIMITS = {
  maxSteps: 25,
  defaultMaxSteps: 15,
  maxOutputFields: 12,
};
