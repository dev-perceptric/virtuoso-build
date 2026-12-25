// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AiLimitNotice } from '@/vb/ai-use/ai-limit-notice';
import { AiUseSummary } from '@/vb/ai-use/ai-use-api';
import { VbAiUsePage } from '@/vb/ai-use/ai-use-page';
import { aiUseUtils } from '@/vb/ai-use/ai-use-utils';
import { appLoginsUtils } from '@/vb/app-logins/app-logins-utils';

const mocks = vi.hoisted(() => ({
  useSummary: vi.fn(),
  useStatus: vi.fn(),
  isAdmin: vi.fn(),
  useRatings: vi.fn(),
}));

vi.mock('i18next', () => ({
  t: (key: string, values: Record<string, unknown> = {}) =>
    key.replace(/{(\w+)}/g, (_, name) => String(values[name])),
}));
vi.mock('@/vb/ai-use/ai-use-api', () => ({
  vbAiUseHooks: {
    useSummary: mocks.useSummary,
    useStatus: mocks.useStatus,
    useSetLimit: () => ({ mutate: vi.fn(), isError: false }),
  },
}));
vi.mock('@/vb/chat/chat-api', () => ({
  vbChatHooks: { useRatings: mocks.useRatings },
}));
vi.mock('@/vb/plans/plans-api', () => ({
  vbPlansHooks: { useIsOn: () => false },
}));
vi.mock('@/hooks/authorization-hooks', () => ({
  useIsPlatformAdmin: mocks.isAdmin,
}));
vi.mock('@/hooks/company-hooks', () => ({
  companyHooks: {
    useCompanySpacesEnabled: () => true,
    useIsServerOperator: () => false,
  },
}));

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

afterEach(cleanup);

beforeEach(() => {
  mocks.isAdmin.mockReturnValue(true);
  mocks.useRatings.mockReturnValue({ data: undefined });
});

describe('AI use page', () => {
  it('lists why people liked or disliked answers, only while shared chats are on', () => {
    const rating = { id: 'r1', updated: new Date().toISOString(), rating: 'down', reason: 'Old price', personName: 'Ben Lopez', teamName: 'Shop' };
    mocks.useRatings.mockReturnValue({ data: { isOn: true, up: 4, down: 1, latest: [rating] } });
    show(summary({}));
    expect(screen.getByText('4 good')).toBeTruthy();
    expect(screen.getByText('Old price')).toBeTruthy();
    expect(screen.getByText(/Ben Lopez · Shop/)).toBeTruthy();
    cleanup();
    mocks.useRatings.mockReturnValue({ data: { isOn: false, up: 0, down: 0, latest: [] } });
    show(summary({}));
    expect(screen.queryByText('Answer ratings in Chat')).toBeNull();
  });

  it('shows the money used, the limit and who used it', () => {
    show(summary({ usedUsd: 3, limitUsd: 5 }));
    expect(screen.getByText('$3.00')).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('60');
    expect(screen.getByText('Lead sorter')).toBeTruthy();
    expect(screen.queryByText('All companies')).toBeNull();
  });

  it('says AI has stopped and when it starts again', () => {
    show(summary({ usedUsd: 5, limitUsd: 5, state: 'stopped' }));
    expect(screen.getByText(/The limit is reached/)).toBeTruthy();
  });

  it('shows no limit to a company with its own key', () => {
    show(summary({ key: 'own', ownKeyUsd: 12, usedUsd: 0 }));
    expect(screen.getByText('$12.00')).toBeTruthy();
    expect(screen.queryByRole('slider')).toBeNull();
  });

  it('points to the AI settings when there is no key at all', () => {
    show(summary({ key: 'none' }));
    expect(screen.getByRole('link', { name: 'Add an AI key' }).getAttribute('href')).toBe('/platform/ai');
  });
});

describe('Notice in Chat', () => {
  it.each([
    { status: { enabled: false, state: 'stopped' }, shown: false },
    { status: { enabled: true, state: 'ok' }, shown: false },
    { status: { enabled: true, state: 'near' }, shown: true },
    { status: { enabled: true, state: 'stopped' }, shown: true },
  ])('$status shows: $shown', ({ status, shown }) => {
    mocks.useStatus.mockReturnValue({ data: status });
    render(
      <MemoryRouter>
        <AiLimitNotice />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('status') !== null).toBe(shown);
  });

  it('only links admins to the numbers', () => {
    mocks.isAdmin.mockReturnValue(false);
    mocks.useStatus.mockReturnValue({
      data: { enabled: true, state: 'stopped' },
    });
    render(
      <MemoryRouter>
        <AiLimitNotice />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('Helpers', () => {
  it('never shows a small cost as nothing', () => {
    expect(aiUseUtils.dollars(0)).toBe('$0.00');
    expect(aiUseUtils.dollars(0.0004)).toBe('< $0.01');
  });

  it('starts December again in January', () => {
    expect(aiUseUtils.nextMonthStart('2026-12')).toBe('January 1');
  });

  it('lists set-up and often used services first and finds one by app', () => {
    const service = (host: string, app: string, clientId: string | null) => ({
      host,
      name: host,
      apps: [{ displayName: app, logoUrl: '' }],
      clientId,
    });
    const services = [
      service('a.test', 'Asana', null),
      service('slack.com', 'Slack', null),
      service('z.test', 'Zoom', 'id'),
    ];
    expect(
      appLoginsUtils
        .filter({ services, search: '' })
        .map((found) => found.host),
    ).toEqual(['z.test', 'slack.com', 'a.test']);
    expect(appLoginsUtils.filter({ services, search: 'asa' })).toHaveLength(1);
  });
});

function show(data: AiUseSummary) {
  mocks.useSummary.mockReturnValue({ data, isLoadingError: false });
  render(
    <MemoryRouter>
      <VbAiUsePage />
    </MemoryRouter>,
  );
}

function summary(changes: Partial<AiUseSummary>): AiUseSummary {
  return {
    enabled: true,
    month: '2026-12',
    key: 'shared',
    state: 'ok',
    usedUsd: 0,
    limitUsd: 5,
    ceilingUsd: 20,
    ownKeyUsd: 0,
    unpricedCalls: 0,
    lines: [
      {
        source: 'agent',
        agentId: 'a1',
        agentName: 'Lead sorter',
        costUsd: 2,
        calls: 4,
      },
    ],
    ...changes,
  };
}
