import { t } from 'i18next';
import { useState } from 'react';

import {
  adminLayout,
  SettingsPanel,
  SettingsRow,
} from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Badge } from '@/components/ui/badge';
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
import { Switch } from '@/components/ui/switch';

import { OwnPlan, vbPlansHooks } from './plans-api';
import { PlanForm, plansUtils } from './plans-utils';

export function PlansPanel({ hasStripe }: { hasStripe: boolean }) {
  const { data, isLoadingError, refetch } = vbPlansHooks.usePlans();
  const [editing, setEditing] = useState<OwnPlan | 'new' | null>(null);
  return (
    <SettingsPanel
      title={t('Plans')}
      description={t('You decide the names, prices and limits.')}
      action={
        <Button size="sm" onClick={() => setEditing('new')}>
          {t('Add plan')}
        </Button>
      }
      flush
    >
      {isLoadingError ? (
        <DataFetchErrorState
          entity={t('plans')}
          onRetry={() => refetch()}
          variant="inline"
        />
      ) : data === undefined ? (
        <Skeleton className="m-5 h-24" />
      ) : data.length === 0 ? (
        <p className="p-5 text-sm text-gray-11">
          {t(
            'No plans yet. Start with a free trial that every new company gets.',
          )}
        </p>
      ) : (
        data.map((plan) => (
          <SettingsRow
            key={plan.id}
            title={
              <>
                {plan.name}
                <PlanBadge plan={plan} hasStripe={hasStripe} />
              </>
            }
            description={[
              plansUtils.peopleText(plan.people),
              plansUtils.aiText(plan.aiUsd),
              plansUtils.pagesText(plan.pages),
            ].join(' · ')}
          >
            <span className="text-sm tabular-nums">
              {plan.trialDays !== null
                ? t('Free for {count} days', { count: plan.trialDays })
                : plan.priceCents === 0
                ? t('Free')
                : t('{price} a month', {
                    price: plansUtils.price(plan.priceCents),
                  })}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditing(plan)}
              aria-label={t('Change {plan}', { plan: plan.name })}
            >
              {t('Change')}
            </Button>
          </SettingsRow>
        ))
      )}
      {editing !== null && (
        <PlanDialog
          plan={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </SettingsPanel>
  );
}

function PlanBadge({ plan, hasStripe }: { plan: OwnPlan; hasStripe: boolean }) {
  if (plan.isStart) {
    return <Badge variant="info">{t('Every new company')}</Badge>;
  }
  if (!plan.isOffered) {
    return <Badge variant="secondary">{t('Hidden')}</Badge>;
  }
  if (plan.priceCents > 0 && !plan.isReady) {
    return (
      <Badge variant="warning">
        {hasStripe ? t('Not in Stripe yet') : t('Needs Stripe')}
      </Badge>
    );
  }
  return null;
}

function PlanDialog({
  plan,
  onClose,
}: {
  plan: OwnPlan | null;
  onClose: () => void;
}) {
  const [form, setForm] = useState(plansUtils.formOf(plan));
  const save = vbPlansHooks.useSave();
  const remove = vbPlansHooks.useRemove();
  const change = plansUtils.changeOf(form);
  const error = save.error ?? remove.error;
  const set = (part: Partial<PlanForm>) => setForm({ ...form, ...part });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={adminLayout.dialog.md}>
        <DialogHeader>
          <DialogTitle>
            {plan === null
              ? t('New plan')
              : t('Change {plan}', { plan: plan.name })}
          </DialogTitle>
          <DialogDescription>
            {plan !== null && plan.companies > 0
              ? t(
                  '{count} companies are on this plan. New limits apply to them right away. A new price is only for companies that pick it from now on.',
                  { count: plan.companies },
                )
              : t('Leave people or pages empty for no limit.')}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (change !== null) {
              save.mutate(
                { id: plan?.id ?? null, change },
                { onSuccess: onClose },
              );
            }
          }}
        >
          <TextField
            id="name"
            label={t('Name')}
            value={form.name}
            maxLength={40}
            onChange={(name) => set({ name })}
          />
          <TextField
            id="about"
            label={t('One line about it (optional)')}
            value={form.about}
            maxLength={120}
            onChange={(about) => set({ about })}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="price"
              label={t('US dollars per month')}
              value={form.isStart ? '0' : form.price}
              isNumber
              disabled={form.isStart}
              onChange={(price) => set({ price })}
            />
            <TextField
              id="ai"
              label={t('AI per month, in US dollars')}
              value={form.ai}
              isNumber
              onChange={(ai) => set({ ai })}
            />
            <TextField
              id="people"
              label={t('People')}
              value={form.people}
              placeholder={t('No limit')}
              isNumber
              onChange={(people) => set({ people })}
            />
            <TextField
              id="pages"
              label={t('Knowledge pages')}
              value={form.pages}
              placeholder={t('No limit')}
              isNumber
              onChange={(pages) => set({ pages })}
            />
          </div>
          <SwitchField
            id="start"
            label={t('Every new company starts on this plan')}
            detail={t('It has to be free. Only one plan can be the start.')}
            checked={form.isStart}
            onChange={(isStart) => set({ isStart })}
          />
          {form.isStart && (
            <div className="flex flex-col gap-2">
              <TextField
                id="trial"
                label={t('Free trial, in days')}
                value={form.trialDays}
                placeholder={t('No end')}
                isNumber
                onChange={(trialDays) => set({ trialDays })}
              />
              <p className="text-sm text-gray-11">
                {t(
                  'After this, a company picks a paid plan to continue. Leave it empty for a free plan that never ends. Trials that have started keep their end date.',
                )}
              </p>
            </div>
          )}
          {!form.isStart && (
            <SwitchField
              id="offered"
              label={t('Companies can pick it themselves')}
              detail={t('Off means only you can give it to a company.')}
              checked={form.isOffered}
              onChange={(isOffered) => set({ isOffered })}
            />
          )}
          {error !== null && (
            <p role="alert" className="text-sm text-danger-11">
              {plansUtils.problemText(error)}
            </p>
          )}
          <DialogFooter>
            {plan !== null && plan.companies === 0 && (
              <Button
                type="button"
                variant="ghost"
                className="sm:mr-auto"
                loading={remove.isPending}
                onClick={() => remove.mutate(plan.id, { onSuccess: onClose })}
              >
                {t('Delete plan')}
              </Button>
            )}
            <Button type="button" variant="outline" onClick={onClose}>
              {t('Cancel')}
            </Button>
            <Button
              type="submit"
              loading={save.isPending}
              disabled={change === null}
            >
              {t('Save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TextField({
  id,
  label,
  value,
  onChange,
  isNumber = false,
  ...rest
}: TextFieldProps) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`vb-plan-${id}`}>{label}</Label>
      <Input
        id={`vb-plan-${id}`}
        type={isNumber ? 'number' : 'text'}
        min={isNumber ? 0 : undefined}
        step={isNumber ? 'any' : undefined}
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        {...rest}
      />
    </div>
  );
}

function SwitchField({
  id,
  label,
  detail,
  checked,
  onChange,
}: SwitchFieldProps) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex flex-col gap-1">
        <Label htmlFor={`vb-plan-${id}`}>{label}</Label>
        <p className="text-sm text-gray-11">{detail}</p>
      </div>
      <Switch
        id={`vb-plan-${id}`}
        checked={checked}
        onCheckedChange={onChange}
      />
    </div>
  );
}

type TextFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  isNumber?: boolean;
  disabled?: boolean;
  placeholder?: string;
  maxLength?: number;
};

type SwitchFieldProps = {
  id: string;
  label: string;
  detail: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
};
