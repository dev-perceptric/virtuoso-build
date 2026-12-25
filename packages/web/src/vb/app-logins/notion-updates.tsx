import { t } from 'i18next';

import { CopyButton } from '@/components/custom/clipboard/copy-button';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { formatUtils } from '@/lib/format-utils';

import { vbAppLoginsHooks } from './app-logins-api';

export function NotionUpdates() {
  const { data, isLoadingError, refetch } = vbAppLoginsHooks.useNotionUpdates();
  const startOver = vbAppLoginsHooks.useStartNotionUpdatesOver();
  if (isLoadingError) {
    return (
      <DataFetchErrorState
        entity={t('Notion updates')}
        variant="inline"
        onRetry={() => refetch()}
      />
    );
  }
  if (data === undefined) {
    return <Skeleton className="h-24" />;
  }
  const { setup } = data;
  if (setup === null) {
    return null;
  }
  return (
    <section className="flex flex-col gap-3 border-t pt-4 text-sm">
      <h3 className="font-medium">{t('Faster updates for Knowledge')}</h3>
      {setup.isLive ? (
        <>
          <p className="text-gray-11">
            {setup.lastEventAt === null
              ? t('Working. Notion tells us when a page changes.')
              : t(
                  'Working. Notion tells us when a page changes. Last message: {ago}.',
                  {
                    ago: formatUtils.formatDateToAgo(
                      new Date(setup.lastEventAt),
                    ),
                  },
                )}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-fit"
            loading={startOver.isPending}
            onClick={() => startOver.mutate()}
          >
            {t('Set up again')}
          </Button>
        </>
      ) : (
        <>
          <p className="text-gray-11">
            {t(
              'Without this, we look for changes once a day. In your Notion app, open Webhooks, add this address and pick all page, data source and database events.',
            )}
          </p>
          <CopyField
            id="vb-notion-address"
            label={t('Address for Notion')}
            value={setup.address}
          />
          {setup.code === null ? (
            <p role="status" className="text-gray-11">
              {t('Waiting for Notion to send a code…')}
            </p>
          ) : (
            <CopyField
              id="vb-notion-code"
              label={t('Paste this code in Notion to finish')}
              value={setup.code}
            />
          )}
        </>
      )}
    </section>
  );
}

function CopyField({
  id,
  label,
  value,
}: {
  id: string;
  label: string;
  value: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input id={id} readOnly value={value} />
        <CopyButton value={value} />
      </div>
    </div>
  );
}
