import { t } from 'i18next';
import { Download, ExternalLink } from 'lucide-react';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { getProjectName, projectCollectionUtils } from '@/features/projects';
import { api } from '@/lib/api';

import { LibraryPassage, PassageRequest, vbLibraryHooks } from './library-api';
import { libraryUtils } from './library-utils';

export function PassageSheet({
  request,
  onClose,
}: {
  request: PassageRequest | null;
  onClose: () => void;
}) {
  const { data, error, isLoadingError, refetch } =
    vbLibraryHooks.usePassage(request);
  const isGone =
    api.isError(error) && error.response?.status === api.httpStatus.NotFound;
  return (
    <Sheet open={request !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg">
        <SheetHeader className="border-b pr-12">
          <SheetDescription>{t('Source')}</SheetDescription>
          <SheetTitle className="text-lg break-words">
            {data?.title ?? (isGone ? t('This page is gone') : t('Loading…'))}
          </SheetTitle>
        </SheetHeader>
        {isGone ? (
          <p className="p-4 text-sm text-gray-11">
            {t('It was removed from Knowledge, or you can no longer see it.')}
          </p>
        ) : isLoadingError ? (
          <DataFetchErrorState entity={t('page')} onRetry={() => refetch()} />
        ) : data === undefined ? (
          <Skeleton className="m-4 h-48" />
        ) : (
          <Passage passage={data} />
        )}
      </SheetContent>
    </Sheet>
  );
}

function Passage({ passage }: { passage: LibraryPassage }) {
  const { project } = projectCollectionUtils.useCurrentProject();
  const download = vbLibraryHooks.useDownload();
  return (
    <div className="flex flex-col gap-4 p-4 text-sm">
      {passage.before !== null && (
        <p className="whitespace-pre-wrap break-words text-gray-11">
          {passage.before}
        </p>
      )}
      <p className="rounded-md border-l-4 border-accent-9 bg-accent-3 p-3 whitespace-pre-wrap break-words text-gray-12">
        {passage.hit}
      </p>
      {passage.after !== null && (
        <p className="whitespace-pre-wrap break-words text-gray-11">
          {passage.after}
        </p>
      )}
      {passage.url !== null && (
        <Button asChild variant="outline" className="w-fit">
          <a href={passage.url} target="_blank" rel="noreferrer noopener">
            <ExternalLink className="size-4" />
            {t('Open the page')}
          </a>
        </Button>
      )}
      {passage.hasFile && (
        <Button
          variant="outline"
          className="w-fit"
          loading={download.isPending}
          onClick={() =>
            download.mutate({
              documentId: passage.documentId,
              title: passage.title,
            })
          }
        >
          <Download className="size-4" />
          {t('Download the file')}
        </Button>
      )}
      <p className="border-t pt-4 text-xs text-gray-11">
        {t('From {name}, read {ago}. Who can search it: {scope}.', {
          name: passage.sourceName,
          ago: libraryUtils.ago(passage.lastSyncedAt),
          scope: libraryUtils.scopeText({
            scope: passage.scope,
            projectName: getProjectName(project),
          }),
        })}
      </p>
    </div>
  );
}
