import {
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect } from 'react';

import { useSocket } from '@/components/providers/socket-provider';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

import { LibraryCitation } from '../library/library-api';

import { chatUtils } from './chat-utils';

export const vbChatApi = {
  list(projectId: string): Promise<ChatConversationSummary[]> {
    return api.get<ChatConversationSummary[]>(CONVERSATIONS, {
      projectId,
    });
  },
  status(projectId: string): Promise<ChatStatus> {
    return api.get<ChatStatus>('/v1/vb/chat/status', { projectId });
  },
  candidates(projectId: string): Promise<ChatCandidate[]> {
    return api.get<ChatCandidate[]>('/v1/vb/chat/people', { projectId });
  },
  ratings(): Promise<ChatRatingsSummary> {
    return api.get<ChatRatingsSummary>('/v1/vb/chat/ratings');
  },
  get({ id, since }: ConversationRequest): Promise<ChatConversation> {
    return api.get<ChatConversation>(`${CONVERSATIONS}/${id}`, { since });
  },
  create(projectId: string): Promise<ChatConversation> {
    return api.post<ChatConversation>(CONVERSATIONS, {
      projectId,
    });
  },
  send({ id, ...question }: ChatQuestion): Promise<ChatConversation> {
    return api.post<ChatConversation>(
      `${CONVERSATIONS}/${id}/messages`,
      question,
    );
  },
  stop({ id, messageId }: MessageRequest): Promise<void> {
    return api.post<void>(
      `${CONVERSATIONS}/${id}/messages/${messageId}/stop`,
      {},
    );
  },
  rate({ id, messageId, rating, reason }: RateRequest): Promise<void> {
    return api.post<void>(
      `${CONVERSATIONS}/${id}/messages/${messageId}/rating`,
      { rating, reason },
    );
  },
  addPeople({ id, userIds }: AddPeopleRequest): Promise<ChatConversation> {
    return api.post<ChatConversation>(`${CONVERSATIONS}/${id}/people`, {
      userIds,
    });
  },
  removePerson({ id, userId }: PersonRequest): Promise<void> {
    return api.delete<void>(`${CONVERSATIONS}/${id}/people/${userId}`);
  },
  uploadFile({ id, file }: { id: string; file: File }): Promise<ChatFile> {
    const form = new FormData();
    form.append('file', file, file.name);
    return api.post<ChatFile>(
      `${CONVERSATIONS}/${id}/files`,
      form,
      {},
      { 'Content-Type': 'multipart/form-data' },
    );
  },
  downloadFile({ id, fileId }: { id: string; fileId: string }): Promise<Blob> {
    return api.get<Blob>(
      `${CONVERSATIONS}/${id}/files/${fileId}`,
      {},
      { responseType: 'blob' },
    );
  },
  remove(id: string): Promise<void> {
    return api.delete<void>(`${CONVERSATIONS}/${id}`);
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
  useStatus(): ChatStatus {
    const projectId = authenticationSession.getProjectId();
    const { data } = useQuery({
      queryKey: [STATUS_KEY, projectId],
      queryFn: () => vbChatApi.status(projectId ?? ''),
      enabled: projectId !== null,
      staleTime: STATUS_FRESH_MS,
    });
    return data ?? SWITCHED_OFF;
  },
  useCandidates() {
    const projectId = authenticationSession.getProjectId();
    const { canInvite } = vbChatHooks.useStatus();
    return useQuery({
      queryKey: [PEOPLE_KEY, projectId],
      queryFn: () => vbChatApi.candidates(projectId ?? ''),
      enabled: projectId !== null && canInvite,
      staleTime: STATUS_FRESH_MS,
    });
  },
  useRatings() {
    return useQuery({
      queryKey: [RATINGS_KEY],
      queryFn: () => vbChatApi.ratings(),
    });
  },
  useConversation({
    id,
    pollUntil,
  }: {
    id: string | undefined;
    pollUntil: number;
  }) {
    const queryClient = useQueryClient();
    const queryKey = [CONVERSATION_KEY, id];
    return useQuery({
      queryKey,
      queryFn: async () => {
        const since =
          queryClient.getQueryData<ChatConversation>(queryKey)?.readAt;
        const changes = await vbChatApi.get({ id: id ?? '', since });
        return chatUtils.merge({
          before: queryClient.getQueryData<ChatConversation>(queryKey),
          changes,
        });
      },
      enabled: id !== undefined,
      retry: (count, error) => !isGone(error) && count < MAX_RETRIES,
      refetchInterval: (query) => {
        if (isGone(query.state.error)) {
          return false;
        }
        const conversation = query.state.data;
        const waits =
          chatUtils.isWriting(conversation) ||
          (Date.now() < pollUntil && chatUtils.waitsForFollowUp(conversation));
        if (waits) {
          return FOLLOW_UP_POLL_MS;
        }
        return chatUtils.isShared(conversation) ? SHARED_POLL_MS : false;
      },
    });
  },
  useLiveChanges(openId: string | undefined) {
    const queryClient = useQueryClient();
    const socket = useSocket();
    useEffect(() => {
      const state: { timer: ReturnType<typeof setTimeout> | null } = {
        timer: null,
      };
      const refreshList = () => {
        state.timer = null;
        refresh({ queryClient, queryKey: [CONVERSATIONS_KEY] });
      };
      const onChanged = ({ conversationId }: { conversationId: string }) => {
        if (conversationId === openId) {
          refresh({
            queryClient,
            queryKey: [CONVERSATION_KEY, conversationId],
          });
        }
        state.timer ??= setTimeout(refreshList, LIST_REFRESH_MS);
      };
      socket.on(CHANGED_EVENT, onChanged);
      return () => {
        socket.off(CHANGED_EVENT, onChanged);
        if (state.timer !== null) {
          clearTimeout(state.timer);
        }
      };
    }, [queryClient, socket, openId]);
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
      onSuccess: (conversation) => keep({ queryClient, conversation }),
    });
  },
  useStop() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: vbChatApi.stop,
      onSuccess: (_, { id }) =>
        queryClient.invalidateQueries({ queryKey: [CONVERSATION_KEY, id] }),
    });
  },
  useRate() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: vbChatApi.rate,
      onSuccess: (_, { id, messageId, rating }) =>
        queryClient.setQueryData<ChatConversation>(
          [CONVERSATION_KEY, id],
          (conversation) =>
            conversation === undefined
              ? undefined
              : {
                  ...conversation,
                  messages: conversation.messages.map((message) =>
                    message.id === messageId
                      ? { ...message, myRating: rating }
                      : message,
                  ),
                },
        ),
    });
  },
  useAddPeople() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: vbChatApi.addPeople,
      onSuccess: (conversation) => keep({ queryClient, conversation }),
    });
  },
  useRemovePerson() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: vbChatApi.removePerson,
      onSuccess: async (_, { id, userId }) => {
        const isLeaving = userId === authenticationSession.getCurrentUserId();
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: [CONVERSATIONS_KEY] }),
          ...(isLeaving
            ? []
            : [
                queryClient.invalidateQueries({
                  queryKey: [CONVERSATION_KEY, id],
                }),
              ]),
        ]);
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

export function isGone(error: unknown): boolean {
  return (
    api.isError(error) &&
    (error.response?.status === api.httpStatus.NotFound ||
      error.response?.status === api.httpStatus.Forbidden)
  );
}

function keep({
  queryClient,
  conversation,
}: {
  queryClient: QueryClient;
  conversation: ChatConversation;
}): Promise<void> {
  queryClient.setQueryData<ChatConversation>(
    [CONVERSATION_KEY, conversation.id],
    (before) => chatUtils.merge({ before, changes: conversation }),
  );
  return queryClient.invalidateQueries({ queryKey: [CONVERSATIONS_KEY] });
}

function refresh({
  queryClient,
  queryKey,
}: {
  queryClient: QueryClient;
  queryKey: string[];
}): void {
  queryClient.invalidateQueries({ queryKey }).catch(() => undefined);
}

const SWITCHED_OFF: ChatStatus = {
  isOn: false,
  canInvite: false,
  needsTeam: false,
};
const FOLLOW_UP_POLL_MS = 1500;
const SHARED_POLL_MS = 15_000;
const LIST_REFRESH_MS = 1000;
const STATUS_FRESH_MS = 60_000;
const MAX_RETRIES = 3;
const CHANGED_EVENT = 'VB_CHAT_CHANGED';
const CONVERSATIONS = '/v1/vb/chat/conversations';
const STATUS_KEY = 'vb-chat-status';
const PEOPLE_KEY = 'vb-chat-people';
const RATINGS_KEY = 'vb-chat-ratings';
const CONVERSATIONS_KEY = 'vb-chat-conversations';
const CONVERSATION_KEY = 'vb-chat-conversation';
const MCP_SERVERS_KEY = 'vb-chat-mcp-servers';

export type ChatToolCall = { tool: string; ok: boolean };

export type ChatFile = { id: string; name: string; size: number };

export type ChatRatingValue = 'up' | 'down';

export type ChatCardQuestion = {
  question: string;
  options: { label: string; detail?: string }[];
  many: boolean;
  allowOther: boolean;
};

export type ChatCard =
  | { type: 'connect'; pieceName: string; appName: string; why: string }
  | { type: 'questions'; questions: ChatCardQuestion[] }
  | { type: 'automation'; flowId: string; name: string };

export type ChatMessage = {
  id: string;
  position: number;
  userId: string | null;
  status: 'writing' | 'done' | 'stopped' | 'failed';
  doing: string | null;
  files: ChatFile[];
  myRating: ChatRatingValue | null;
  role: 'user' | 'assistant';
  text: string;
  toolCalls: ChatToolCall[];
  approvals: string[];
  sources: LibraryCitation[];
  cards: ChatCard[];
  foundNothing: boolean;
  via: 'app' | 'slack';
  created: string;
};

export type ChatCandidate = {
  userId: string;
  name: string;
  email: string;
  imageUrl: string | null;
};

export type ChatPerson = ChatCandidate & {
  kind: 'owner' | 'member' | 'past';
  addedAt: string | null;
  addedByUserId: string | null;
};

export type ChatConversation = ChatConversationBase & {
  messages: ChatMessage[];
  people: ChatPerson[];
  readAt: string;
};

export type ChatConversationSummary = ChatConversationBase & {
  isShared: boolean;
  isNew: boolean;
  ownerName: string | null;
};

export type ChatStatus = {
  isOn: boolean;
  canInvite: boolean;
  needsTeam: boolean;
};

export type ChatRatingsSummary = {
  isOn: boolean;
  up: number;
  down: number;
  latest: {
    id: string;
    updated: string;
    rating: ChatRatingValue;
    reason: string | null;
    personName: string;
    teamName: string;
  }[];
};

export type ChatQuestion = {
  id: string;
  text: string;
  wantsAnswer?: boolean;
  fileIds?: string[];
  agentId?: string;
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

type ChatConversationBase = {
  id: string;
  created: string;
  updated: string;
  projectId: string;
  userId: string;
  title: string;
};

type ConversationRequest = { id: string; since: string | undefined };
type MessageRequest = { id: string; messageId: string };
type RateRequest = MessageRequest & {
  rating: ChatRatingValue | null;
  reason?: string;
};
type AddPeopleRequest = { id: string; userIds: string[] };
type PersonRequest = { id: string; userId: string };
