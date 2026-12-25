import { t } from 'i18next';
import { useState } from 'react';

import { CopyButton } from '@/components/custom/clipboard/copy-button';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { formatUtils } from '@/lib/format-utils';

import { vbSlackHooks } from './slack-api';

export function SlackSetup({ hasLogin }: { hasLogin: boolean }) {
  const { data, isLoadingError, refetch } = vbSlackHooks.useSetup();
  const save = vbSlackHooks.useSaveSigningSecret();
  const [signingSecret, setSigningSecret] = useState('');
  if (isLoadingError) {
    return (
      <DataFetchErrorState
        entity={t('Slack setup')}
        variant="inline"
        onRetry={() => refetch()}
      />
    );
  }
  if (data === undefined) {
    return <Skeleton className="h-24" />;
  }
  return (
    <section className="flex flex-col gap-4 border-t pt-4 text-sm">
      <h3 className="font-medium">{t('Chat in Slack')}</h3>
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="vb-slack-manifest">{t('Slack app settings')}</Label>
          <CopyButton value={data.manifest} />
        </div>
        <Textarea
          id="vb-slack-manifest"
          readOnly
          rows={5}
          value={data.manifest}
          className="font-mono text-xs"
        />
        <p className="text-gray-11">
          {t(
            'In Slack’s developer site, create an app from a manifest and paste this. It holds every address and permission that Chat needs.',
          )}
        </p>
      </div>
      {hasLogin && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate(signingSecret, {
              onSuccess: () => setSigningSecret(''),
            });
          }}
        >
          <Label htmlFor="vb-slack-signing">{t('Signing Secret')}</Label>
          <div className="flex gap-2">
            <Input
              id="vb-slack-signing"
              type="password"
              autoComplete="new-password"
              value={signingSecret}
              placeholder={
                data.hasSigningSecret
                  ? t('Saved. Paste a new one to change it.')
                  : ''
              }
              onChange={(event) => setSigningSecret(event.target.value)}
            />
            <Button
              type="submit"
              variant="outline"
              loading={save.isPending}
              disabled={signingSecret.trim().length === 0}
            >
              {t('Save')}
            </Button>
          </div>
          {save.isError && (
            <p role="alert" className="text-danger-11">
              {t("Couldn't save the secret. Try again.")}
            </p>
          )}
          <p className="text-gray-11">
            {!data.hasSigningSecret
              ? t(
                  'Proves that a message really comes from Slack. Without it, VirtuosoBuild does not answer in Slack.',
                )
              : data.lastEventAt === null
              ? t('Waiting for the first message from Slack.')
              : t('Working. Last message from Slack: {ago}.', {
                  ago: formatUtils.formatDateToAgo(new Date(data.lastEventAt)),
                })}
          </p>
        </form>
      )}
    </section>
  );
}
