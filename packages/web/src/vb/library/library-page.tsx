import { Permission } from '@activepieces/core-utils';
import { t } from 'i18next';
import { BookOpen, FileText, Globe, Plus } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { getProjectName, projectCollectionUtils } from '@/features/projects';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { cn } from '@/lib/utils';

import { AddSourceDialog } from './add-source-dialog';
import { FindBox } from './find-box';
import { LibrarySource, vbLibraryHooks } from './library-api';
import { libraryUtils } from './library-utils';
import { SourceSheet } from './source-sheet';

export function VbLibraryPage() {
  const status = vbLibraryHooks.useStatus();
  if (status.isLoadingError) {
    return (
      <div className="p-10">
        <DataFetchErrorState
          entity={t('Knowledge')}
          onRetry={() => status.refetch()}
        />
      </div>
    );
  }
  if (status.data === undefined) {
    return <Skeleton className="m-10 h-64" />;
  }
  if (!status.data.enabled) {
    return (
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <BookOpen />
          </EmptyMedia>
          <EmptyTitle>{t('Knowledge is not turned on yet')}</EmptyTitle>
          <EmptyDescription>
            {t('The server operator can turn this on.')}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return <Library />;
}

function Library() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { data, isLoadingError, refetch } = vbLibraryHooks.useSources();
  const { checkAccess } = useAuthorization();
  const [openId, setOpenId] = useState<string | null>(null);
  const canAdd = checkAccess(Permission.WRITE_KNOWLEDGE_BASE);
  const adding = canAdd && searchParams.get(ADD_PARAM) !== null;
  const setAdding = (open: boolean) =>
    setSearchParams(open ? { [ADD_PARAM]: '' } : {}, { replace: true });
  const sources = data ?? [];
  const opened = sources.find((source) => source.id === openId) ?? null;
  const hasPages = sources.some((source) => source.pages > 0);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-10">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="text-2xl font-semibold tracking-tight">
              {t('Knowledge')}
            </h1>
            <p className="text-sm text-gray-11">
              {t(
                'What Chat and agents can search. Every answer links back to the page it came from.',
              )}
            </p>
          </div>
          {canAdd && sources.length > 0 && (
            <Button onClick={() => setAdding(true)}>
              <Plus className="size-4" />
              {t('Add a source')}
            </Button>
          )}
        </div>
        {isLoadingError ? (
          <DataFetchErrorState
            entity={t('sources')}
            onRetry={() => refetch()}
          />
        ) : data === undefined ? (
          <Skeleton className="h-64" />
        ) : sources.length === 0 ? (
          <NoSources onAdd={canAdd ? () => setAdding(true) : undefined} />
        ) : (
          <>
            {hasPages && <FindBox />}
            <SourceTable sources={sources} onOpen={setOpenId} />
          </>
        )}
      </div>
      <AddSourceDialog open={adding} onOpenChange={setAdding} />
      <SourceSheet
        source={opened}
        canChange={canAdd && (opened?.canChange ?? false)}
        onClose={() => setOpenId(null)}
      />
    </div>
  );
}

function NoSources({ onAdd }: { onAdd: (() => void) | undefined }) {
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <BookOpen />
        </EmptyMedia>
        <EmptyTitle>{t('Give Chat something to read')}</EmptyTitle>
        <EmptyDescription>
          {t(
            'Add your website or a few files. Then ask Chat about them and get answers with links.',
          )}
        </EmptyDescription>
      </EmptyHeader>
      {onAdd !== undefined && (
        <EmptyContent>
          <Button onClick={onAdd}>
            <Plus className="size-4" />
            {t('Add a source')}
          </Button>
        </EmptyContent>
      )}
    </Empty>
  );
}

function SourceTable({
  sources,
  onOpen,
}: {
  sources: LibrarySource[];
  onOpen: (id: string) => void;
}) {
  const { project } = projectCollectionUtils.useCurrentProject();
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('Source')}</TableHead>
            <TableHead className="hidden sm:table-cell">
              {t('Who can search it')}
            </TableHead>
            <TableHead>{t('Status')}</TableHead>
            <TableHead className="text-right">{t('Pages')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sources.map((source) => (
            <TableRow
              key={source.id}
              className="cursor-pointer"
              onClick={() => onOpen(source.id)}
            >
              <TableCell>
                <button
                  type="button"
                  className="flex min-w-0 items-center gap-2.5 text-left font-medium"
                  onClick={() => onOpen(source.id)}
                >
                  {source.kind === 'website' ? (
                    <Globe className="size-4 shrink-0 text-gray-11" />
                  ) : (
                    <FileText className="size-4 shrink-0 text-gray-11" />
                  )}
                  <span className="max-w-32 truncate sm:max-w-72">
                    {source.name}
                  </span>
                </button>
              </TableCell>
              <TableCell className="hidden text-gray-11 sm:table-cell">
                {libraryUtils.scopeText({
                  scope: source.scope,
                  projectName: getProjectName(project),
                })}
              </TableCell>
              <TableCell>
                <SourceStatus source={source} />
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {source.pages}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function SourceStatus({ source }: { source: LibrarySource }) {
  const percent = libraryUtils.percent(source);
  const note =
    source.status === 'ready' && source.error !== null
      ? libraryUtils.problemText(source.error)
      : source.status === 'ready' && source.failedPages > 0
      ? t('{count} files could not be read', { count: source.failedPages })
      : null;
  return (
    <div className="flex min-w-32 max-w-80 flex-col gap-1.5 whitespace-normal">
      <span className={cn(source.status === 'failed' && 'text-danger-11')}>
        {libraryUtils.statusText(source)}
      </span>
      {source.status === 'reading' && (
        <div
          role="progressbar"
          aria-label={t('Reading progress')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-1.5 w-40 overflow-hidden rounded-full bg-gray-4"
        >
          <div
            className="h-full rounded-full bg-accent-9 transition-[width]"
            style={{ width: `${percent}%` }}
          />
        </div>
      )}
      {note !== null && <span className="text-xs text-warning-11">{note}</span>}
    </div>
  );
}

const ADD_PARAM = 'add';
