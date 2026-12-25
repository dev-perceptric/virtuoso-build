import { t } from 'i18next';

import { AiLimitState, AiUseLine } from './ai-use-api';

export const aiUseUtils = {
  dollars(value: number): string {
    const shown = value > 0 && value < SMALLEST_SHOWN ? SMALLEST_SHOWN : value;
    const text = new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: 'USD',
    }).format(shown);
    return shown === value ? text : `< ${text}`;
  },
  monthName(month: string): string {
    return new Date(`${month}-01T00:00:00Z`).toLocaleString(undefined, {
      month: 'long',
      timeZone: 'UTC',
    });
  },
  nextMonthStart(month: string): string {
    const [year, number] = month.split('-').map(Number);
    return new Date(Date.UTC(year, number, 1)).toLocaleString(undefined, {
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    });
  },
  percent({ used, of }: { used: number; of: number }): number {
    if (of <= 0) {
      return used > 0 ? 100 : 0;
    }
    return Math.min(100, (used / of) * 100);
  },
  lineName(line: AiUseLine): string {
    if (line.source === 'chat') {
      return t('Chat');
    }
    if (line.source === 'library') {
      return t('Reading and searching Knowledge');
    }
    if (line.source === 'flow') {
      return t('AI steps in automations');
    }
    return line.agentName ?? t('Deleted agent');
  },
  barClass(state: AiLimitState): string {
    const classes: Record<AiLimitState, string> = {
      ok: 'bg-accent-9',
      near: 'bg-warning-9',
      stopped: 'bg-danger-9',
    };
    return classes[state];
  },
  slider(ceilingUsd: number): { min: number; max: number; step: number } {
    const step = ceilingUsd > 100 ? 10 : ceilingUsd >= 5 ? 1 : 0.5;
    return { min: Math.min(step, ceilingUsd), max: ceilingUsd, step };
  },
};

const SMALLEST_SHOWN = 0.01;
