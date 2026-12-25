import { t } from 'i18next';

import { cn } from '@/lib/utils';

import { AgentToolRule } from './agents-api';

export function AgentToolRulePicker({
  rule,
  actionName,
  classification,
  onChange,
}: {
  rule: AgentToolRule | undefined;
  actionName: string;
  classification: string | undefined;
  onChange: (rule: AgentToolRule) => void;
}) {
  const isRawCall = actionName === RAW_CALL_ACTION;
  const isRead =
    !isRawCall && (classification === 'READ' || classification === 'SEARCH');
  const alwaysAsks = isRawCall || classification === 'DESTRUCTIVE';
  const current = currentRule({ rule, isRead, alwaysAsks });
  const labels: Record<AgentToolRule, string> = {
    auto: t('Runs'),
    ask: t('Asks first'),
    off: t('Off'),
  };

  return (
    <div className="grid grid-cols-[160px_1fr] items-center gap-3">
      <span className="text-sm">{t('What it may do')}</span>
      <div
        role="group"
        aria-label={t('What it may do')}
        className="inline-flex w-fit rounded-md bg-gray-3 p-0.5"
      >
        {RULES.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === current}
            disabled={option === 'auto' && alwaysAsks}
            onClick={() => onChange(option)}
            className={cn(
              'whitespace-nowrap rounded px-3 py-1 text-xs text-gray-11 disabled:cursor-not-allowed disabled:opacity-40',
              option === current &&
                'bg-gray-1 font-medium text-gray-12 shadow-sm',
            )}
          >
            {labels[option]}
          </button>
        ))}
      </div>
      {alwaysAsks && (
        <p className="col-start-2 text-xs text-gray-11">
          {t('This one can remove or change anything, so it always asks.')}
        </p>
      )}
      {rule === undefined && !isRead && (
        <p className="col-start-2 text-xs text-gray-11">
          {t(
            'When a flow starts this agent, this still runs without asking. Pick a choice to change that.',
          )}
        </p>
      )}
    </div>
  );
}

function currentRule({
  rule,
  isRead,
  alwaysAsks,
}: {
  rule: AgentToolRule | undefined;
  isRead: boolean;
  alwaysAsks: boolean;
}): AgentToolRule {
  if (rule === 'off') {
    return 'off';
  }
  if (alwaysAsks) {
    return 'ask';
  }
  return rule ?? (isRead ? 'auto' : 'ask');
}

const RAW_CALL_ACTION = 'custom_api_call';
const RULES: AgentToolRule[] = ['auto', 'ask', 'off'];
