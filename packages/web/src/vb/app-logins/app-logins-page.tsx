import { ApFlagId, AppConnectionStatus } from '@activepieces/shared';
import { t } from 'i18next';
import { LogIn } from 'lucide-react';
import { useState } from 'react';

import {
  AdminEmpty,
  adminLayout,
  AdminPage,
  AdminPageHeader,
  SettingsPanel,
  SettingsRow,
  StatusDot,
} from '@/app/components/admin';
import { CopyButton } from '@/components/custom/clipboard/copy-button';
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
import { companyHooks } from '@/hooks/company-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';

import { SlackSetup } from '../slack/slack-setup';

import { AppLoginService, vbAppLoginsHooks } from './app-logins-api';
import { appLoginsUtils } from './app-logins-utils';
import { ConfluenceHelp } from './confluence-help';
import { GithubSetup } from './github-setup';
import { NotionUpdates } from './notion-updates';

export function VbAppLoginsPage() {
  const isServerOperator = companyHooks.useIsServerOperator();
  const { data, isLoadingError, refetch } = vbAppLoginsHooks.useList({
    enabled: isServerOperator,
  });
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<AppLoginService | null>(null);
  const shown = appLoginsUtils.filter({ services: data ?? [], search });

  return (
    <AdminPage>
      <AdminPageHeader
        title={t('App logins')}
        description={t(
          'When someone connects Gmail or Slack, the sign-in page shows who is asking. Add your own login for a service so it says VirtuosoBuild.',
        )}
      />
      {!isServerOperator ? (
        <AdminEmpty
          icon={<LogIn />}
          title={t('Only the server operator can change this')}
        />
      ) : isLoadingError ? (
        <DataFetchErrorState
          entity={t('app logins')}
          onRetry={() => refetch()}
        />
      ) : data === undefined ? (
        <Skeleton className="h-64" />
      ) : (
        <>
          <Input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('Search services or apps')}
            aria-label={t('Search services or apps')}
            className="max-w-sm"
          />
          <SettingsPanel flush>
            {shown.length === 0 ? (
              <p className="p-5 text-sm text-gray-11">
                {t('No service matches.')}
              </p>
            ) : (
              shown.map((service) => (
                <ServiceRow
                  key={service.host}
                  service={service}
                  onEdit={() => setEditing(service)}
                />
              ))
            )}
          </SettingsPanel>
          <GithubSetup />
        </>
      )}
      {editing !== null && (
        <LoginDialog service={editing} onClose={() => setEditing(null)} />
      )}
    </AdminPage>
  );
}

function ServiceRow({
  service,
  onEdit,
}: {
  service: AppLoginService;
  onEdit: () => void;
}) {
  const [logo] = service.apps;
  const ready = service.clientId !== null;
  return (
    <SettingsRow
      title={service.name}
      description={appLoginsUtils.appNames(service)}
      media={
        logo && (
          <img src={logo.logoUrl} alt="" className="size-8 object-contain" />
        )
      }
    >
      {ready && (
        <StatusDot status={AppConnectionStatus.ACTIVE}>
          {t('Your login')}
        </StatusDot>
      )}
      <Button
        variant="outline"
        size="sm"
        onClick={onEdit}
        aria-label={
          ready
            ? t('Change login for {name}', { name: service.name })
            : t('Set up login for {name}', { name: service.name })
        }
      >
        {ready ? t('Change') : t('Set up')}
      </Button>
    </SettingsRow>
  );
}

function LoginDialog({
  service,
  onClose,
}: {
  service: AppLoginService;
  onClose: () => void;
}) {
  const [clientId, setClientId] = useState(service.clientId ?? '');
  const [clientSecret, setClientSecret] = useState('');
  const { data: redirectUrl } = flagsHooks.useFlag<string>(
    ApFlagId.THIRD_PARTY_AUTH_PROVIDER_REDIRECT_URL,
  );
  const save = vbAppLoginsHooks.useSave();
  const retire = vbAppLoginsHooks.useRetire();
  const ready = clientId.trim().length > 0 && clientSecret.trim().length > 0;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={adminLayout.dialog.md}>
        <DialogHeader>
          <DialogTitle>{t('{name} login', { name: service.name })}</DialogTitle>
          <DialogDescription>
            {t(
              "Make an app in {name}'s developer site, paste the return address below into it, then copy its ID and secret here.",
              { name: service.name },
            )}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (ready) {
              save.mutate(
                { host: service.host, clientId, clientSecret },
                { onSuccess: onClose },
              );
            }
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="vb-login-return">{t('Return address')}</Label>
            <div className="flex gap-2">
              <Input id="vb-login-return" readOnly value={redirectUrl ?? ''} />
              <CopyButton value={redirectUrl ?? ''} />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="vb-login-id">{t('Client ID')}</Label>
            <Input
              id="vb-login-id"
              autoComplete="off"
              value={clientId}
              onChange={(event) => setClientId(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="vb-login-secret">{t('Client Secret')}</Label>
            <Input
              id="vb-login-secret"
              type="password"
              autoComplete="new-password"
              value={clientSecret}
              onChange={(event) => setClientSecret(event.target.value)}
            />
            <p className="text-sm text-gray-11">
              {t('Stored encrypted. Nobody can read it back here.')}
            </p>
          </div>
          {(save.isError || retire.isError) && (
            <p className="text-sm text-danger-11">
              {t("Couldn't save the login. Try again.")}
            </p>
          )}
          <DialogFooter>
            {service.clientId !== null && (
              <Button
                type="button"
                variant="ghost"
                className="sm:mr-auto"
                loading={retire.isPending}
                onClick={() =>
                  retire.mutate(service.host, { onSuccess: onClose })
                }
              >
                {t('Stop using')}
              </Button>
            )}
            <Button type="button" variant="outline" onClick={onClose}>
              {t('Cancel')}
            </Button>
            <Button type="submit" loading={save.isPending} disabled={!ready}>
              {t('Save')}
            </Button>
          </DialogFooter>
          {service.clientId !== null && (
            <p className="text-sm text-gray-11">
              {t('People who are already connected stay connected.')}
            </p>
          )}
        </form>
        {service.host === NOTION_HOST && service.clientId !== null && (
          <NotionUpdates />
        )}
        {service.host === ATLASSIAN_HOST && <ConfluenceHelp />}
        {service.host === SLACK_HOST && (
          <SlackSetup hasLogin={service.clientId !== null} />
        )}
      </DialogContent>
    </Dialog>
  );
}

const NOTION_HOST = 'api.notion.com';
const ATLASSIAN_HOST = 'auth.atlassian.com';
const SLACK_HOST = 'slack.com';
