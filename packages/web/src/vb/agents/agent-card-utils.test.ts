import { describe, expect, it } from 'vitest';

import { agentCardUtils } from './agent-card-utils';

const NOW = Date.parse('2026-12-19T10:00:00Z');

describe('agent card', () => {
  it('shows how long ago the agent ran', () => {
    const label = agentCardUtils.lastRunLabel({
      lastRun: { status: 'succeeded', created: '2026-12-19T09:56:00Z' },
      now: NOW,
    });
    expect(label).toEqual({ text: 'Ran 4 min ago', tone: 'ok' });
  });

  it('says Never run when there is no run', () => {
    expect(agentCardUtils.lastRunLabel({ lastRun: null, now: NOW })).toEqual({
      text: 'Never run',
      tone: 'idle',
    });
  });

  it('marks a failed last run', () => {
    const label = agentCardUtils.lastRunLabel({
      lastRun: { status: 'failed', created: '2026-12-19T08:00:00Z' },
      now: NOW,
    });
    expect(label).toEqual({ text: 'Ran 2 h ago', tone: 'failed' });
  });

  it('shows 4 piece icons and +2 for 6 pieces', () => {
    const layout = agentCardUtils.pieceIcons(['a', 'b', 'c', 'd', 'e', 'f']);
    expect(layout.shown).toEqual(['a', 'b', 'c', 'd']);
    expect(`+${layout.extra}`).toBe('+2');
  });

  it('draws the same avatar for the same seed', () => {
    const first = agentCardUtils.avatarPixels('seed_123');
    expect(agentCardUtils.avatarPixels('seed_123')).toEqual(first);
    expect(agentCardUtils.avatarPixels('seed_456')).not.toEqual(first);
    expect(first.rows).toHaveLength(8);
    expect(first.rows.every((row) => row.length === 8)).toBe(true);
    expect(
      first.rows.every((row) => row.join() === [...row].reverse().join()),
    ).toBe(true);
  });
});
