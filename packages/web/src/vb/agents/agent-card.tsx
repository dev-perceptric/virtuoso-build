import { t } from 'i18next';
import { Link } from 'react-router-dom';

import { Separator } from '@/components/ui/separator';
import { PieceIconWithPieceName } from '@/features/pieces/components/piece-icon-from-name';
import { cn } from '@/lib/utils';

import { AgentAvatar } from './agent-avatar';
import { agentCardUtils } from './agent-card-utils';
import { AgentSummary } from './agents-api';

export function AgentCard({
  agent,
  now,
}: {
  agent: AgentSummary;
  now: number;
}) {
  const lastRun = agentCardUtils.lastRunLabel({ lastRun: agent.lastRun, now });
  const icons = agentCardUtils.pieceIcons(agent.pieces);
  return (
    <Link
      to={`/agents/${agent.id}`}
      className="flex flex-col gap-4 rounded-lg border bg-background p-5 transition-colors hover:border-gray-8"
    >
      <div className="flex items-center gap-3">
        <AgentAvatar seed={agent.avatarSeed} />
        <div className="flex min-w-0 flex-col gap-1">
          <span className="truncate text-sm font-medium">{agent.name}</span>
          <span className="flex items-center gap-1.5 text-xs text-gray-11">
            <span
              className={cn('size-1.5 rounded-full', TONE_DOT[lastRun.tone])}
            />
            {lastRun.ago === null
              ? t('Never run')
              : t('Ran {ago} ago', { ago: lastRun.ago })}
          </span>
        </div>
      </div>
      <p className="line-clamp-2 min-h-10 text-sm text-gray-11">
        {agent.description.length > 0 ? agent.description : t('No description')}
      </p>
      <Separator />
      <div className="flex h-6 items-center gap-1.5">
        {icons.shown.map((pieceName) => (
          <PieceIconWithPieceName
            key={pieceName}
            pieceName={pieceName}
            size="sm"
            border={false}
          />
        ))}
        {icons.extra > 0 && (
          <span className="text-xs text-gray-11">{`+${icons.extra}`}</span>
        )}
        {agent.pieces.length === 0 && (
          <span className="text-xs text-gray-11">{t('No tools')}</span>
        )}
      </div>
    </Link>
  );
}

const TONE_DOT: Record<'ok' | 'failed' | 'idle', string> = {
  ok: 'bg-green-600',
  failed: 'bg-red-600',
  idle: 'bg-gray-8',
};
