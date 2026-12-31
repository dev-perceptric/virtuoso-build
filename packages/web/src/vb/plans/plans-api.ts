import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api';

export const vbPlansApi = {
  status(): Promise<PlanStatus> {
    return api.get<PlanStatus>('/v1/vb/plan/status');
  },
  own(): Promise<CompanyPlan> {
    return api.get<CompanyPlan>('/v1/vb/plan');
  },
  refresh(): Promise<CompanyPlan> {
    return api.post<CompanyPlan>('/v1/vb/plan/refresh', {});
  },
  choose(planId: string): Promise<{ url: string | null }> {
    return api.post<{ url: string | null }>('/v1/vb/plan/choose', { planId });
  },
  paymentsPage(): Promise<{ url: string }> {
    return api.post<{ url: string }>('/v1/vb/plan/payments-page', {});
  },
  cancel(): Promise<{ url: string }> {
    return api.post<{ url: string }>('/v1/vb/plan/cancel', {});
  },
  setup(): Promise<BillingSetup> {
    return api.get<BillingSetup>('/v1/vb/plans/setup');
  },
  connect(secretKey: string): Promise<BillingSetup> {
    return api.post<BillingSetup>('/v1/vb/plans/setup', { secretKey });
  },
  disconnect(): Promise<void> {
    return api.delete<void>('/v1/vb/plans/setup');
  },
  plans(): Promise<OwnPlan[]> {
    return api.get<OwnPlan[]>('/v1/vb/plans');
  },
  save({ id, change }: PlanToSave): Promise<OwnPlan[]> {
    return api.post<OwnPlan[]>(
      id === null ? '/v1/vb/plans' : `/v1/vb/plans/${id}`,
      change,
    );
  },
  remove(id: string): Promise<void> {
    return api.delete<void>(`/v1/vb/plans/${id}`);
  },
  companies(): Promise<CompanyWithPlan[]> {
    return api.get<CompanyWithPlan[]>('/v1/vb/plans/companies');
  },
  give({ platformId, planId }: PlanToGive): Promise<CompanyWithPlan[]> {
    return api.post<CompanyWithPlan[]>(`/v1/vb/plans/companies/${platformId}`, {
      planId,
    });
  },
};

export const vbPlansHooks = {
  useStatus() {
    return useQuery({
      queryKey: [STATUS_KEY],
      queryFn: vbPlansApi.status,
      staleTime: STATUS_STALE_MS,
    });
  },
  useIsOn(): boolean {
    return vbPlansHooks.useStatus().data?.isOn ?? false;
  },
  useOwn({ isBack }: { isBack: boolean }) {
    const queryClient = useQueryClient();
    return useQuery({
      queryKey: [OWN_KEY],
      queryFn: async () => {
        const plan = await (isBack ? vbPlansApi.refresh() : vbPlansApi.own());
        await queryClient.invalidateQueries({ queryKey: [STATUS_KEY] });
        return plan;
      },
    });
  },
  useRefresh() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: vbPlansApi.refresh,
      onSuccess: (plan) => queryClient.setQueryData([OWN_KEY], plan),
    });
  },
  useGoTo() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (action: PlanAction) => {
        switch (action.type) {
          case 'choose':
            return vbPlansApi.choose(action.planId);
          case 'cancel':
            return vbPlansApi.cancel();
          case 'payments':
            return vbPlansApi.paymentsPage();
        }
      },
      onSuccess: async ({ url }) => {
        if (url !== null) {
          window.location.assign(url);
          return;
        }
        await Promise.all(
          [OWN_KEY, STATUS_KEY].map((key) =>
            queryClient.invalidateQueries({ queryKey: [key] }),
          ),
        );
      },
    });
  },
  useSetup() {
    return useQuery({ queryKey: [SETUP_KEY], queryFn: vbPlansApi.setup });
  },
  useConnect() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: vbPlansApi.connect,
      onSuccess: async (setup) => {
        queryClient.setQueryData([SETUP_KEY], setup);
        await queryClient.invalidateQueries({ queryKey: [PLANS_KEY] });
      },
    });
  },
  useDisconnect() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: vbPlansApi.disconnect,
      onSuccess: () => queryClient.invalidateQueries({ queryKey: [SETUP_KEY] }),
    });
  },
  usePlans() {
    return useQuery({ queryKey: [PLANS_KEY], queryFn: vbPlansApi.plans });
  },
  useSave() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: vbPlansApi.save,
      onSuccess: async (plans) => {
        queryClient.setQueryData([PLANS_KEY], plans);
        await queryClient.invalidateQueries({ queryKey: [COMPANIES_KEY] });
      },
    });
  },
  useRemove() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: vbPlansApi.remove,
      onSuccess: () => queryClient.invalidateQueries({ queryKey: [PLANS_KEY] }),
    });
  },
  useCompanies() {
    return useQuery({
      queryKey: [COMPANIES_KEY],
      queryFn: vbPlansApi.companies,
    });
  },
  useGive() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: vbPlansApi.give,
      onSuccess: async (companies) => {
        queryClient.setQueryData([COMPANIES_KEY], companies);
        await queryClient.invalidateQueries({ queryKey: [PLANS_KEY] });
      },
    });
  },
};

const STATUS_KEY = 'vb-plan-status';
const OWN_KEY = 'vb-plan';
const SETUP_KEY = 'vb-plans-setup';
const PLANS_KEY = 'vb-plans';
const COMPANIES_KEY = 'vb-plans-companies';
const STATUS_STALE_MS = 60_000;

export type PlanStatus = {
  isOn: boolean;
  isReadOnly: boolean;
  problem: PlanProblem | null;
  graceEndsAt: string | null;
};

export type PlanProblem = 'payment' | 'people' | 'trial';

export type Plan = {
  id: string;
  name: string;
  about: string;
  priceCents: number;
  people: number | null;
  aiUsd: number;
  pages: number | null;
  isStart: boolean;
  trialDays: number | null;
};

export type OwnPlan = Plan & {
  isOffered: boolean;
  isReady: boolean;
  companies: number;
};

export type PlanChange = Omit<Plan, 'id'> & { isOffered: boolean };

export type PlanUse = {
  people: number;
  invited: number;
  aiUsd: number;
  hasOwnAiKey: boolean;
  pages: number;
};

export type CompanyPlan = PlanStatus & {
  canPay: boolean;
  isTest: boolean;
  source: 'start' | 'stripe' | 'given';
  plan: Plan | null;
  hasSubscription: boolean;
  hasInvoices: boolean;
  priceCents: number | null;
  paidUntil: string | null;
  cancelAt: string | null;
  next: { name: string; at: string } | null;
  use: PlanUse;
  offers: Plan[];
};

export type CompanyWithPlan = {
  platformId: string;
  name: string;
  people: number;
  source: 'start' | 'stripe' | 'given';
  planId: string | null;
  planName: string | null;
  hasSubscription: boolean;
  priceCents: number | null;
  cancelAt: string | null;
  problem: PlanProblem | null;
  graceEndsAt: string | null;
  isReadOnly: boolean;
};

export type BillingSetup = {
  isOn: boolean;
  stripe: {
    accountName: string;
    isLive: boolean;
    canCharge: boolean;
    lastEventAt: string | null;
  } | null;
};

export type PlanAction =
  | { type: 'choose'; planId: string }
  | { type: 'cancel' }
  | { type: 'payments' };

type PlanToSave = { id: string | null; change: PlanChange };
type PlanToGive = { platformId: string; planId: string | null };
