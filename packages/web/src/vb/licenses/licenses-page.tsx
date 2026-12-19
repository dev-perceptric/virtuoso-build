import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';

import { vbNotices } from './notices';

export function VbLicensesPage() {
  const {
    data: licenses,
    isLoadingError,
    refetch,
  } = useQuery({
    queryKey: ['vb-third-party-licenses'],
    queryFn: fetchThirdPartyLicenses,
    staleTime: Infinity,
  });

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-6 py-10">
      <section className="flex flex-col gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">
          {t('Licenses')}
        </h1>
        <p className="text-sm text-gray-11">{vbNotices.forkNotice}</p>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Activepieces</h2>
        <pre className="whitespace-pre-wrap rounded-lg border bg-gray-2 p-4 text-xs">
          {vbNotices.activepiecesLicense}
        </pre>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">{t('Third-party software')}</h2>
        <ThirdPartyList
          licenses={licenses}
          isLoadingError={isLoadingError}
          onRetry={refetch}
        />
      </section>
    </div>
  );
}

function ThirdPartyList({
  licenses,
  isLoadingError,
  onRetry,
}: {
  licenses: ThirdPartyLicense[] | undefined;
  isLoadingError: boolean;
  onRetry: () => void;
}) {
  if (isLoadingError) {
    return (
      <DataFetchErrorState
        entity={t('third-party licenses')}
        onRetry={onRetry}
      />
    );
  }
  if (licenses === undefined) {
    return null;
  }
  return (
    <ul className="flex flex-col divide-y rounded-lg border">
      {licenses.map((entry) => (
        <li key={entry.name}>
          <details className="px-4 py-3">
            <summary className="flex cursor-pointer items-center justify-between gap-4 text-sm">
              <span className="font-medium">
                {entry.name}{' '}
                <span className="text-gray-11">{entry.version}</span>
              </span>
              <span className="text-xs text-gray-11">{entry.license}</span>
            </summary>
            {entry.text.length > 0 && (
              <pre className="mt-3 whitespace-pre-wrap text-xs text-gray-11">
                {entry.text}
              </pre>
            )}
          </details>
        </li>
      ))}
    </ul>
  );
}

async function fetchThirdPartyLicenses(): Promise<ThirdPartyLicense[]> {
  const response = await fetch(vbNotices.thirdPartyUrl);
  if (!response.ok) {
    throw new Error(`third-party licenses: ${response.status}`);
  }
  const body: unknown = await response.json();
  return Array.isArray(body) ? body.filter(isThirdPartyLicense) : [];
}

function isThirdPartyLicense(value: unknown): value is ThirdPartyLicense {
  return (
    typeof value === 'object' &&
    value !== null &&
    'name' in value &&
    typeof value.name === 'string' &&
    'version' in value &&
    typeof value.version === 'string' &&
    'license' in value &&
    typeof value.license === 'string' &&
    'text' in value &&
    typeof value.text === 'string'
  );
}

type ThirdPartyLicense = {
  name: string;
  version: string;
  license: string;
  text: string;
};
