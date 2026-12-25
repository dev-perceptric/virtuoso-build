import { AppConnectionStatus } from '@activepieces/shared';
import { t } from 'i18next';
import { useState } from 'react';

import {
  adminLayout,
  SettingsPanel,
  SettingsRow,
  StatusDot,
} from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { formatUtils } from '@/lib/format-utils';

import { GithubApp, vbAppLoginsHooks } from './app-logins-api';

export function GithubSetup() {
  const { data, isLoadingError, refetch } = vbAppLoginsHooks.useGithubApp();
  const [isOpen, setIsOpen] = useState(false);
  if (isLoadingError) {
    return (
      <DataFetchErrorState
        entity={t('GitHub setup')}
        variant="inline"
        onRetry={() => refetch()}
      />
    );
  }
  if (data === undefined) {
    return <Skeleton className="h-16" />;
  }
  const { app, isOn } = data;
  if (!isOn) {
    return null;
  }
  return (
    <SettingsPanel flush>
      <SettingsRow
        title={t('GitHub in Knowledge')}
        description={
          app === null
            ? t('Lets teams add repositories with documentation')
            : app.name
        }
        media={
          <img
            src="/app-logos/github.svg"
            alt=""
            className="size-8 object-contain dark:invert"
          />
        }
      >
        {app !== null && (
          <StatusDot status={AppConnectionStatus.ACTIVE}>
            {t('Your login')}
          </StatusDot>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={() => setIsOpen(true)}
          aria-label={
            app === null
              ? t('Set up login for {name}', { name: 'GitHub' })
              : t('Change login for {name}', { name: 'GitHub' })
          }
        >
          {app === null ? t('Set up') : t('Change')}
        </Button>
      </SettingsRow>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className={adminLayout.dialog.md}>
          {app === null ? (
            <CreateApp onClose={() => setIsOpen(false)} />
          ) : (
            <CurrentApp app={app} />
          )}
        </DialogContent>
      </Dialog>
    </SettingsPanel>
  );
}

function CreateApp({ onClose }: { onClose: () => void }) {
  const [organization, setOrganization] = useState('');
  const create = vbAppLoginsHooks.useCreateGithubApp();
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        create.mutate(organization.trim() || undefined);
      }}
    >
      <DialogHeader>
        <DialogTitle>{t('{name} login', { name: 'GitHub' })}</DialogTitle>
        <DialogDescription>
          {t(
            'GitHub opens with everything filled in. Press “Create GitHub App” there, and it comes back here by itself.',
          )}
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-2">
        <Label htmlFor="vb-github-organization">
          {t('GitHub organization (optional)')}
        </Label>
        <Input
          id="vb-github-organization"
          autoComplete="off"
          placeholder="acme"
          value={organization}
          onChange={(event) => setOrganization(event.target.value)}
        />
        <p className="text-sm text-gray-11">
          {t(
            'The name from github.com/acme. The app then belongs to your company instead of to you.',
          )}
        </p>
      </div>
      {create.isPending && (
        <p role="status" className="text-sm text-gray-11">
          {t(
            'Finish in the {name} window. If it did not open, allow pop-ups and try again.',
            { name: 'GitHub' },
          )}
        </p>
      )}
      {create.isError && (
        <p role="alert" className="text-sm text-danger-11">
          {t('GitHub did not hand over the app. Try again.')}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t('Cancel')}
        </Button>
        <Button type="submit">
          {create.isPending
            ? t('Open {name} again', { name: 'GitHub' })
            : t('Create on GitHub')}
        </Button>
      </DialogFooter>
    </form>
  );
}

function CurrentApp({ app }: { app: GithubApp }) {
  const retire = vbAppLoginsHooks.useRetireGithubApp();
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('{name} login', { name: 'GitHub' })}</DialogTitle>
        <DialogDescription>
          {app.lastEventAt === null
            ? t(
                'Set up. GitHub has not sent a message yet, so changes are found once a day.',
              )
            : t(
                'Working. GitHub tells us when something changes. Last message: {ago}.',
                {
                  ago: formatUtils.formatDateToAgo(new Date(app.lastEventAt)),
                },
              )}
        </DialogDescription>
      </DialogHeader>
      <a
        href={app.address}
        target="_blank"
        rel="noreferrer noopener"
        className="text-sm underline"
      >
        {t('Open {name} on GitHub', { name: app.name })}
      </a>
      {retire.isError && (
        <p role="alert" className="text-sm text-danger-11">
          {t('That did not work. Try again.')}
        </p>
      )}
      <DialogFooter className="sm:items-center sm:justify-between">
        <p className="text-sm text-gray-11">
          {t('People who are already connected stay connected.')}
        </p>
        <Button
          type="button"
          variant="outline"
          loading={retire.isPending}
          onClick={() => retire.mutate()}
        >
          {t('Stop using')}
        </Button>
      </DialogFooter>
    </>
  );
}
