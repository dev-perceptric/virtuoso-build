import { AppConnectionType, ApFlagId } from '@activepieces/shared';
import { t } from 'i18next';
import { RefreshCw } from 'lucide-react';
import { FormEvent, useState } from 'react';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { oauth2Utils } from '@/features/connections/utils/oauth2-utils';
import { flagsHooks } from '@/hooks/flags-hooks';

import {
  LibraryScope,
  LibrarySource,
  NotionChoices,
  NotionPlace,
  vbLibraryHooks,
} from './library-api';
import { libraryUtils } from './library-utils';
import { ScopePicker } from './scope-picker';

export function NotionForm({
  onBack,
  onDone,
}: {
  onBack: () => void;
  onDone: () => void;
}) {
  const add = vbLibraryHooks.useAddNotion();
  const [loginId, setLoginId] = useState<string | null>(null);
  const [scope, setScope] = useState<LibraryScope>('team');
  const [name, setName] = useState<string | null>(null);
  const isLive = vbLibraryHooks.useStatus().data?.notion?.isLive ?? false;
  if (loginId === null) {
    return (
      <div className="flex flex-col gap-5">
        <DialogHeader>
          <DialogTitle>{t('Add Notion pages')}</DialogTitle>
          <DialogDescription>
            {t(
              'Notion asks which pages to share. We can only see the pages you pick there, and everything below them.',
            )}
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm text-gray-11">
          {isLive
            ? t('When someone edits a page, answers change within minutes.')
            : t('We look for changes once a day.')}
        </p>
        <SignIn onSignedIn={setLoginId} onBack={onBack} />
      </div>
    );
  }
  return (
    <PagePicker
      place={{ loginId }}
      title={t('Which pages should be searchable?')}
      submitText={t('Start reading')}
      isPending={add.isPending}
      error={add.error}
      onBack={() => setLoginId(null)}
      onSubmit={({ pageIds, suggestedName }) =>
        add.mutate(
          { loginId, pageIds, scope, name: name?.trim() || suggestedName },
          { onSuccess: onDone },
        )
      }
    >
      {({ suggestedName }) => (
        <>
          <div className="flex flex-col gap-2">
            <Label htmlFor="notion-name">{t('Name')}</Label>
            <Input
              id="notion-name"
              value={name ?? suggestedName}
              maxLength={100}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <ScopePicker value={scope} onChange={setScope} />
          <p className="text-xs text-gray-11">
            {t('This includes people who can’t open these pages in Notion.')}
          </p>
        </>
      )}
    </PagePicker>
  );
}

export function NotionSettings({ source }: { source: LibrarySource }) {
  const { data, isLoadingError, refetch } = vbLibraryHooks.useNotionConnection(
    source.id,
  );
  const [changing, setChanging] = useState<'pages' | 'login' | null>(null);
  const isLive = vbLibraryHooks.useStatus().data?.notion?.isLive ?? false;
  if (isLoadingError) {
    return (
      <DataFetchErrorState
        entity={t('Notion connection')}
        variant="inline"
        onRetry={() => refetch()}
      />
    );
  }
  if (data === undefined) {
    return <Skeleton className="h-24" />;
  }
  const mustSignIn = source.error === 'notion_sign_in';
  return (
    <section className="flex flex-col gap-3 text-sm">
      <h3 className="font-medium">{t('Notion connection')}</h3>
      <p className="text-gray-11">
        {data.connectedBy === null
          ? t('Connected to {workspace}.', { workspace: data.workspaceName })
          : t('Connected to {workspace} by {person}.', {
              workspace: data.workspaceName,
              person: data.connectedBy,
            })}{' '}
        {isLive
          ? t('When someone edits a page, answers change within minutes.')
          : t('We look for changes once a day.')}
      </p>
      <ul className="flex flex-col gap-1">
        {data.pages.map((page) => (
          <li key={page.id} className="truncate">
            {page.title}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        {data.isMine && !mustSignIn && (
          <Button variant="outline" onClick={() => setChanging('pages')}>
            {t('Change pages')}
          </Button>
        )}
        <Button
          variant={mustSignIn ? 'default' : 'outline'}
          onClick={() => setChanging('login')}
        >
          {t('Connect again')}
        </Button>
      </div>
      {!data.isMine && (
        <p className="text-xs text-gray-11">
          {t(
            'Only the person who connected Notion can change the pages. Connect again to use your own sign-in.',
          )}
        </p>
      )}
      <Dialog
        open={changing !== null}
        onOpenChange={(open) => !open && setChanging(null)}
      >
        <DialogContent className="max-w-lg">
          {changing !== null && (
            <ChangePages
              source={source}
              needsSignIn={changing === 'login'}
              onDone={() => setChanging(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function ChangePages({
  source,
  needsSignIn,
  onDone,
}: {
  source: LibrarySource;
  needsSignIn: boolean;
  onDone: () => void;
}) {
  const change = vbLibraryHooks.useChangeNotion();
  const { data } = vbLibraryHooks.useNotionConnection(source.id);
  const [loginId, setLoginId] = useState<string | null>(null);
  if (needsSignIn && loginId === null) {
    return (
      <div className="flex flex-col gap-5">
        <DialogHeader>
          <DialogTitle>{t('Connect Notion again')}</DialogTitle>
          <DialogDescription>
            {t('Pick the same workspace, {workspace}, and share the pages.', {
              workspace: data?.workspaceName ?? '',
            })}
          </DialogDescription>
        </DialogHeader>
        <SignIn onSignedIn={setLoginId} onBack={onDone} />
      </div>
    );
  }
  return (
    <PagePicker
      place={loginId === null ? { sourceId: source.id } : { loginId }}
      title={t('Which pages should be searchable?')}
      submitText={t('Save')}
      preselected={data?.pages.map((page) => page.id)}
      isPending={change.isPending}
      error={change.error}
      onBack={onDone}
      onSubmit={({ pageIds }) =>
        change.mutate(
          { id: source.id, loginId: loginId ?? undefined, pageIds },
          { onSuccess: onDone },
        )
      }
    />
  );
}

function SignIn({
  onSignedIn,
  onBack,
}: {
  onSignedIn: (loginId: string) => void;
  onBack: () => void;
}) {
  const clientId = vbLibraryHooks.useStatus().data?.notion?.clientId;
  const { data: redirectUrl } = flagsHooks.useFlag<string>(
    ApFlagId.THIRD_PARTY_AUTH_PROVIDER_REDIRECT_URL,
  );
  const connect = vbLibraryHooks.useConnectNotion();
  const [isWaiting, setIsWaiting] = useState(false);
  const isReady = clientId !== undefined && !!redirectUrl;
  const start = async () => {
    if (clientId === undefined || !redirectUrl) {
      return;
    }
    setIsWaiting(true);
    const { code } = await oauth2Utils.openOAuth2Popup({
      authorizationUrl: signInAddress({ clientId, redirectUrl }),
      redirectUrl,
      oauth2Type: AppConnectionType.PLATFORM_OAUTH2,
    });
    setIsWaiting(false);
    connect.mutate(code, { onSuccess: ({ id }) => onSignedIn(id) });
  };
  return (
    <>
      {isWaiting && (
        <p role="status" className="text-sm text-gray-11">
          {t(
            'Finish in the Notion window. If it did not open, allow pop-ups and try again.',
          )}
        </p>
      )}
      {connect.isError && <Problem error={connect.error} />}
      <div className="flex justify-between gap-2">
        <Button type="button" variant="ghost" onClick={onBack}>
          {t('Back')}
        </Button>
        <Button
          type="button"
          disabled={!isReady}
          loading={connect.isPending}
          onClick={() => {
            start().catch(() => setIsWaiting(false));
          }}
        >
          {isWaiting ? t('Open Notion again') : t('Continue to Notion')}
        </Button>
      </div>
    </>
  );
}

function PagePicker({
  place,
  title,
  submitText,
  preselected,
  isPending,
  error,
  onBack,
  onSubmit,
  children,
}: {
  place: NotionPlace;
  title: string;
  submitText: string;
  preselected?: string[];
  isPending: boolean;
  error: Error | null;
  onBack: () => void;
  onSubmit: (picked: PickedPages) => void;
  children?: (picked: PickedPages) => React.ReactNode;
}) {
  const choices = vbLibraryHooks.useNotionChoices(place);
  const [changed, setChanged] = useState<Set<string> | null>(null);
  const pages = choices.data?.pages ?? [];
  const picked = changed ?? firstPick({ choices: choices.data, preselected });
  const chosen = pages.filter((page) => picked.has(page.id));
  const result = {
    pageIds: chosen.map((page) => page.id),
    suggestedName:
      (chosen.length === 1
        ? chosen[0]?.title.slice(0, MAX_NAME)
        : choices.data?.workspaceName) || t('Notion'),
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(result);
  };
  return (
    <form className="flex min-w-0 flex-col gap-5" onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {t('Everything below a page comes along, also pages added later.')}
        </DialogDescription>
      </DialogHeader>
      {choices.isError && !choices.isFetching ? (
        <div className="flex flex-col items-start gap-3">
          <Problem error={choices.error} />
          <LookAgain onClick={() => choices.refetch()} />
        </div>
      ) : choices.data === undefined ? (
        <Skeleton className="h-40" />
      ) : pages.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <p role="status" className="text-sm text-gray-11">
            {t(
              'Notion shows us no pages yet. It can take a minute after you share them.',
            )}
          </p>
          <LookAgain
            isLoading={choices.isFetching}
            onClick={() => choices.refetch()}
          />
        </div>
      ) : (
        <>
          <PageList
            choices={choices.data}
            picked={picked}
            onChange={setChanged}
            isLoading={choices.isFetching}
            onLookAgain={() => choices.refetch()}
          />
          {children?.(result)}
        </>
      )}
      {error !== null && <Problem error={error} />}
      <div className="flex justify-between gap-2">
        <Button type="button" variant="ghost" onClick={onBack}>
          {t('Back')}
        </Button>
        <Button
          type="submit"
          loading={isPending}
          disabled={chosen.length === 0 || chosen.length > MAX_CHOSEN}
        >
          {submitText}
        </Button>
      </div>
    </form>
  );
}

function PageList({
  choices,
  picked,
  onChange,
  isLoading,
  onLookAgain,
}: {
  choices: NotionChoices;
  picked: Set<string>;
  onChange: (picked: Set<string>) => void;
  isLoading: boolean;
  onLookAgain: () => void;
}) {
  const [search, setSearch] = useState('');
  const shown = choices.pages.filter((page) =>
    page.title.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const areAllPicked = shown.every((page) => picked.has(page.id));
  const set = ({ ids, on }: { ids: string[]; on: boolean }) =>
    onChange(
      new Set(
        on
          ? [...picked, ...ids]
          : [...picked].filter((id) => !ids.includes(id)),
      ),
    );
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {choices.pages.length > SEARCH_FROM && (
        <Input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t('Search pages')}
          aria-label={t('Search pages')}
        />
      )}
      <div className="flex items-center justify-between gap-2 text-sm text-gray-11">
        <span>
          {t('{count} of {total} picked', {
            count: choices.pages.filter((page) => picked.has(page.id)).length,
            total: choices.pages.length,
          })}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={shown.length === 0}
          onClick={() =>
            set({ ids: shown.map((page) => page.id), on: !areAllPicked })
          }
        >
          {areAllPicked ? t('Pick none') : t('Pick all')}
        </Button>
      </div>
      <ul className="flex max-h-56 flex-col overflow-y-auto rounded-md border p-1">
        {shown.map((page) => (
          <li key={page.id}>
            <label className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-gray-3">
              <Checkbox
                checked={picked.has(page.id)}
                onCheckedChange={(on) =>
                  set({ ids: [page.id], on: on === true })
                }
              />
              <span className="min-w-0 truncate">{page.title}</span>
            </label>
          </li>
        ))}
        {shown.length === 0 && (
          <li className="px-2 py-1.5 text-sm text-gray-11">
            {t('No page matches.')}
          </li>
        )}
      </ul>
      {choices.isCutOff && (
        <p className="text-xs text-warning-11">
          {t(
            'You shared a lot of pages, so this list is not complete. Share fewer pages in Notion to see them all.',
          )}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-gray-11">{t('Is a page missing?')}</p>
        <LookAgain isLoading={isLoading} onClick={onLookAgain} />
      </div>
    </div>
  );
}

function LookAgain({
  onClick,
  isLoading = false,
}: {
  onClick: () => void;
  isLoading?: boolean;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      loading={isLoading}
      onClick={onClick}
    >
      <RefreshCw className="size-3.5" />
      {t('Look again')}
    </Button>
  );
}

function Problem({ error }: { error: Error }) {
  return (
    <p role="alert" className="text-sm text-danger-11">
      {libraryUtils.problemText(libraryUtils.codeOf(error))}
    </p>
  );
}

function firstPick({
  choices,
  preselected,
}: {
  choices: NotionChoices | undefined;
  preselected: string[] | undefined;
}): Set<string> {
  const known = preselected ?? choices?.chosen ?? [];
  return new Set(
    known.length > 0 ? known : choices?.pages.map((page) => page.id),
  );
}

function signInAddress({
  clientId,
  redirectUrl,
}: {
  clientId: string;
  redirectUrl: string;
}): string {
  const url = new URL('https://api.notion.com/v1/oauth/authorize');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUrl);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('owner', 'user');
  url.searchParams.set('state', crypto.randomUUID());
  return url.toString();
}

const SEARCH_FROM = 8;
const MAX_NAME = 100;
const MAX_CHOSEN = 500;

type PickedPages = { pageIds: string[]; suggestedName: string };
