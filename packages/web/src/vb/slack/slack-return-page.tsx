import { t } from 'i18next';
import { Link, Navigate, useSearchParams } from 'react-router-dom';

import { LoadingSpinner } from '@/components/custom/spinner';
import { Button } from '@/components/ui/button';

import { vbSlackHooks } from './slack-api';
import { slackUtils } from './slack-utils';

export function VbSlackReturnPage() {
  const [searchParams] = useSearchParams();
  const code = searchParams.get('code') ?? '';
  const state = searchParams.get('state') ?? '';
  const { data, error } = vbSlackHooks.useFinishSignIn({ code, state });
  if (code.length === 0 || state.length === 0) {
    return <Navigate to="/slack" replace />;
  }
  if (data !== undefined) {
    return <Navigate to={`/projects/${data.projectId}/slack`} replace />;
  }
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center text-sm">
      {error === null ? (
        <>
          <LoadingSpinner />
          <p role="status">{t('Connecting Slack…')}</p>
        </>
      ) : (
        <>
          <p role="alert">{slackUtils.problemText(error)}</p>
          <Button asChild variant="outline">
            <Link to="/slack">{t('Back to Slack settings')}</Link>
          </Button>
        </>
      )}
    </div>
  );
}
