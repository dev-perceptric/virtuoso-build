import { AppConnectionType, ApFlagId } from '@activepieces/shared';
import { t } from 'i18next';
import { ExternalLink } from 'lucide-react';
import { FormEvent, useState } from 'react';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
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

import { connectedServices } from './connected-services';
import {
  ConnectedKind,
  LibraryScope,
  LibrarySource,
  vbLibraryHooks,
} from './library-api';
import { LookAgain, PickList, Problem } from './pick-list';
import { ScopePicker } from './scope-picker';

export function ConnectForm({
  kind,
  onBack,
  onDone,
}: {
  kind: ConnectedKind;
  onBack: () => void;
  onDone: () => void;
}) {
  const add = vbLibraryHooks.useAddConnected();
  const [loginId, setLoginId] = useState<string | null>(null);
  const [scope, setScope] = useState<LibraryScope>('team');
  const [name, setName] = useState<string | null>(null);
  const texts = connectedServices[kind].texts();
  if (loginId === null) {
    return (
      <div className="flex flex-col gap-5">
        <DialogHeader>
          <DialogTitle>{texts.addTitle}</DialogTitle>
          <DialogDescription>{texts.reads}</DialogDescription>
        </DialogHeader>
        <Freshness kind={kind} />
        <SignIn kind={kind} onSignedIn={setLoginId} onBack={onBack} />
      </div>
    );
  }
  return (
    <PlacePicker
      kind={kind}
      loginId={loginId}
      submitText={t('Start reading')}
      isPending={add.isPending}
      error={add.error}
      onBack={() => setLoginId(null)}
      onSubmit={({ placeIds, suggestedName }) =>
        add.mutate(
          {
            kind,
            loginId,
            placeIds,
            scope,
            name: name?.trim() || suggestedName,
          },
          { onSuccess: onDone },
        )
      }
    >
      {({ suggestedName }) => (
        <>
          <div className="flex flex-col gap-2">
            <Label htmlFor="connected-name">{t('Name')}</Label>
            <Input
              id="connected-name"
              value={name ?? suggestedName}
              maxLength={MAX_NAME}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <ScopePicker value={scope} onChange={setScope} />
        </>
      )}
    </PlacePicker>
  );
}

export function ConnectionSettings({
  source,
  kind,
}: {
  source: LibrarySource;
  kind: ConnectedKind;
}) {
  const { data, isLoadingError, refetch } = vbLibraryHooks.useConnection(
    source.id,
  );
  const [isChanging, setIsChanging] = useState(false);
  const texts = connectedServices[kind].texts();
  if (isLoadingError) {
    return (
      <DataFetchErrorState
        entity={texts.connection}
        variant="inline"
        onRetry={() => refetch()}
      />
    );
  }
  if (data === undefined) {
    return <Skeleton className="h-24" />;
  }
  const mustSignIn = source.error === `${kind}_sign_in`;
  return (
    <section className="flex flex-col gap-3 text-sm">
      <h3 className="font-medium">{texts.connection}</h3>
      <p className="text-gray-11">
        {data.connectedBy === null
          ? t('Connected to {workspace}.', { workspace: data.accountName })
          : t('Connected to {workspace} by {person}.', {
              workspace: data.accountName,
              person: data.connectedBy,
            })}
      </p>
      <Freshness kind={kind} />
      <ul className="flex flex-col gap-1">
        {data.places.map((place) => (
          <li key={place.id} className="truncate">
            {place.title}
          </li>
        ))}
      </ul>
      <Button
        className="w-fit"
        variant={mustSignIn ? 'default' : 'outline'}
        onClick={() => setIsChanging(true)}
      >
        {mustSignIn ? t('Connect again') : texts.change}
      </Button>
      <Dialog open={isChanging} onOpenChange={setIsChanging}>
        <DialogContent className="max-w-lg">
          {isChanging && (
            <ChangePlaces
              kind={kind}
              sourceId={source.id}
              onDone={() => setIsChanging(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function ChangePlaces({
  kind,
  sourceId,
  onDone,
}: {
  kind: ConnectedKind;
  sourceId: string;
  onDone: () => void;
}) {
  const change = vbLibraryHooks.useChangeConnected();
  const [loginId, setLoginId] = useState<string | null>(null);
  const { name, texts } = connectedServices[kind];
  if (loginId === null) {
    return (
      <div className="flex flex-col gap-5">
        <DialogHeader>
          <DialogTitle>{texts().change}</DialogTitle>
          <DialogDescription>
            {t('Sign in to {name}, so we can show what you can open there.', {
              name,
            })}
          </DialogDescription>
        </DialogHeader>
        <SignIn kind={kind} onSignedIn={setLoginId} onBack={onDone} />
      </div>
    );
  }
  return (
    <PlacePicker
      kind={kind}
      loginId={loginId}
      sourceId={sourceId}
      submitText={t('Save')}
      isPending={change.isPending}
      error={change.error}
      onBack={onDone}
      onSubmit={({ placeIds }) =>
        change.mutate(
          { id: sourceId, loginId, placeIds },
          { onSuccess: onDone },
        )
      }
    />
  );
}

function Freshness({ kind }: { kind: ConnectedKind }) {
  const { data: status } = vbLibraryHooks.useStatus();
  return (
    <p className="text-sm text-gray-11">
      {connectedServices[kind].isLive(status)
        ? t('When something changes there, answers change within 10 minutes.')
        : t('We look for changes once a day.')}
    </p>
  );
}

function SignIn({
  kind,
  onSignedIn,
  onBack,
}: {
  kind: ConnectedKind;
  onSignedIn: (loginId: string) => void;
  onBack: () => void;
}) {
  const { data: status } = vbLibraryHooks.useStatus();
  const { data: redirectUrl } = flagsHooks.useFlag<string>(
    ApFlagId.THIRD_PARTY_AUTH_PROVIDER_REDIRECT_URL,
  );
  const connect = vbLibraryHooks.useConnect();
  const [isWaiting, setIsWaiting] = useState(false);
  const { name, signInAddress } = connectedServices[kind];
  const addressFor = (state: string) =>
    status === undefined || !redirectUrl
      ? null
      : signInAddress({ status, redirectUrl, state });
  const start = async () => {
    const authorizationUrl = addressFor(crypto.randomUUID());
    if (authorizationUrl === null || !redirectUrl) {
      return;
    }
    setIsWaiting(true);
    const { code } = await oauth2Utils.openOAuth2Popup({
      authorizationUrl,
      redirectUrl,
      oauth2Type: AppConnectionType.PLATFORM_OAUTH2,
    });
    setIsWaiting(false);
    connect.mutate({ kind, code }, { onSuccess: ({ id }) => onSignedIn(id) });
  };
  return (
    <>
      {isWaiting && (
        <p role="status" className="text-sm text-gray-11">
          {t(
            'Finish in the {name} window. If it did not open, allow pop-ups and try again.',
            { name },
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
          disabled={addressFor('') === null}
          loading={connect.isPending}
          onClick={() => {
            start().catch(() => setIsWaiting(false));
          }}
        >
          {isWaiting
            ? t('Open {name} again', { name })
            : t('Sign in to {name}', { name })}
        </Button>
      </div>
    </>
  );
}

function PlacePicker({
  kind,
  loginId,
  sourceId,
  submitText,
  isPending,
  error,
  onBack,
  onSubmit,
  children,
}: {
  kind: ConnectedKind;
  loginId: string;
  sourceId?: string;
  submitText: string;
  isPending: boolean;
  error: Error | null;
  onBack: () => void;
  onSubmit: (picked: PickedPlaces) => void;
  children?: (picked: PickedPlaces) => React.ReactNode;
}) {
  const { name, texts, noteOf } = connectedServices[kind];
  const { question, whoSees, search, noMatch, nothing, missing, cutOff } =
    texts();
  const choices = vbLibraryHooks.usePlaceChoices({ kind, loginId, sourceId });
  const [changed, setChanged] = useState<Set<string> | null>(null);
  const places = choices.data?.places ?? [];
  const picked = changed ?? new Set(choices.data?.chosen);
  const chosen = places.filter((place) => picked.has(place.id));
  const result = {
    placeIds: chosen.map((place) => place.id),
    suggestedName:
      (chosen.length === 1 && chosen[0]?.title.slice(0, MAX_NAME)) || name,
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(result);
  };
  return (
    <form className="flex min-w-0 flex-col gap-5" onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>{question}</DialogTitle>
        <DialogDescription>{whoSees}</DialogDescription>
      </DialogHeader>
      {choices.isError && !choices.isFetching ? (
        <div className="flex flex-col items-start gap-3">
          <Problem error={choices.error} />
          <LookAgain onClick={() => choices.refetch()} />
        </div>
      ) : choices.data === undefined ? (
        <Skeleton className="h-40" />
      ) : (
        <>
          {places.length === 0 ? (
            <p role="status" className="text-sm text-gray-11">
              {nothing}
            </p>
          ) : (
            <PickList
              items={places.map((place) => ({ ...place, note: noteOf(place) }))}
              picked={picked}
              onChange={setChanged}
              searchLabel={search}
              noMatchText={noMatch}
            >
              {choices.data.isCutOff && (
                <p className="text-xs text-warning-11">{cutOff}</p>
              )}
              <p className="text-xs text-gray-11">{missing}</p>
            </PickList>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <ChooseThere kind={kind} />
            <LookAgain
              isLoading={choices.isFetching}
              onClick={() => choices.refetch()}
            />
          </div>
          {chosen.length > 0 && children?.(result)}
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

function ChooseThere({ kind }: { kind: ConnectedKind }) {
  const { data: status } = vbLibraryHooks.useStatus();
  const address = connectedServices[kind].placesAddress(status);
  if (address === null) {
    return null;
  }
  return (
    <Button asChild variant="outline" size="sm">
      <a href={address} target="_blank" rel="noreferrer noopener">
        <ExternalLink className="size-3.5" />
        {t('Choose repositories on GitHub')}
      </a>
    </Button>
  );
}

const MAX_NAME = 100;
const MAX_CHOSEN = 500;

type PickedPlaces = { placeIds: string[]; suggestedName: string };
