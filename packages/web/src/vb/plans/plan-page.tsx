import { t } from 'i18next';
import { Check, Wallet } from 'lucide-react';
import { ReactNode, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import {
  AdminEmpty,
  adminLayout,
  AdminPage,
  AdminPageHeader,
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
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

import { aiUseUtils } from '../ai-use/ai-use-utils';

import { CompanyPlan, Plan, PlanAction, vbPlansHooks } from './plans-api';
import { plansUtils } from './plans-utils';

export function VbPlanPage() {
  const [params] = useSearchParams();
  const isPaid = params.has('paid');
  const { data, isLoadingError, refetch } = vbPlansHooks.useOwn({
    isBack: isPaid || params.has('back'),
  });
  const go = vbPlansHooks.useGoTo();
  return (
    <AdminPage>
      <AdminPageHeader
        title={t('Plan')}
        description={t('What your company pays for, and how much is used.')}
      />
      {isLoadingError ? (
        <DataFetchErrorState
          entity={t('your plan')}
          onRetry={() => refetch()}
        />
      ) : data === undefined ? (
        <Skeleton className="h-64" />
      ) : !data.isOn ? (
        <AdminEmpty
          icon={<Wallet />}
          title={t('There are no plans on this server')}
          description={t('Everything is available to your company.')}
        />
      ) : (
        <>
          {isPaid && <PaidNote plan={data} />}
          {go.isError && (
            <p role="alert" className="text-sm text-danger-11">
              {plansUtils.problemText(go.error)}
            </p>
          )}
          <SettingsPanel>
            <Current plan={data} isBusy={go.isPending} onGo={go.mutate} />
          </SettingsPanel>
          <Offers plan={data} isBusy={go.isPending} onGo={go.mutate} />
          {data.hasInvoices && data.canPay && (
            <SettingsPanel flush>
              <SettingsRow
                title={t('Cards and invoices')}
                description={t(
                  'Change your card or billing details, and download invoices.',
                )}
              >
                <Button
                  variant="outline"
                  size="sm"
                  disabled={go.isPending}
                  onClick={() => go.mutate({ type: 'payments' })}
                >
                  {t('Open')}
                </Button>
              </SettingsRow>
            </SettingsPanel>
          )}
        </>
      )}
    </AdminPage>
  );
}

function PaidNote({ plan }: { plan: CompanyPlan }) {
  const refresh = vbPlansHooks.useRefresh();
  if (plan.source === 'stripe' && plan.problem === null) {
    return (
      <p
        role="status"
        className="rounded-md bg-success-3 px-3 py-2 text-sm text-success-11"
      >
        {t('Thank you. You are on {plan} now.', {
          plan: plan.plan?.name ?? '',
        })}
      </p>
    );
  }
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-gray-3 px-3 py-2 text-sm"
    >
      <span>
        {t('Your payment is still being checked. This can take a minute.')}
      </span>
      <Button
        variant="outline"
        size="sm"
        loading={refresh.isPending}
        onClick={() => refresh.mutate()}
      >
        {t('Check again')}
      </Button>
    </div>
  );
}

function Current({ plan, isBusy, onGo }: PlanPartProps) {
  const [isCancelling, setIsCancelling] = useState(false);
  const { use } = plan;
  return (
    <div className="flex flex-col gap-6 py-2">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-3xl font-light tracking-tight text-gray-12">
              {plan.plan?.name ?? t('No plan yet')}
            </h2>
            {plan.isTest && (
              <Badge variant="warning">
                {t('Test mode, no real money moves')}
              </Badge>
            )}
          </div>
          <p className="text-sm text-gray-11">{moneyText(plan)}</p>
          {plan.next !== null && (
            <p className="text-sm text-gray-12">
              {t('Changes to {plan} on {date}.', {
                plan: plan.next.name,
                date: plansUtils.day(plan.next.at),
              })}
            </p>
          )}
        </div>
        {plan.hasSubscription && plan.canPay && (
          <div className="flex gap-2">
            {plan.problem === 'payment' && (
              <Button
                size="sm"
                disabled={isBusy}
                onClick={() => onGo({ type: 'payments' })}
              >
                {t('Update card')}
              </Button>
            )}
            {plan.cancelAt !== null || plan.next !== null ? (
              <Button
                size="sm"
                disabled={isBusy}
                onClick={() => onGo({ type: 'payments' })}
              >
                {t('Keep my plan')}
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                disabled={isBusy}
                onClick={() => setIsCancelling(true)}
              >
                {t('Cancel plan')}
              </Button>
            )}
          </div>
        )}
      </div>
      <div className="grid gap-6 sm:grid-cols-3">
        <Meter
          label={t('People')}
          used={use.people + use.invited}
          of={plan.plan?.people ?? null}
          detail={
            use.invited > 0
              ? t('{count} still invited', { count: use.invited })
              : null
          }
        />
        <Meter
          label={t('AI this month')}
          used={use.aiUsd}
          of={plan.plan?.aiUsd ?? null}
          show={aiUseUtils.dollars}
          detail={
            use.hasOwnAiKey ? t('You use your own AI key, so no limit') : null
          }
        />
        <Meter
          label={t('Knowledge pages')}
          used={use.pages}
          of={plan.plan?.pages ?? null}
          detail={null}
        />
      </div>
      {isCancelling && (
        <CancelDialog
          plan={plan}
          isBusy={isBusy}
          onGo={onGo}
          onClose={() => setIsCancelling(false)}
        />
      )}
    </div>
  );
}

function Meter({
  label,
  used,
  of,
  show = (value) => value.toLocaleString(),
  detail,
}: MeterProps) {
  const percent = of === null ? 0 : aiUseUtils.percent({ used, of });
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-gray-11">{label}</span>
        <span className="tabular-nums text-gray-12">
          {of === null
            ? show(used)
            : t('{used} of {limit}', { used: show(used), limit: show(of) })}
        </span>
      </div>
      {of !== null && (
        <div
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(percent)}
          className="h-2 overflow-hidden rounded-full bg-gray-4"
        >
          <div
            className={cn(
              'h-full rounded-full',
              used > of
                ? 'bg-danger-9'
                : percent >= 80
                ? 'bg-warning-9'
                : 'bg-accent-9',
            )}
            style={{ width: `${percent}%` }}
          />
        </div>
      )}
      {detail !== null && <p className="text-xs text-gray-11">{detail}</p>}
    </div>
  );
}

function Offers({ plan, isBusy, onGo }: PlanPartProps) {
  const [choosing, setChoosing] = useState<Plan | null>(null);
  const offers = plan.offers.filter(
    (offer) =>
      offer.trialDays === null && (!offer.isStart || !plan.hasSubscription),
  );
  if (offers.length === 0) {
    return null;
  }
  const canChoose = plan.next === null && plan.cancelAt === null;
  return (
    <section aria-labelledby="vb-plans" className="flex flex-col gap-3">
      <h2 id="vb-plans" className="text-sm font-semibold text-gray-12">
        {t('Plans')}
      </h2>
      {!plan.canPay && (
        <p className="text-sm text-gray-11">
          {t(
            'Paying is not open yet. Ask the people who run this server about a bigger plan.',
          )}
        </p>
      )}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {offers.map((offer) => (
          <OfferCard
            key={offer.id}
            offer={offer}
            plan={plan}
            canChoose={canChoose && (plan.canPay || offer.isStart)}
            isBusy={isBusy}
            onChoose={() => setChoosing(offer)}
          />
        ))}
      </ul>
      {!canChoose && (
        <p className="text-sm text-gray-11">
          {t('To pick another plan, press “Keep my plan” first.')}
        </p>
      )}
      {choosing !== null && (
        <ChooseDialog
          offer={choosing}
          plan={plan}
          isBusy={isBusy}
          onGo={onGo}
          onClose={() => setChoosing(null)}
        />
      )}
    </section>
  );
}

function OfferCard({
  offer,
  plan,
  canChoose,
  isBusy,
  onChoose,
}: OfferCardProps) {
  const isEnded = plan.source === 'stripe' && !plan.hasSubscription;
  const isCurrent = plan.plan?.id === offer.id && !isEnded;
  return (
    <li
      className={cn(
        'flex flex-col gap-4 rounded-xl border bg-gray-1 p-5',
        isCurrent && 'border-accent-9',
      )}
    >
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold text-gray-12">{offer.name}</h3>
        {offer.about.length > 0 && (
          <p className="text-sm text-gray-11">{offer.about}</p>
        )}
      </div>
      <p className="flex items-baseline gap-1">
        <span className="text-3xl font-light tracking-tight tabular-nums">
          {offer.priceCents === 0
            ? t('Free')
            : plansUtils.price(offer.priceCents)}
        </span>
        {offer.priceCents > 0 && (
          <span className="text-sm text-gray-11">{t('a month')}</span>
        )}
      </p>
      <ul className="flex flex-1 flex-col gap-2 text-sm">
        {[
          plansUtils.peopleText(offer.people),
          plansUtils.aiText(offer.aiUsd),
          plansUtils.pagesText(offer.pages),
        ].map((text) => (
          <li key={text} className="flex items-start gap-2">
            <Check aria-hidden className="mt-0.5 size-4 text-accent-11" />
            {text}
          </li>
        ))}
      </ul>
      {isCurrent ? (
        <p className="flex h-8 items-center text-sm font-medium text-accent-11">
          {t('Your plan')}
        </p>
      ) : (
        <Button
          variant="outline"
          disabled={!canChoose || isBusy}
          onClick={onChoose}
          aria-label={t('Choose {plan}', { plan: offer.name })}
        >
          {t('Choose')}
        </Button>
      )}
    </li>
  );
}

function ChooseDialog({
  offer,
  plan,
  isBusy,
  onGo,
  onClose,
}: PlanPartProps & { offer: Plan; onClose: () => void }) {
  const warnings = plansUtils.whatDoesNotFit({ plan: offer, use: plan.use });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={adminLayout.dialog.sm}>
        <DialogHeader>
          <DialogTitle>
            {t('Change to {plan}?', { plan: offer.name })}
          </DialogTitle>
          <DialogDescription>{changeText({ offer, plan })}</DialogDescription>
        </DialogHeader>
        {warnings.length > 0 && (
          <ul className="flex flex-col gap-1 rounded-md bg-warning-3 px-3 py-2 text-sm text-warning-11">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t('Not now')}
          </Button>
          <Button
            type="button"
            loading={isBusy}
            onClick={() => {
              onGo({ type: 'choose', planId: offer.id });
              onClose();
            }}
          >
            {offer.priceCents === 0
              ? t('Change plan')
              : t('Continue to payment')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CancelDialog({
  plan,
  isBusy,
  onGo,
  onClose,
}: PlanPartProps & { onClose: () => void }) {
  const start = plan.offers.find((offer) => offer.isStart);
  const warnings =
    start === undefined || start.trialDays !== null
      ? []
      : plansUtils.whatDoesNotFit({ plan: start, use: plan.use });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={adminLayout.dialog.sm}>
        <DialogHeader>
          <DialogTitle>
            {t('Cancel {plan}?', { plan: plan.plan?.name ?? '' })}
          </DialogTitle>
          <DialogDescription>
            {t(
              'Everything keeps working until the month you paid for is over. Nothing is deleted.',
            )}{' '}
            {start !== undefined &&
              (start.trialDays === null
                ? t('After that you are on {plan}.', { plan: start.name })
                : t(
                    'After that, people can look but not change anything until you pick a plan again.',
                  ))}
          </DialogDescription>
        </DialogHeader>
        {warnings.length > 0 && (
          <ul className="flex flex-col gap-1 rounded-md bg-warning-3 px-3 py-2 text-sm text-warning-11">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t('Keep my plan')}
          </Button>
          <Button
            type="button"
            variant="destructive"
            loading={isBusy}
            onClick={() => {
              onGo({ type: 'cancel' });
              onClose();
            }}
          >
            {t('Continue to cancel')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function moneyText(plan: CompanyPlan): ReactNode {
  if (plan.problem === 'payment') {
    return plan.hasSubscription
      ? t('The last payment did not go through. Check your card.')
      : t('This plan ended because a payment failed. Pick a plan to go on.');
  }
  if (plan.problem === 'people') {
    return (
      <>
        {t('Your team is bigger than this plan. Pick a bigger plan or')}{' '}
        <Link to="/platform/users" className="underline">
          {t('remove some people')}
        </Link>
        .
      </>
    );
  }
  if (plan.problem === 'trial') {
    return plan.isReadOnly
      ? t(
          'Your company has no active plan. Pick one to continue. Nothing is deleted.',
        )
      : t('Free until {date}, no card needed.', {
          date: plansUtils.day(plan.graceEndsAt ?? ''),
        });
  }
  if (plan.source === 'given') {
    return t('Your company has this plan without paying.');
  }
  if (!plan.hasSubscription) {
    return plan.plan === null
      ? t('Your company has no limits from a plan.')
      : t('Free, no card needed.');
  }
  const price = plansUtils.price(plan.priceCents ?? 0);
  if (plan.cancelAt !== null) {
    return t('Paid until {date}. It ends then and nothing more is charged.', {
      date: plansUtils.day(plan.cancelAt),
    });
  }
  return plan.paidUntil === null
    ? t('{price} a month.', { price })
    : t('{price} a month. Next payment on {date}.', {
        price,
        date: plansUtils.day(plan.paidUntil),
      });
}

function changeText({
  offer,
  plan,
}: {
  offer: Plan;
  plan: CompanyPlan;
}): string {
  if (offer.priceCents === 0) {
    return t('This plan is free and starts right away.');
  }
  if (!plan.hasSubscription) {
    return t(
      '{price} a month. You pay on a Stripe page and can cancel at any time.',
      { price: plansUtils.price(offer.priceCents) },
    );
  }
  return offer.priceCents > (plan.priceCents ?? 0)
    ? t(
        'It starts as soon as you pay. Stripe shows the exact amount first, minus what is left of this month.',
      )
    : t(
        'You keep your current plan until the month you paid for is over. Then you pay {price} a month.',
        { price: plansUtils.price(offer.priceCents) },
      );
}

type PlanPartProps = {
  plan: CompanyPlan;
  isBusy: boolean;
  onGo: (action: PlanAction) => void;
};

type MeterProps = {
  label: string;
  used: number;
  of: number | null;
  show?: (value: number) => string;
  detail: string | null;
};

type OfferCardProps = {
  offer: Plan;
  plan: CompanyPlan;
  canChoose: boolean;
  isBusy: boolean;
  onChoose: () => void;
};
