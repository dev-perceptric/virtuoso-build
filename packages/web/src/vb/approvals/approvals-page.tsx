import { t } from 'i18next';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { useState } from 'react';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

import { ApprovalCard } from './approval-card';
import { approvalCardUtils } from './approval-card-utils';
import { Approval, vbApprovalsHooks } from './approvals-api';

export function VbApprovalsPage() {
  const { data, isLoadingError, refetch } = vbApprovalsHooks.useList();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  if (isLoadingError) {
    return (
      <div className="p-10">
        <DataFetchErrorState
          entity={t('approvals')}
          onRetry={() => refetch()}
        />
      </div>
    );
  }
  if (data === undefined) {
    return <Skeleton className="m-10 h-64" />;
  }

  const waiting = data.filter((approval) => approval.status === 'pending');
  const answered = data.filter((approval) => approval.status !== 'pending');
  const picked = data.find((approval) => approval.id === selectedId);
  const shown = picked ?? waiting[0] ?? answered[0];

  return (
    <div className="flex h-full min-h-0 w-full">
      <div
        className={cn(
          'w-full shrink-0 flex-col overflow-y-auto border-r md:flex md:w-80',
          picked === undefined ? 'flex' : 'hidden',
        )}
      >
        <div className="flex flex-col gap-1 px-5 pb-4 pt-6">
          <h1 className="text-xl font-semibold tracking-tight">
            {t('Approvals')}
          </h1>
          <p className="text-sm text-gray-11">
            {approvalCardUtils.waitingText(waiting.length)}
          </p>
        </div>
        <ApprovalRows
          approvals={waiting}
          shownId={shown?.id}
          onPick={setSelectedId}
        />
        {answered.length > 0 && (
          <h2 className="px-5 pb-1 pt-5 text-xs font-medium text-gray-11">
            {t('Answered')}
          </h2>
        )}
        <ApprovalRows
          approvals={answered}
          shownId={shown?.id}
          onPick={setSelectedId}
        />
      </div>
      <div
        className={cn(
          'min-w-0 flex-1 overflow-y-auto p-6 md:block',
          picked === undefined && 'hidden',
        )}
      >
        {shown === undefined ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <ShieldCheck className="size-10 text-gray-9" />
            <p className="max-w-sm text-sm text-gray-11">
              {t(
                'When Chat or an agent wants to send, change or delete something, it asks here first.',
              )}
            </p>
          </div>
        ) : (
          <div className="mx-auto flex max-w-2xl flex-col gap-3">
            <Button
              variant="ghost"
              size="sm"
              className="self-start md:hidden"
              onClick={() => setSelectedId(null)}
            >
              <ArrowLeft className="size-4" />
              {t('All approvals')}
            </Button>
            <ApprovalCard
              place="inbox"
              key={shown.id}
              approval={shown}
              onDecided={(next) => setSelectedId(next.id)}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function ApprovalRows({
  approvals,
  shownId,
  onPick,
}: {
  approvals: Approval[];
  shownId: string | undefined;
  onPick: (id: string) => void;
}) {
  return (
    <div className="flex flex-col gap-0.5 px-2">
      {approvals.map((approval) => (
        <button
          key={approval.id}
          type="button"
          onClick={() => onPick(approval.id)}
          aria-current={approval.id === shownId}
          className={cn(
            'flex flex-col gap-0.5 rounded-md px-3 py-2 text-left hover:bg-gray-3',
            approval.id === shownId && 'md:bg-gray-3',
          )}
        >
          <span className="truncate text-sm font-medium">{approval.title}</span>
          <span className="truncate text-xs text-gray-11">
            {[
              approvalCardUtils.origin(approval),
              approval.status === 'pending'
                ? null
                : approvalCardUtils.statusLabel(approval.status).text,
            ]
              .filter((part) => part !== null)
              .join(' · ')}
          </span>
        </button>
      ))}
    </div>
  );
}
