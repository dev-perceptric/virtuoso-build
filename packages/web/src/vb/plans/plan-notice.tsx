import { t } from 'i18next';
import { Link, useLocation } from 'react-router-dom';

import { cn } from '@/lib/utils';

import { PlanStatus, vbPlansHooks } from './plans-api';
import { plansUtils } from './plans-utils';

export function PlanNotice() {
  const { data } = vbPlansHooks.useStatus();
  const { pathname } = useLocation();
  if (
    data === undefined ||
    !data.isOn ||
    (data.problem === null && !data.isReadOnly)
  ) {
    return null;
  }
  return (
    <div
      role="status"
      className={cn(
        'flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 text-sm',
        data.isReadOnly
          ? 'bg-danger-3 text-danger-11'
          : data.problem === 'trial'
          ? 'bg-gray-3 text-gray-12'
          : 'bg-warning-3 text-warning-11',
      )}
    >
      <span>{noticeText(data)}</span>
      {data.problem !== null && pathname !== PLAN_PATH && (
        <Link to={PLAN_PATH} className="font-medium underline">
          {data.problem === 'trial' ? t('See plans') : t('Open the Plan page')}
        </Link>
      )}
    </div>
  );
}

function noticeText({ problem, isReadOnly, graceEndsAt }: PlanStatus): string {
  if (problem === null) {
    return t(
      'Changes are paused for your company, so you can only look. Ask an admin to check the plan.',
    );
  }
  const date = graceEndsAt === null ? '' : plansUtils.day(graceEndsAt);
  if (problem === 'trial') {
    return isReadOnly
      ? t(
          'Changes are paused because your company has no active plan. Pick one to continue. Nothing is deleted.',
        )
      : t('Your free trial runs until {date}.', { date });
  }
  if (isReadOnly) {
    return problem === 'payment'
      ? t(
          'Changes are paused because the payment did not go through. Nothing is deleted.',
        )
      : t(
          'Changes are paused because your team is bigger than your plan. Nothing is deleted.',
        );
  }
  return problem === 'payment'
    ? t(
        'Your payment did not go through. Everything keeps working until {date}.',
        { date },
      )
    : t(
        'Your team is bigger than your plan. Everything keeps working until {date}.',
        { date },
      );
}

const PLAN_PATH = '/platform/plan';
