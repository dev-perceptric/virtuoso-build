import { t } from 'i18next';
import { useState } from 'react';

import {
  adminLayout,
  SettingsPanel,
  SettingsRow,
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
import { cn } from '@/lib/utils';

import { CompanyAiUse, vbAiUseHooks } from './ai-use-api';
import { aiUseUtils } from './ai-use-utils';

export function CompanyLimits() {
  const { data, isLoadingError, refetch } = vbAiUseHooks.useCompanies({
    enabled: true,
  });
  const [editing, setEditing] = useState<CompanyAiUse | null>(null);
  return (
    <SettingsPanel
      title={t('All companies')}
      description={t(
        'Only you see this. The maximum is the most a company can spend on the VirtuosoBuild key each month.',
      )}
      flush
    >
      {isLoadingError ? (
        <DataFetchErrorState
          entity={t('companies')}
          onRetry={() => refetch()}
          variant="inline"
        />
      ) : data === undefined ? (
        <Skeleton className="m-5 h-24" />
      ) : (
        data.map((company) => (
          <SettingsRow
            key={company.platformId}
            title={company.name}
            description={t('{used} used, stops at {limit}', {
              used: aiUseUtils.dollars(company.usedUsd),
              limit: aiUseUtils.dollars(company.limitUsd),
            })}
          >
            <span
              aria-hidden
              className="hidden h-2 w-32 overflow-hidden rounded-full bg-gray-4 sm:block"
            >
              <span
                className={cn(
                  'block h-full rounded-full',
                  aiUseUtils.barClass(company.state),
                )}
                style={{
                  width: `${aiUseUtils.percent({
                    used: company.usedUsd,
                    of: company.limitUsd,
                  })}%`,
                }}
              />
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditing(company)}
              aria-label={t('Change maximum for {name}', {
                name: company.name,
              })}
            >
              {t('Maximum {amount}', {
                amount: aiUseUtils.dollars(company.ceilingUsd),
              })}
            </Button>
          </SettingsRow>
        ))
      )}
      {editing !== null && (
        <CeilingDialog company={editing} onClose={() => setEditing(null)} />
      )}
    </SettingsPanel>
  );
}

function CeilingDialog({
  company,
  onClose,
}: {
  company: CompanyAiUse;
  onClose: () => void;
}) {
  const [text, setText] = useState(String(company.ceilingUsd));
  const { mutate, isPending, isError } = vbAiUseHooks.useSetCeiling();
  const amount = Number(text);
  const valid =
    text.trim().length > 0 && Number.isFinite(amount) && amount >= 0;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={adminLayout.dialog.sm}>
        <DialogHeader>
          <DialogTitle>
            {t('Maximum for {name}', { name: company.name })}
          </DialogTitle>
          <DialogDescription>
            {t(
              'You pay for what companies use on the VirtuosoBuild key. AI stops for this company when it gets here.',
            )}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (valid) {
              mutate(
                { platformId: company.platformId, ceilingUsd: amount },
                { onSuccess: onClose },
              );
            }
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="vb-ceiling">{t('US dollars per month')}</Label>
            <Input
              id="vb-ceiling"
              type="number"
              min={0}
              step="any"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
            {isError && (
              <p className="text-sm text-danger-11">
                {t("Couldn't save the limit. Try again.")}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('Cancel')}
            </Button>
            <Button type="submit" loading={isPending} disabled={!valid}>
              {t('Save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
