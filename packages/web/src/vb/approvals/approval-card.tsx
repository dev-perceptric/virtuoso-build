import { t } from 'i18next';
import { Plug } from 'lucide-react';
import { ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { PieceIconWithPieceName } from '@/features/pieces/components/piece-icon-from-name';
import { cn } from '@/lib/utils';

import { approvalCardUtils, ApprovalPlace } from './approval-card-utils';
import { Approval, vbApprovalsHooks } from './approvals-api';

export function ApprovalCards({
  ids,
  place,
  onDecided,
}: {
  ids: string[];
  place: ApprovalPlace;
  onDecided?: (approval: Approval) => void;
}) {
  const results = vbApprovalsHooks.useApprovals(ids);
  vbApprovalsHooks.useRefreshStatus(ids.join());
  return (
    <div className="flex flex-col gap-3">
      {results.map((result, index) =>
        result.data === undefined ? (
          <p key={ids[index]} className="text-sm text-gray-11">
            {result.isError
              ? t('This approval is not available to you.')
              : t('Loading…')}
          </p>
        ) : (
          <ApprovalCard
            key={ids[index]}
            approval={result.data}
            place={place}
            onDecided={onDecided}
          />
        ),
      )}
    </div>
  );
}

export function ApprovalCard({
  approval,
  place,
  onDecided,
}: {
  approval: Approval;
  place: ApprovalPlace;
  onDecided?: (approval: Approval) => void;
}) {
  const decide = vbApprovalsHooks.useDecide();
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const { mutate } = decide;

  const answer = (decision: 'approve' | 'decline') =>
    mutate(
      { id: approval.id, decision },
      { onSuccess: (next) => onDecided?.(next) },
    );

  useEffect(() => {
    if (secondsLeft === null) {
      return;
    }
    const timer = setTimeout(() => {
      if (secondsLeft > 1) {
        setSecondsLeft(secondsLeft - 1);
        return;
      }
      setSecondsLeft(null);
      answer('approve');
    }, SECOND_MS);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  const label = approvalCardUtils.statusLabel(approval.status);

  return (
    <section
      aria-label={approval.title}
      className="flex flex-col overflow-hidden rounded-xl border bg-gray-1"
    >
      <header className="flex items-start gap-3 px-4 pb-3 pt-4">
        {approval.pieceName === null ? (
          <Plug className="mt-0.5 size-5 shrink-0 text-gray-11" />
        ) : (
          <PieceIconWithPieceName
            pieceName={approval.pieceName}
            size="sm"
            border={false}
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <h3 className="text-sm font-semibold">{approval.title}</h3>
          <p className="text-xs text-gray-11">
            {approvalCardUtils.origin(approval)}
          </p>
        </div>
        <span
          className={cn(
            'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium',
            STATUS_COLORS[label.tone],
          )}
        >
          {label.text}
        </span>
      </header>
      <dl className="flex max-h-80 flex-col gap-2 overflow-y-auto border-t px-4 py-3 text-sm">
        {approval.connectionName !== null && (
          <DetailRow label={t('Using')} value={approval.connectionName} />
        )}
        {approval.details.map((detail) => (
          <DetailRow
            key={detail.label}
            label={detail.label}
            value={detail.value}
          />
        ))}
      </dl>
      <footer className="flex flex-wrap items-center gap-2 border-t px-4 py-3">
        <Footer
          approval={approval}
          place={place}
          secondsLeft={secondsLeft}
          busy={decide.isPending}
          onUndo={() => setSecondsLeft(null)}
          onApprove={() => setSecondsLeft(UNDO_SECONDS)}
          onDecline={() => answer('decline')}
        />
      </footer>
      {decide.isError && (
        <p className="px-4 pb-3 text-sm text-danger-11">
          {t('That did not go through. Please try again.')}
        </p>
      )}
    </section>
  );
}

function Footer({
  approval,
  place,
  secondsLeft,
  busy,
  onUndo,
  onApprove,
  onDecline,
}: {
  approval: Approval;
  place: ApprovalPlace;
  secondsLeft: number | null;
  busy: boolean;
  onUndo: () => void;
  onApprove: () => void;
  onDecline: () => void;
}): ReactNode {
  if (approval.status !== 'pending') {
    return (
      <>
        <p className="flex-1 text-sm text-gray-11">
          {approvalCardUtils.outcome(approval)}
        </p>
        <SourceLink approval={approval} place={place} />
      </>
    );
  }
  if (busy) {
    return (
      <p className="flex-1 animate-pulse text-sm text-gray-11">
        {t('Working on it…')}
      </p>
    );
  }
  if (secondsLeft !== null) {
    return (
      <>
        <p className="flex-1 animate-pulse text-sm" role="status">
          {t('Going ahead in {seconds}…', { seconds: secondsLeft })}
        </p>
        <Button variant="outline" size="sm" onClick={onUndo}>
          {t('Undo')}
        </Button>
      </>
    );
  }
  return (
    <>
      <p className="basis-full text-xs text-balance sm:basis-0 sm:grow text-gray-11">
        {approval.classification === 'DESTRUCTIVE'
          ? t('This removes something. Nothing happens until you approve.')
          : t('Nothing happens until you approve.')}
      </p>
      <Button
        variant="outline"
        size="sm"
        className="ml-auto"
        onClick={onDecline}
      >
        {t('Decline')}
      </Button>
      <Button size="sm" onClick={onApprove}>
        {t('Approve')}
      </Button>
    </>
  );
}

function SourceLink({
  approval,
  place,
}: {
  approval: Approval;
  place: ApprovalPlace;
}): ReactNode {
  const to = approvalCardUtils.sourcePath({ ...approval, place });
  return to === null ? null : (
    <Button variant="ghost" size="sm" asChild>
      <Link to={to}>
        {approval.agentId === null ? t('Open chat') : t('Open agent')}
      </Link>
    </Button>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-1 gap-0.5 sm:grid-cols-[120px_1fr] sm:gap-3">
      <dt className="text-gray-11">{label}</dt>
      <dd className="min-w-0 whitespace-pre-wrap break-words">{value}</dd>
    </div>
  );
}

const SECOND_MS = 1000;
const UNDO_SECONDS = 5;
const STATUS_COLORS = {
  waiting: 'bg-warning-3 text-warning-11',
  busy: 'bg-gray-3 text-gray-11',
  good: 'bg-success-3 text-success-11',
  bad: 'bg-danger-3 text-danger-11',
  quiet: 'bg-gray-3 text-gray-11',
};
