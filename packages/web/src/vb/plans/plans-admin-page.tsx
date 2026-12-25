import { t } from 'i18next';
import { Wallet } from 'lucide-react';

import { AdminEmpty, AdminPage, AdminPageHeader } from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { companyHooks } from '@/hooks/company-hooks';

import { CompaniesPanel } from './companies-panel';
import { vbPlansHooks } from './plans-api';
import { PlansPanel } from './plans-panel';
import { StripePanel } from './stripe-panel';

export function VbPlansAdminPage() {
  const isServerOperator = companyHooks.useIsServerOperator();
  return (
    <AdminPage>
      <AdminPageHeader
        title={t('Plans and payments')}
        description={t(
          'What companies can buy, and which plan each one is on. Only you see this.',
        )}
      />
      {isServerOperator ? (
        <PlansAdmin />
      ) : (
        <AdminEmpty
          icon={<Wallet />}
          title={t('Only the server operator can change this')}
        />
      )}
    </AdminPage>
  );
}

function PlansAdmin() {
  const { data, isLoadingError, refetch } = vbPlansHooks.useSetup();
  if (isLoadingError) {
    return (
      <DataFetchErrorState
        entity={t('plans and payments')}
        onRetry={() => refetch()}
      />
    );
  }
  if (data === undefined) {
    return <Skeleton className="h-64" />;
  }
  return (
    <>
      {!data.isOn && (
        <p className="rounded-md bg-gray-3 px-3 py-2 text-sm">
          {t(
            'Plans are switched off, so companies see nothing yet. You can get everything ready first.',
          )}
        </p>
      )}
      <StripePanel setup={data} />
      <PlansPanel hasStripe={data.stripe !== null} />
      <CompaniesPanel />
    </>
  );
}
