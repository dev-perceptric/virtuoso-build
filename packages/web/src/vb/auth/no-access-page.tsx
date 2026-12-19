import { t } from 'i18next';

import { buttonVariants } from '@/components/ui/button';

export function VbNoAccessPage({ homeUrl, logoutUrl }: VbNoAccessPageProps) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-1 px-6">
      <div className="flex max-w-md flex-col gap-4">
        <h1 className="text-2xl font-medium text-gray-12">
          {t('You do not have access to automations')}
        </h1>
        <p className="text-base text-gray-11">
          {t(
            'Your role in this workspace does not include automations. Ask a workspace owner to make you an editor.',
          )}
        </p>
        <div className="flex gap-3">
          <a href={homeUrl} className={buttonVariants({ variant: 'default' })}>
            {t('Back to VirtuosoBuild')}
          </a>
          <a
            href={logoutUrl}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('Sign out')}
          </a>
        </div>
      </div>
    </main>
  );
}

type VbNoAccessPageProps = {
  homeUrl: string;
  logoutUrl: string;
};
