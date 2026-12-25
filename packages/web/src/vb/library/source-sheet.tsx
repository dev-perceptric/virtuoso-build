import { t } from 'i18next';
import { ExternalLink, FileText, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { ChangeEvent, useRef, useState } from 'react';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';

import { ACCEPTED, RefusedFiles } from './add-source-dialog';
import { ConnectionSettings } from './connected-places';
import { connectedServices } from './connected-services';
import {
  LibraryDocument,
  LibraryKind,
  LibrarySource,
  RefusedFile,
  vbLibraryHooks,
} from './library-api';
import { libraryUtils } from './library-utils';
import { NotionSettings } from './notion-pages';
import { RefreshPicker } from './refresh-picker';
import { ScopePicker } from './scope-picker';

export function SourceSheet({
  source,
  canChange,
  onClose,
}: {
  source: LibrarySource | null;
  canChange: boolean;
  onClose: () => void;
}) {
  return (
    <Sheet open={source !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg">
        {source !== null && (
          <>
            <SheetHeader className="border-b pr-12">
              <SheetTitle className="text-lg break-words">
                {source.name}
              </SheetTitle>
              <SheetDescription>
                {libraryUtils.statusText(source)}
              </SheetDescription>
            </SheetHeader>
            <SourceDetails
              key={source.id}
              source={source}
              canChange={canChange}
              onRemoved={onClose}
            />
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function SourceDetails({
  source,
  canChange,
  onRemoved,
}: {
  source: LibrarySource;
  canChange: boolean;
  onRemoved: () => void;
}) {
  const update = vbLibraryHooks.useUpdate();
  const readAgain = vbLibraryHooks.useReadAgain();
  const remove = vbLibraryHooks.useRemove();
  const isBusy = libraryUtils.isBusy(source);
  return (
    <div className="flex flex-col gap-6 p-4">
      {source.status === 'ready' && source.error !== null && (
        <p className="rounded-md bg-warning-3 p-3 text-sm text-warning-11">
          {libraryUtils.problemText(source.error)}
        </p>
      )}
      {!canChange && (
        <p className="text-sm text-gray-11">
          {t('This source belongs to another project, so you can only look.')}
        </p>
      )}
      <ScopePicker
        value={source.scope}
        disabled={!canChange || update.isPending}
        onChange={(scope) =>
          update.mutate({ id: source.id, change: { scope } })
        }
      />
      {source.kind === 'website' && (
        <RefreshPicker
          value={source.refresh}
          disabled={!canChange || update.isPending}
          onChange={(refresh) =>
            update.mutate({ id: source.id, change: { refresh } })
          }
        />
      )}
      {source.kind === 'notion' && canChange && (
        <NotionSettings source={source} />
      )}
      {(source.kind === 'github' || source.kind === 'confluence') &&
        canChange && <ConnectionSettings source={source} kind={source.kind} />}
      {(update.isError || readAgain.isError) && (
        <p role="alert" className="text-sm text-danger-11">
          {t('That did not work. Try again.')}
        </p>
      )}
      {canChange && (
        <div className="flex flex-wrap gap-2">
          {source.kind === 'files' && <AddFilesButton source={source} />}
          <Button
            variant="outline"
            disabled={isBusy}
            loading={readAgain.isPending}
            onClick={() => readAgain.mutate(source.id)}
          >
            <RefreshCw className="size-4" />
            {t('Read again')}
          </Button>
          <ConfirmationDeleteDialog
            title={t('Remove {name}?', { name: source.name })}
            message={removalText(source.kind)}
            buttonText={t('Remove')}
            entityName={source.name}
            mutationFn={async () => {
              await remove.mutateAsync(source.id);
              onRemoved();
            }}
          >
            <Button variant="outline">
              <Trash2 className="size-4" />
              {t('Remove')}
            </Button>
          </ConfirmationDeleteDialog>
        </div>
      )}
      {(canChange || source.kind !== 'files') && (
        <Documents source={source} canChange={canChange} />
      )}
    </div>
  );
}

function removalText(kind: LibraryKind): string {
  if (kind === 'github' || kind === 'confluence') {
    return connectedServices[kind].texts().removed;
  }
  return kind === 'notion'
    ? t(
        'Chat and agents can no longer search it. Everything we read from it is deleted. Nothing changes in Notion.',
      )
    : t(
        'Chat and agents can no longer search it. Everything we read from it is deleted, including uploaded files.',
      );
}

function AddFilesButton({ source }: { source: LibrarySource }) {
  const input = useRef<HTMLInputElement>(null);
  const add = vbLibraryHooks.useAddFiles();
  const [refused, setRefused] = useState<RefusedFile[]>([]);
  const onPick = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    if (files.length > 0) {
      setRefused(
        await add.mutateAsync({
          sourceId: source.id,
          name: source.name,
          scope: source.scope,
          files,
        }),
      );
    }
  };
  return (
    <>
      <Button
        variant="outline"
        loading={add.isPending}
        onClick={() => input.current?.click()}
      >
        <Plus className="size-4" />
        {t('Add files')}
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPTED}
        className="hidden"
        aria-label={t('Add files')}
        onChange={onPick}
      />
      <RefusedFiles files={refused} />
    </>
  );
}

function Documents({
  source,
  canChange,
}: {
  source: LibrarySource;
  canChange: boolean;
}) {
  const { data, isLoadingError, refetch } = vbLibraryHooks.useDocuments({
    id: source.id,
    isBusy: libraryUtils.isBusy(source),
  });
  const removeFile = vbLibraryHooks.useRemoveFile();
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">
        {source.kind === 'files' ? t('Files') : t('Pages')}
      </h3>
      {isLoadingError ? (
        <DataFetchErrorState
          entity={t('pages')}
          variant="inline"
          onRetry={() => refetch()}
        />
      ) : data === undefined ? (
        <Skeleton className="h-24" />
      ) : data.length === 0 ? (
        <p className="text-sm text-gray-11">{t('Nothing read yet')}</p>
      ) : (
        <ul className="flex flex-col divide-y">
          {data.map((document) => (
            <li key={document.id} className="flex items-start gap-2 py-2">
              <DocumentName document={document} />
              {canChange && document.fileId !== null && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  aria-label={t('Remove {name}', { name: document.title })}
                  disabled={removeFile.isPending}
                  onClick={() =>
                    removeFile.mutate({
                      id: source.id,
                      documentId: document.id,
                    })
                  }
                >
                  <Trash2 className="size-3.5" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DocumentName({ document }: { document: LibraryDocument }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
      {document.url === null ? (
        <span className="flex items-center gap-2">
          <FileText className="size-3.5 shrink-0 text-gray-11" />
          <span className="truncate">{document.title}</span>
        </span>
      ) : (
        <a
          href={document.url}
          target="_blank"
          rel="noreferrer noopener"
          className="flex items-center gap-2 hover:underline"
        >
          <ExternalLink className="size-3.5 shrink-0 text-gray-11" />
          <span className="truncate">{document.title}</span>
        </a>
      )}
      {document.status === 'failed' && (
        <span className="text-xs text-danger-11">
          {libraryUtils.problemText(document.error)}
        </span>
      )}
    </div>
  );
}
