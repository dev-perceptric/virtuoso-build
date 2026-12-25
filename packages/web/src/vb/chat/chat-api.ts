import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

import { LibraryCitation } from '../library/library-api';

import { chatUtils } from './chat-utils';

export const vbChatApi = {
  list(projectId: string): Promise<ChatConversationSummary[]> {
    return api.get<ChatConversationSummary[]>('/v1/vb/chat/conversations', {
      projectId,
    });
  },
  get(id: string): Promise<ChatConversation> {
    return api.get<ChatConversation>(`/v1/vb/chat/conversations/${id}`);
  },
  create(projectId: string): Promise<ChatConversation> {
    return api.post<ChatConversation>('/v1/vb/chat/conversations', {
      projectId,
    });
  },
  send({ id, text }: { id: string; text: string }): Promise<ChatConversation> {
    return api.post<ChatConversation>(
      `/v1/vb/chat/conversations/${id}/messages`,
      { text },
    );
  },
  remove(id: string): Promise<void> {
    return api.delete<void>(`/v1/vb/chat/conversations/${id}`);
  },
  listMcpServers(projectId: string): Promise<ChatMcpServer[]> {
    return api.get<ChatMcpServer[]>('/v1/vb/chat/mcp-servers', { projectId });
  },
  addMcpServer(
    input: ChatMcpServerInput & { projectId: string },
  ): Promise<ChatMcpServer> {
    return api.post<ChatMcpServer>('/v1/vb/chat/mcp-servers', input);
  },
  removeMcpServer(id: string): Promise<void> {
    return api.delete<void>(`/v1/vb/chat/mcp-servers/${id}`);
  },
};

export const vbChatHooks = {
  useConversations() {
    const projectId = authenticationSession.getProjectId();
    return useQuery({
      queryKey: [CONVERSATIONS_KEY, projectId],
      queryFn: () => vbChatApi.list(projectId ?? ''),
      enabled: projectId !== null,
    });
  },
  useConversation({
    id,
    pollUntil,
  }: {
    id: string | undefined;
    pollUntil: number;
  }) {
    return useQuery({
      queryKey: [CONVERSATION_KEY, id],
      queryFn: () => vbChatApi.get(id ?? ''),
      enabled: id !== undefined,
      refetchInterval: (query) =>
        Date.now() < pollUntil && chatUtils.waitsForFollowUp(query.state.data)
          ? FOLLOW_UP_POLL_MS
          : false,
    });
  },
  useCreate() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: () =>
        vbChatApi.create(authenticationSession.getProjectId() ?? ''),
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: [CONVERSATIONS_KEY] }),
    });
  },
  useSend() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: vbChatApi.send,
      onSuccess: (conversation) => {
        queryClient.setQueryData(
          [CONVERSATION_KEY, conversation.id],
          conversation,
        );
        return queryClient.invalidateQueries({
          queryKey: [CONVERSATIONS_KEY],
        });
      },
    });
  },
  useRemove() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: vbChatApi.remove,
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: [CONVERSATIONS_KEY] }),
    });
  },
  useMcpServers() {
    const projectId = authenticationSession.getProjectId();
    return useQuery({
      queryKey: [MCP_SERVERS_KEY, projectId],
      queryFn: () => vbChatApi.listMcpServers(projectId ?? ''),
      enabled: projectId !== null,
    });
  },
  useAddMcpServer() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (input: ChatMcpServerInput) =>
        vbChatApi.addMcpServer({
          ...input,
          projectId: authenticationSession.getProjectId() ?? '',
        }),
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: [MCP_SERVERS_KEY] }),
    });
  },
  useRemoveMcpServer() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: vbChatApi.removeMcpServer,
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: [MCP_SERVERS_KEY] }),
    });
  },
};

const FOLLOW_UP_POLL_MS = 1500;
const CONVERSATIONS_KEY = 'vb-chat-conversations';
const CONVERSATION_KEY = 'vb-chat-conversation';
const MCP_SERVERS_KEY = 'vb-chat-mcp-servers';

export type ChatToolCall = { tool: string; ok: boolean };

export type ChatMessage = {
  role: 'user' | 'assistant';
  text: string;
  toolCalls: ChatToolCall[];
  approvals: string[];
  sources: LibraryCitation[];
  foundNothing: boolean;
  via: 'app' | 'slack';
  created: string;
};

export type ChatConversationSummary = {
  id: string;
  created: string;
  updated: string;
  projectId: string;
  userId: string;
  title: string;
};

export type ChatConversation = ChatConversationSummary & {
  messages: ChatMessage[];
};

export type ChatMcpServer = {
  id: string;
  name: string;
  url: string;
  hasToken: boolean;
};

export type ChatMcpServerInput = {
  name: string;
  url: string;
  token?: string;
};
