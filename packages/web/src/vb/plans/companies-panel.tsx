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
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';

import { CompanyWithPlan, vbPlansHooks } from './plans-api';
import { plansUtils } from './plans-utils';

export function CompaniesPanel() {
  const { data, isLoadingError, refetch } = vbPlansHooks.useCompanies();
  const [giving, setGiving] = useState<CompanyWithPlan | null>(null);
  return (
    <SettingsPanel
      title={t('Companies')}
      description={t(
        'You can give a company any plan without payment, for a trial or a friend.',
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
      ) : data.length === 0 ? (
        <p className="p-5 text-sm text-gray-11">
          {t('No other companies yet. Your own has no limits.')}
        </p>
      ) : (
        data.map((company) => (
          <SettingsRow
            key={company.platformId}
            title={company.name}
            description={plansUtils.companyText(company)}
          >
            <span className="text-sm text-gray-11">
              {plansUtils.peopleText(company.people)}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={company.hasSubscription}
              onClick={() => setGiving(company)}
              aria-label={t('Give {name} a plan', { name: company.name })}
            >
              {t('Give a plan')}
            </Button>
          </SettingsRow>
        ))
      )}
      {giving !== null && (
        <GiveDialog company={giving} onClose={() => setGiving(null)} />
      )}
    </SettingsPanel>
  );
}

function GiveDialog({
  company,
  onClose,
}: {
  company: CompanyWithPlan;
  onClose: () => void;
}) {
  const { data: plans = [] } = vbPlansHooks.usePlans();
  const give = vbPlansHooks.useGive();
  const [choice, setChoice] = useState(
    company.source === 'given' ? company.planId ?? START : START,
  );
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={adminLayout.dialog.sm}>
        <DialogHeader>
          <DialogTitle>
            {t('Plan for {name}', { name: company.name })}
          </DialogTitle>
          <DialogDescription>
            {t('It starts right away, and nobody is charged.')}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            give.mutate(
              {
                platformId: company.platformId,
                planId: choice === START ? null : choice,
              },
              { onSuccess: onClose },
            );
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="vb-give-plan">{t('Plan')}</Label>
            <Select value={choice} onValueChange={setChoice}>
              <SelectTrigger id="vb-give-plan">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={START}>
                  {t('The plan every company starts on')}
                </SelectItem>
                {plans
                  .filter((plan) => !plan.isStart)
                  .map((plan) => (
                    <SelectItem key={plan.id} value={plan.id}>
                      {plan.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            {give.isError && (
              <p role="alert" className="text-sm text-danger-11">
                {plansUtils.problemText(give.error)}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('Cancel')}
            </Button>
            <Button type="submit" loading={give.isPending}>
              {t('Give plan')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const START = 'start';
