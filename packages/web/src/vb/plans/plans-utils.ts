import { t } from 'i18next';

import { apiErrors } from '@/lib/api-errors';

import { CompanyWithPlan, Plan, PlanChange, PlanUse } from './plans-api';

export const plansUtils = {
  price(cents: number): string {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  },
  day(date: string): string {
    return new Date(date).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  },
  peopleText(people: number | null): string {
    if (people === null) {
      return t('As many people as you like');
    }
    return people === 1
      ? t('1 person')
      : t('{count} people', { count: people });
  },
  aiText(aiUsd: number): string {
    return t('{amount} of AI each month', {
      amount: plansUtils.price(Math.round(aiUsd * 100)),
    });
  },
  pagesText(pages: number | null): string {
    return pages === null
      ? t('As many Knowledge pages as you like')
      : t('{pages} Knowledge pages', { pages: pages.toLocaleString() });
  },
  whatDoesNotFit({ plan, use }: { plan: Plan; use: PlanUse }): string[] {
    const people = use.people + use.invited;
    return [
      ...(plan.people !== null && people > plan.people
        ? [
            t(
              'You have {people} people. Remove {over} within 14 days of the change.',
              { people, over: people - plan.people },
            ),
          ]
        : []),
      ...(plan.pages !== null && use.pages > plan.pages
        ? [
            t(
              'You have {pages} Knowledge pages. They stay, but new ones wait.',
              { pages: use.pages.toLocaleString() },
            ),
          ]
        : []),
    ];
  },
  companyText(company: CompanyWithPlan): string {
    const plan = company.planName ?? t('No plan');
    if (company.problem === 'trial') {
      return company.isReadOnly
        ? t('{plan}, ended, changes are paused', { plan })
        : t('{plan}, until {date}', {
            plan,
            date: plansUtils.day(company.graceEndsAt ?? ''),
          });
    }
    if (company.problem !== null) {
      const problem =
        company.problem === 'payment'
          ? t('payment failed')
          : t('too many people');
      return company.isReadOnly
        ? t('{plan}, {problem}, changes are paused', { plan, problem })
        : t('{plan}, {problem}', { plan, problem });
    }
    if (company.cancelAt !== null) {
      return t('{plan}, ends on {date}', {
        plan,
        date: plansUtils.day(company.cancelAt),
      });
    }
    if (company.source === 'stripe' && company.priceCents !== null) {
      return t('{plan}, pays {price} a month', {
        plan,
        price: plansUtils.price(company.priceCents),
      });
    }
    return company.source === 'given'
      ? t('{plan}, given by you', { plan })
      : plan;
  },
  formOf(plan: PlanChange | null): PlanForm {
    return {
      name: plan?.name ?? '',
      about: plan?.about ?? '',
      price: plan === null ? '' : String(plan.priceCents / 100),
      people: plan?.people?.toString() ?? '',
      ai: plan === null ? '' : String(plan.aiUsd),
      pages: plan?.pages?.toString() ?? '',
      isStart: plan?.isStart ?? false,
      trialDays: plan === null ? '14' : plan.trialDays?.toString() ?? '',
      isOffered: plan?.isOffered ?? true,
    };
  },
  changeOf(form: PlanForm): PlanChange | null {
    const price = form.isStart ? 0 : amountOf(form.price);
    const ai = amountOf(form.ai);
    const people = wholeOf(form.people);
    const pages = wholeOf(form.pages);
    const trialDays = form.isStart ? wholeOf(form.trialDays) : null;
    if (
      form.name.trim().length === 0 ||
      price === undefined ||
      ai === undefined ||
      people === undefined ||
      people === 0 ||
      pages === undefined ||
      trialDays === undefined ||
      trialDays === 0 ||
      (trialDays !== null && trialDays > 365)
    ) {
      return null;
    }
    return {
      name: form.name.trim(),
      about: form.about.trim(),
      priceCents: Math.round(price * 100),
      people,
      aiUsd: ai,
      pages,
      isStart: form.isStart,
      trialDays,
      isOffered: form.isOffered,
    };
  },
  problemText(error: unknown): string {
    const code = apiErrors.serverErrorMessage(error) ?? '';
    const texts = problemTexts();
    if (Object.hasOwn(texts, code)) {
      return texts[code];
    }
    return apiErrors.userFacingMessage(
      error,
      t('That did not work. Try again.'),
    );
  },
};

function problemTexts(): Record<string, string> {
  return {
    payment_page_unavailable: t(
      'The payment page did not open. Try again in a minute.',
    ),
    already_on_plan: t(
      'You are already on this plan. Refresh the page to see it.',
    ),
    nothing_to_cancel: t('There is no paid plan to cancel.'),
    no_invoices_yet: t('There are no invoices yet.'),
    stripe_key_refused: t(
      'Stripe does not know this key. Copy it again from Stripe.',
    ),
    stripe_unreachable: t('Stripe did not answer. Try again in a minute.'),
    companies_still_pay: t(
      'Companies still pay through this Stripe account. Cancel those plans in Stripe first.',
    ),
    start_plan_is_free: t('The plan new companies start on has to be free.'),
    price_too_small: t('Stripe needs at least $0.50 a month.'),
    too_many_plans: t(
      'You can show 10 paid plans. Hide or delete one to add another.',
    ),
    plan_in_use: t('Companies are on this plan, so it can only be hidden.'),
    pays_through_stripe: t(
      'This company pays through Stripe, so it changes its plan itself.',
    ),
  };
}

function amountOf(text: string): number | undefined {
  const amount = Number(text);
  return text.trim().length > 0 && Number.isFinite(amount) && amount >= 0
    ? amount
    : undefined;
}

function wholeOf(text: string): number | null | undefined {
  if (text.trim().length === 0) {
    return null;
  }
  const amount = amountOf(text);
  return amount !== undefined && Number.isInteger(amount) ? amount : undefined;
}

export type PlanForm = {
  name: string;
  about: string;
  price: string;
  people: string;
  ai: string;
  pages: string;
  isStart: boolean;
  trialDays: string;
  isOffered: boolean;
};
