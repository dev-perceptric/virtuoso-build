import { t } from 'i18next';
import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import {
  AdminEmpty,
  AdminPage,
  AdminPageHeader,
  SettingsPanel,
} from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Slider } from '@/components/ui/slider';
import { companyHooks } from '@/hooks/company-hooks';
import { cn } from '@/lib/utils';

import { ChatRatingsPanel } from '../chat/chat-ratings-panel';
import { vbPlansHooks } from '../plans/plans-api';

import { AiUseLine, AiUseSummary, vbAiUseHooks } from './ai-use-api';
import { aiUseUtils } from './ai-use-utils';
import { CompanyLimits } from './company-limits';

export function VbAiUsePage() {
  const { data, isLoadingError, refetch } = vbAiUseHooks.useSummary();
  const spacesEnabled = companyHooks.useCompanySpacesEnabled();
  const isServerOperator = companyHooks.useIsServerOperator();

  return (
    <AdminPage>
      <AdminPageHeader
        title={t('AI use')}
        description={t('What Chat, agents and AI steps cost this month.')}
      />
      {isLoadingError ? (
        <DataFetchErrorState entity={t('AI use')} onRetry={() => refetch()} />
      ) : data === undefined ? (
        <Skeleton className="h-64" />
      ) : data.enabled ? (
        <>
          <SettingsPanel>
            <Total summary={data} />
          </SettingsPanel>
          <SettingsPanel title={t('Where it went')}>
            <WhereItWent summary={data} />
          </SettingsPanel>
          {spacesEnabled && isServerOperator && <CompanyLimits />}
        </>
      ) : (
        <AdminEmpty
          icon={<Sparkles />}
          title={t('AI use is not counted yet')}
          description={t('The server operator can turn this on.')}
        />
      )}
      <ChatRatingsPanel />
    </AdminPage>
  );
}

function Total({ summary }: { summary: AiUseSummary }) {
  const hasPlans = vbPlansHooks.useIsOn();
  if (summary.key === 'own') {
    return (
      <div className="flex flex-col gap-2 py-2">
        <BigNumber
          value={summary.ownKeyUsd}
          text={t('on your own AI key in {month}', {
            month: aiUseUtils.monthName(summary.month),
          })}
        />
        <p className="text-sm text-gray-11">
          {t(
            'Your AI provider bills you for this, so the VirtuosoBuild limit does not apply.',
          )}{' '}
          {summary.unpricedCalls > 0 &&
            t('{count} calls have no known price and are not in this total.', {
              count: summary.unpricedCalls,
            })}
        </p>
        {summary.usedUsd > 0 && (
          <p className="text-sm text-gray-11">
            {t('Before that, {amount} went on the VirtuosoBuild key.', {
              amount: aiUseUtils.dollars(summary.usedUsd),
            })}
          </p>
        )}
      </div>
    );
  }
  if (summary.key === 'none') {
    return (
      <AdminEmpty
        framed={false}
        icon={<Sparkles />}
        title={t('No AI is set up yet')}
        description={t('Add an AI key so Chat and agents can answer.')}
        action={
          <Button asChild>
            <Link to="/platform/ai">{t('Add an AI key')}</Link>
          </Button>
        }
      />
    );
  }
  const month = aiUseUtils.monthName(summary.month);
  const percent = aiUseUtils.percent({
    used: summary.usedUsd,
    of: summary.limitUsd,
  });
  return (
    <div className="flex flex-col gap-6 py-2">
      <div className="flex flex-col gap-4">
        <BigNumber
          value={summary.usedUsd}
          text={t('of your {limit} limit for {month}', {
            limit: aiUseUtils.dollars(summary.limitUsd),
            month,
          })}
        />
        <div
          role="progressbar"
          aria-label={t('AI limit used')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(percent)}
          className="h-3.5 overflow-hidden rounded-full bg-gray-4"
        >
          <div
            className={cn(
              'h-full rounded-full transition-[width]',
              aiUseUtils.barClass(summary.state),
            )}
            style={{ width: `${percent}%` }}
          />
        </div>
        <p
          className={cn(
            'text-sm text-gray-11',
            summary.state === 'stopped' && 'text-danger-11',
          )}
        >
          {summary.state === 'stopped'
            ? t(
                'The limit is reached, so Chat and agents have stopped. They start again on {date}, or when the limit goes up.',
                { date: aiUseUtils.nextMonthStart(summary.month) },
              )
            : t(
                'Admins get an email at 80%. New answers stop at 100%, and nothing extra is charged.',
              )}
        </p>
      </div>
      <MonthlyLimit
        key={`${summary.limitUsd}-${summary.ceilingUsd}`}
        limitUsd={summary.limitUsd}
        ceilingUsd={summary.ceilingUsd}
      />
      <p className="text-sm text-gray-11">
        {t('Need more?')}{' '}
        <Link to="/platform/ai" className="underline">
          {t('Add your own AI key')}
        </Link>
        {hasPlans && (
          <>
            {' '}
            {t('or')}{' '}
            <Link to="/platform/plan" className="underline">
              {t('pick a bigger plan')}
            </Link>
          </>
        )}
      </p>
    </div>
  );
}

function BigNumber({ value, text }: { value: number; text: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span className="text-5xl font-light tracking-tight tabular-nums text-gray-12">
        {aiUseUtils.dollars(value)}
      </span>
      <span className="text-lg text-gray-11">{text}</span>
    </div>
  );
}

function MonthlyLimit({
  limitUsd,
  ceilingUsd,
}: {
  limitUsd: number;
  ceilingUsd: number;
}) {
  const [value, setValue] = useState(limitUsd);
  const { mutate, isError } = vbAiUseHooks.useSetLimit();
  if (ceilingUsd <= 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <span id="vb-ai-limit" className="text-sm font-medium">
          {t('Monthly limit')}
        </span>
        <Slider
          {...aiUseUtils.slider(ceilingUsd)}
          className="min-w-48 flex-1 py-3"
          aria-labelledby="vb-ai-limit"
          aria-valuetext={aiUseUtils.dollars(value)}
          value={[value]}
          onValueChange={([next]) => setValue(next)}
          onValueCommit={([next]) =>
            mutate(next, { onError: () => setValue(limitUsd) })
          }
        />
        <span className="min-w-16 text-right text-sm font-semibold tabular-nums">
          {aiUseUtils.dollars(value)}
        </span>
      </div>
      {isError && (
        <p className="text-sm text-danger-11">
          {t("Couldn't save the limit. Try again.")}
        </p>
      )}
    </div>
  );
}

function WhereItWent({ summary }: { summary: AiUseSummary }) {
  if (summary.lines.length === 0) {
    return (
      <p className="text-sm text-gray-11">
        {t('Nothing yet this month. Ask something in Chat to get started.')}
      </p>
    );
  }
  const most = Math.max(...summary.lines.map((line) => line.costUsd));
  return (
    <ul className="flex flex-col">
      {summary.lines.map((line) => (
        <WhereLine
          key={`${line.source}-${line.agentId}`}
          line={line}
          most={most}
        />
      ))}
    </ul>
  );
}

function WhereLine({ line, most }: { line: AiUseLine; most: number }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_4.5rem] items-center gap-4 py-2 text-sm">
      <span className="truncate">{aiUseUtils.lineName(line)}</span>
      <span
        aria-hidden
        className="h-3 min-w-0.5 rounded-sm bg-accent-9"
        style={{
          width: `${aiUseUtils.percent({ used: line.costUsd, of: most })}%`,
        }}
      />
      <span className="text-right tabular-nums">
        {aiUseUtils.dollars(line.costUsd)}
      </span>
    </li>
  );
}
