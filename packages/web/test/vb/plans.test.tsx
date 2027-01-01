// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PlanNotice } from '@/vb/plans/plan-notice';
import { VbPlanPage } from '@/vb/plans/plan-page';
import { CompanyPlan, CompanyWithPlan, Plan } from '@/vb/plans/plans-api';
import { plansUtils } from '@/vb/plans/plans-utils';

const mocks = vi.hoisted(() => ({
  useOwn: vi.fn(),
  useStatus: vi.fn(),
  goTo: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock('i18next', () => ({
  t: (key: string, values: Record<string, unknown> = {}) =>
    key.replace(/{(\w+)}/g, (_, name) => String(values[name])),
}));
vi.mock('@/vb/plans/plans-api', () => ({
  vbPlansHooks: {
    useOwn: mocks.useOwn,
    useStatus: mocks.useStatus,
    useGoTo: () => ({ mutate: mocks.goTo, isPending: false, isError: false }),
    useRefresh: () => ({ mutate: mocks.refresh, isPending: false }),
  },
}));

afterEach(cleanup);
beforeEach(() => vi.clearAllMocks());

describe('Plan page', () => {
  it('shows what is used and lets an admin pick a plan', () => {
    show({});
    expect(screen.getByText('3 of 5')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Choose Team' }));
    expect(screen.getByRole('dialog').textContent).toContain('$49 a month');
    fireEvent.click(
      screen.getByRole('button', { name: 'Continue to payment' }),
    );
    expect(mocks.goTo).toHaveBeenCalledWith({ type: 'choose', planId: 'team' });
  });

  it('says what does not fit in a smaller plan before cancelling', () => {
    show({
      plan: TEAM,
      source: 'stripe',
      hasSubscription: true,
      priceCents: 4900,
      use: { ...USE, people: 7, pages: 900 },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel plan' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText(/You have 8 people. Remove 3/)).toBeTruthy();
    expect(dialog.getByText(/You have 900 Knowledge pages/)).toBeTruthy();
    fireEvent.click(dialog.getByRole('button', { name: 'Continue to cancel' }));
    expect(mocks.goTo).toHaveBeenCalledWith({ type: 'cancel' });
  });

  it('offers to keep a plan that was cancelled, and nothing else until then', () => {
    show({
      plan: TEAM,
      source: 'stripe',
      hasSubscription: true,
      priceCents: 4900,
      cancelAt: '2027-01-15T12:00:00.000Z',
    });
    expect(
      screen
        .getByRole('button', { name: 'Choose Business' })
        .hasAttribute('disabled'),
    ).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Keep my plan' }));
    expect(mocks.goTo).toHaveBeenCalledWith({ type: 'payments' });
  });

  it('lets a company pay again after its plan ended because of the card', () => {
    show({ plan: TEAM, source: 'stripe', problem: 'payment' });
    expect(screen.getByText(/ended because a payment failed/)).toBeTruthy();
    expect(
      screen
        .getByRole('button', { name: 'Choose Team' })
        .hasAttribute('disabled'),
    ).toBe(false);
  });

  it('puts the card first when a payment failed', () => {
    show({
      plan: TEAM,
      source: 'stripe',
      hasSubscription: true,
      problem: 'payment',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Update card' }));
    expect(mocks.goTo).toHaveBeenCalledWith({ type: 'payments' });
  });

  it('checks again when Stripe has not confirmed the payment yet', () => {
    show({}, '/platform/plan?paid=1');
    expect(mocks.useOwn).toHaveBeenCalledWith({ isBack: true });
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it('shows when the trial ends, and does not sell the trial itself', () => {
    show({
      plan: TRIAL,
      offers: [TRIAL, TEAM],
      problem: 'trial',
      graceEndsAt: '2027-01-15T12:00:00.000Z',
    });
    expect(screen.getByText(/Free until .*2027/)).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'Choose Free trial' }),
    ).toBeNull();
    expect(
      screen
        .getByRole('button', { name: 'Choose Team' })
        .hasAttribute('disabled'),
    ).toBe(false);
  });

  it('asks for a plan when the trial is over', () => {
    show({
      plan: TRIAL,
      offers: [TRIAL, TEAM],
      problem: 'trial',
      isReadOnly: true,
    });
    expect(screen.getByText(/has no active plan/)).toBeTruthy();
  });

  it('says what happens after cancelling when there is no free plan', () => {
    show({
      plan: TEAM,
      offers: [TRIAL, TEAM],
      source: 'stripe',
      hasSubscription: true,
      use: { ...USE, people: 7 },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel plan' }));
    const text = screen.getByRole('dialog').textContent;
    expect(text).toContain('until you pick a plan again');
    expect(text).not.toContain('Remove');
  });

  it('sells nothing while paying is not set up', () => {
    show({ canPay: false });
    expect(screen.getByText(/Paying is not open yet/)).toBeTruthy();
    expect(
      screen
        .getByRole('button', { name: 'Choose Team' })
        .hasAttribute('disabled'),
    ).toBe(true);
  });
});

describe('Plan notice', () => {
  it.each([
    [{ isOn: false, isReadOnly: true, problem: 'payment' }, null],
    [{ isOn: true, isReadOnly: false, problem: null }, null],
    [
      { isOn: true, isReadOnly: false, problem: 'payment' },
      'did not go through',
    ],
    [{ isOn: true, isReadOnly: false, problem: 'people' }, 'team is bigger'],
    [
      { isOn: true, isReadOnly: true, problem: 'payment' },
      'Changes are paused',
    ],
    [{ isOn: true, isReadOnly: true, problem: null }, 'Ask an admin'],
    [
      { isOn: true, isReadOnly: false, problem: 'trial' },
      'free trial runs until',
    ],
    [{ isOn: true, isReadOnly: true, problem: 'trial' }, 'no active plan'],
  ])('%o', (status, text) => {
    mocks.useStatus.mockReturnValue({
      data: { graceEndsAt: '2027-01-15T12:00:00.000Z', ...status },
    });
    render(
      <MemoryRouter>
        <PlanNotice />
      </MemoryRouter>,
    );
    const notice = screen.queryByRole('status');
    if (text === null) {
      expect(notice).toBeNull();
      return;
    }
    expect(notice?.textContent).toContain(text);
    expect(screen.queryByRole('link') !== null).toBe(status.problem !== null);
  });
});

describe('Plan form', () => {
  const form = {
    ...plansUtils.formOf(null),
    name: 'Team',
    price: '49.99',
    ai: '20',
  };

  it('reads empty limits as no limit', () => {
    expect(plansUtils.changeOf(form)).toEqual({
      name: 'Team',
      about: '',
      priceCents: 4999,
      people: null,
      aiUsd: 20,
      pages: null,
      isStart: false,
      trialDays: null,
      isOffered: true,
    });
  });

  it('gives the start plan a trial of 14 days, or no end when left empty', () => {
    const start = { ...form, isStart: true };
    expect(plansUtils.changeOf(start)?.trialDays).toBe(14);
    expect(
      plansUtils.changeOf({ ...start, trialDays: '' })?.trialDays,
    ).toBeNull();
    expect(plansUtils.changeOf({ ...start, trialDays: '0' })).toBeNull();
    expect(plansUtils.changeOf({ ...start, trialDays: '366' })).toBeNull();
  });

  it('makes the start plan free', () => {
    expect(plansUtils.changeOf({ ...form, isStart: true })?.priceCents).toBe(0);
  });

  it.each([
    { name: ' ' },
    { price: '' },
    { price: '-1' },
    { ai: 'lots' },
    { people: '0' },
    { people: '1.5' },
  ])('refuses %o', (part) => {
    expect(plansUtils.changeOf({ ...form, ...part })).toBeNull();
  });
});

describe('Company line', () => {
  it.each([
    [{}, 'Free'],
    [{ planName: null }, 'No plan'],
    [{ source: 'given' as const, planName: 'Team' }, 'Team, given by you'],
    [
      { source: 'stripe' as const, planName: 'Team', priceCents: 4900 },
      'Team, pays $49 a month',
    ],
    [
      { planName: 'Team', problem: 'payment' as const, isReadOnly: true },
      'Team, payment failed, changes are paused',
    ],
    [
      { planName: 'Free trial', problem: 'trial' as const, isReadOnly: true },
      'Free trial, ended, changes are paused',
    ],
  ])('%o', (part, text) => {
    expect(plansUtils.companyText({ ...COMPANY, ...part })).toBe(text);
  });
});

function show(part: Partial<CompanyPlan>, path = '/platform/plan') {
  mocks.useOwn.mockReturnValue({ data: { ...OWN, ...part } });
  render(
    <MemoryRouter initialEntries={[path]}>
      <VbPlanPage />
    </MemoryRouter>,
  );
}

const FREE: Plan = {
  id: 'free',
  name: 'Free',
  about: '',
  priceCents: 0,
  people: 5,
  aiUsd: 2,
  pages: 200,
  isStart: true,
  trialDays: null,
};
const TRIAL: Plan = { ...FREE, id: 'trial', name: 'Free trial', trialDays: 14 };
const TEAM: Plan = {
  ...FREE,
  id: 'team',
  name: 'Team',
  priceCents: 4900,
  people: 10,
  aiUsd: 20,
  pages: 5000,
  isStart: false,
};
const BUSINESS: Plan = {
  ...TEAM,
  id: 'business',
  name: 'Business',
  priceCents: 19900,
  people: null,
  pages: null,
};
const USE = { people: 2, invited: 1, aiUsd: 1, hasOwnAiKey: false, pages: 20 };
const OWN: CompanyPlan = {
  isOn: true,
  isReadOnly: false,
  problem: null,
  graceEndsAt: null,
  canPay: true,
  isTest: false,
  source: 'start',
  plan: FREE,
  hasSubscription: false,
  hasInvoices: false,
  priceCents: null,
  paidUntil: null,
  cancelAt: null,
  next: null,
  use: USE,
  offers: [FREE, TEAM, BUSINESS],
};
const COMPANY: CompanyWithPlan = {
  platformId: 'p',
  name: 'Oak',
  people: 3,
  source: 'start',
  planId: 'free',
  planName: 'Free',
  hasSubscription: false,
  priceCents: null,
  cancelAt: null,
  problem: null,
  graceEndsAt: null,
  isReadOnly: false,
};
