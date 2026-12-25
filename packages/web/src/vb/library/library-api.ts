import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

import { libraryUtils } from './library-utils';

export const vbLibraryApi = {
  status(): Promise<LibraryAvailability> {
    return api.get<LibraryAvailability>(`${BASE}/status`);
  },
  list(projectId: string): Promise<LibrarySource[]> {
    return api.get<LibrarySource[]>(`${BASE}/sources`, { projectId });
  },
  addWebsite(input: NewWebsite & { projectId: string }) {
    return api.post<LibrarySource>(`${BASE}/sources/website`, input);
  },
  addFileSource(input: {
    projectId: string;
    name: string;
    scope: LibraryScope;
  }): Promise<LibrarySource> {
    return api.post<LibrarySource>(`${BASE}/sources/files`, input);
  },
  connectNotion(input: { projectId: string; code: string }) {
    return api.post<{ id: string }>(`${BASE}/notion/connect`, input);
  },
  notionChoices({
    place,
    projectId,
  }: {
    place: NotionPlace;
    projectId: string;
  }) {
    return 'sourceId' in place
      ? api.post<NotionChoices>(
          `${BASE}/sources/${place.sourceId}/notion/choices`,
          {},
        )
      : api.post<NotionChoices>(`${BASE}/notion/choices`, {
          projectId,
          loginId: place.loginId,
        });
  },
  addNotion(input: NewNotion & { projectId: string }) {
    return api.post<LibrarySource>(`${BASE}/sources/notion`, input);
  },
  notionConnection(id: string): Promise<NotionConnection> {
    return api.get<NotionConnection>(`${BASE}/sources/${id}/notion`);
  },
  changeNotion({ id, ...change }: NotionChange) {
    return api.post<LibrarySource>(`${BASE}/sources/${id}/notion`, change);
  },
  connect(input: { projectId: string; kind: ConnectedKind; code: string }) {
    return api.post<{ id: string }>(`${BASE}/connections`, input);
  },
  placeChoices(input: PlaceChoicesRequest & { projectId: string }) {
    return api.post<PlaceChoices>(`${BASE}/connections/choices`, input);
  },
  addConnected(input: NewConnected & { projectId: string }) {
    return api.post<LibrarySource>(`${BASE}/sources/connected`, input);
  },
  connection(id: string): Promise<LibraryConnection> {
    return api.get<LibraryConnection>(`${BASE}/sources/${id}/connection`);
  },
  changeConnected({ id, ...change }: ConnectedChange) {
    return api.post<LibrarySource>(`${BASE}/sources/${id}/connection`, change);
  },
  uploadFile({ sourceId, file }: { sourceId: string; file: File }) {
    const form = new FormData();
    form.append('file', file, file.name);
    return api.post<LibrarySource>(
      `${BASE}/sources/${sourceId}/files`,
      form,
      {},
      { 'Content-Type': 'multipart/form-data' },
    );
  },
  update({ id, change }: { id: string; change: SourceChange }) {
    return api.post<LibrarySource>(`${BASE}/sources/${id}`, change);
  },
  readAgain(id: string): Promise<LibrarySource> {
    return api.post<LibrarySource>(`${BASE}/sources/${id}/read-again`, {});
  },
  remove(id: string): Promise<void> {
    return api.delete<void>(`${BASE}/sources/${id}`);
  },
  documents(id: string): Promise<LibraryDocument[]> {
    return api.get<LibraryDocument[]>(`${BASE}/sources/${id}/documents`);
  },
  removeFile({ id, documentId }: { id: string; documentId: string }) {
    return api.delete<void>(`${BASE}/sources/${id}/documents/${documentId}`);
  },
  find(input: { projectId: string; query: string }): Promise<LibraryMatch[]> {
    return api.post<LibraryMatch[]>(`${BASE}/find`, input);
  },
  passage({ documentId, ...query }: PassageRequest & { projectId: string }) {
    return api.get<LibraryPassage>(
      `${BASE}/documents/${documentId}/passage`,
      query,
    );
  },
  file({ documentId, projectId }: { documentId: string; projectId: string }) {
    return api.get<Blob>(
      `${BASE}/documents/${documentId}/file`,
      { projectId },
      { responseType: 'blob' },
    );
  },
};

export const vbLibraryHooks = {
  useStatus() {
    return useQuery({
      queryKey: [STATUS_KEY],
      queryFn: vbLibraryApi.status,
      staleTime: Infinity,
    });
  },
  useEnabled(): boolean {
    return vbLibraryHooks.useStatus().data?.enabled ?? false;
  },
  useSources() {
    const projectId = authenticationSession.getProjectId();
    return useQuery({
      queryKey: [SOURCES_KEY, projectId],
      queryFn: () => vbLibraryApi.list(projectId ?? ''),
      enabled: projectId !== null,
      refetchInterval: (query) =>
        query.state.data?.some(libraryUtils.isBusy) ? BUSY_POLL_MS : false,
    });
  },
  useDocuments({ id, isBusy }: { id: string; isBusy: boolean }) {
    return useQuery({
      queryKey: [DOCUMENTS_KEY, id, isBusy],
      queryFn: () => vbLibraryApi.documents(id),
      placeholderData: keepPreviousData,
      refetchInterval: isBusy ? BUSY_POLL_MS : false,
    });
  },
  useAddWebsite() {
    return useSourceMutation((input: NewWebsite) =>
      vbLibraryApi.addWebsite({ ...input, projectId: currentProject() }),
    );
  },
  useConnectNotion() {
    return useMutation({
      mutationFn: (code: string) =>
        vbLibraryApi.connectNotion({ projectId: currentProject(), code }),
      meta: { inlineError: true },
    });
  },
  useNotionChoices(place: NotionPlace) {
    return useQuery({
      queryKey: [NOTION_CHOICES_KEY, place],
      queryFn: () =>
        vbLibraryApi.notionChoices({ place, projectId: currentProject() }),
      staleTime: 0,
      gcTime: 0,
      retry: false,
      refetchOnWindowFocus: false,
    });
  },
  useAddNotion() {
    return useSourceMutation((input: NewNotion) =>
      vbLibraryApi.addNotion({ ...input, projectId: currentProject() }),
    );
  },
  useNotionConnection(id: string) {
    return useQuery({
      queryKey: [NOTION_CONNECTION_KEY, id],
      queryFn: () => vbLibraryApi.notionConnection(id),
    });
  },
  useChangeNotion() {
    return useSourceMutation(vbLibraryApi.changeNotion);
  },
  useConnect() {
    return useMutation({
      mutationFn: (input: { kind: ConnectedKind; code: string }) =>
        vbLibraryApi.connect({ ...input, projectId: currentProject() }),
      meta: { inlineError: true },
    });
  },
  usePlaceChoices(request: PlaceChoicesRequest) {
    return useQuery({
      queryKey: [PLACE_CHOICES_KEY, request],
      queryFn: () =>
        vbLibraryApi.placeChoices({ ...request, projectId: currentProject() }),
      staleTime: 0,
      gcTime: 0,
      retry: false,
      refetchOnWindowFocus: 'always',
    });
  },
  useAddConnected() {
    return useSourceMutation((input: NewConnected) =>
      vbLibraryApi.addConnected({ ...input, projectId: currentProject() }),
    );
  },
  useConnection(id: string) {
    return useQuery({
      queryKey: [CONNECTION_KEY, id],
      queryFn: () => vbLibraryApi.connection(id),
    });
  },
  useChangeConnected() {
    return useSourceMutation(vbLibraryApi.changeConnected);
  },
  useAddFiles() {
    return useSourceMutation(addFiles);
  },
  useUpdate() {
    return useSourceMutation(vbLibraryApi.update);
  },
  useReadAgain() {
    return useSourceMutation(vbLibraryApi.readAgain);
  },
  useRemove() {
    return useSourceMutation(vbLibraryApi.remove);
  },
  useRemoveFile() {
    return useSourceMutation(vbLibraryApi.removeFile);
  },
  useFind(query: string) {
    const projectId = currentProject();
    return useQuery({
      queryKey: [FIND_KEY, projectId, query],
      queryFn: () => vbLibraryApi.find({ projectId, query }),
      enabled: query.length > 0,
      staleTime: 0,
      retry: false,
    });
  },
  usePassage(request: PassageRequest | null) {
    const projectId = currentProject();
    return useQuery({
      queryKey: [PASSAGE_KEY, projectId, request],
      queryFn: () =>
        vbLibraryApi.passage({
          documentId: request?.documentId ?? '',
          pieceId: request?.pieceId ?? undefined,
          projectId,
        }),
      enabled: request !== null,
      retry: false,
    });
  },
  useDownload() {
    return useMutation({
      mutationFn: ({ documentId }: { documentId: string; title: string }) =>
        vbLibraryApi.file({ documentId, projectId: currentProject() }),
      onSuccess: (blob, { title }) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = title;
        link.click();
        URL.revokeObjectURL(url);
      },
    });
  },
};

function useSourceMutation<Input, Output>(
  mutationFn: (input: Input) => Promise<Output>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    meta: { inlineError: true },
    onSettled: () =>
      Promise.all(
        [
          SOURCES_KEY,
          DOCUMENTS_KEY,
          FIND_KEY,
          NOTION_CONNECTION_KEY,
          CONNECTION_KEY,
        ].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      ),
  });
}

async function addFiles({
  sourceId,
  name,
  scope,
  files,
}: NewFiles): Promise<RefusedFile[]> {
  const id =
    sourceId ??
    (
      await vbLibraryApi.addFileSource({
        projectId: currentProject(),
        name,
        scope,
      })
    ).id;
  const refused: RefusedFile[] = [];
  for (const file of files) {
    try {
      await vbLibraryApi.uploadFile({ sourceId: id, file });
    } catch (error) {
      refused.push({ name: file.name, code: libraryUtils.codeOf(error) });
    }
  }
  if (sourceId === undefined && refused.length === files.length) {
    await vbLibraryApi.remove(id);
  }
  return refused;
}

function currentProject(): string {
  return authenticationSession.getProjectId() ?? '';
}

const BASE = '/v1/vb/library';
const STATUS_KEY = 'vb-library-status';
const SOURCES_KEY = 'vb-library-sources';
const DOCUMENTS_KEY = 'vb-library-documents';
const FIND_KEY = 'vb-library-find';
const PASSAGE_KEY = 'vb-library-passage';
const NOTION_CHOICES_KEY = 'vb-library-notion-choices';
const NOTION_CONNECTION_KEY = 'vb-library-notion-connection';
const PLACE_CHOICES_KEY = 'vb-library-place-choices';
const CONNECTION_KEY = 'vb-library-connection';
const BUSY_POLL_MS = 2000;

export type LibraryAvailability = {
  enabled: boolean;
  findsMeaning: boolean;
  notion: { clientId: string; isLive: boolean } | null;
  github: { clientId: string; installAddress: string; isLive: boolean } | null;
  confluence: { clientId: string; scope: string } | null;
};

export type ConnectedKind = 'github' | 'confluence';
export type LibraryKind = 'website' | 'files' | 'notion' | ConnectedKind;
export type LibraryScope = 'team' | 'company';
export type LibraryRefresh = 'daily' | 'weekly' | 'never';
export type LibraryStatus = 'waiting' | 'reading' | 'ready' | 'failed';

export type LibrarySource = {
  id: string;
  created: string;
  projectId: string;
  kind: LibraryKind;
  name: string;
  url: string | null;
  scope: LibraryScope;
  refresh: LibraryRefresh;
  status: LibraryStatus;
  error: string | null;
  pagesFound: number;
  pagesRead: number;
  lastSyncedAt: string | null;
  pages: number;
  failedPages: number;
  canChange: boolean;
};

export type LibraryDocument = {
  id: string;
  title: string;
  url: string | null;
  fileId: string | null;
  status: LibraryStatus;
  error: string | null;
};

export type LibraryMatch = {
  pieceId: string;
  documentId: string;
  title: string;
  heading: string;
  text: string;
  url: string | null;
  kind: LibraryKind;
  sourceName: string;
};

export type LibraryPassage = {
  documentId: string;
  title: string;
  url: string | null;
  hasFile: boolean;
  kind: LibraryKind;
  sourceName: string;
  scope: LibraryScope;
  lastSyncedAt: string | null;
  before: string | null;
  hit: string;
  after: string | null;
};

export type LibraryCitation = {
  number: number;
  documentId: string | null;
  pieceId: string | null;
  title: string;
  kind: LibraryKind | 'slack';
  url: string | null;
};

export type PassageRequest = { documentId: string; pieceId?: string | null };

export type RefusedFile = { name: string; code: string };

type NewWebsite = { url: string; scope: LibraryScope; refresh: LibraryRefresh };

type NotionPage = { id: string; type: 'page' | 'data_source'; title: string };

export type NotionPlace = { loginId: string } | { sourceId: string };

export type NotionChoices = {
  workspaceName: string;
  pages: NotionPage[];
  chosen: string[];
  isCutOff: boolean;
};

export type NotionConnection = {
  workspaceName: string;
  connectedBy: string | null;
  isMine: boolean;
  pages: NotionPage[];
};

type NewNotion = {
  loginId: string;
  pageIds: string[];
  name: string;
  scope: LibraryScope;
};

type NotionChange = { id: string; loginId?: string; pageIds: string[] };

export type LibraryPlace = {
  id: string;
  title: string;
  groupId: string;
  groupName: string;
  url: string;
  isPrivate: boolean;
};

export type PlaceChoices = {
  accountName: string;
  places: LibraryPlace[];
  chosen: string[];
  isCutOff: boolean;
};

export type LibraryConnection = {
  kind: ConnectedKind;
  accountName: string;
  connectedBy: string | null;
  places: LibraryPlace[];
};

type PlaceChoicesRequest = {
  kind: ConnectedKind;
  loginId: string;
  sourceId?: string;
};

type NewConnected = {
  kind: ConnectedKind;
  loginId: string;
  placeIds: string[];
  name: string;
  scope: LibraryScope;
};

type ConnectedChange = { id: string; loginId: string; placeIds: string[] };

type NewFiles = {
  sourceId?: string;
  name: string;
  scope: LibraryScope;
  files: File[];
};

type SourceChange = {
  name?: string;
  scope?: LibraryScope;
  refresh?: LibraryRefresh;
};
