import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { authenticationSession } from '@/lib/authentication-session';

import { betterAuthApi, useBetterAuthEnabled } from './better-auth-api';
import { googleReturn } from './google-return';

export function GoogleReturnNotice() {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const isDone = useBetterAuthEnabled() && googleReturn.isDone(search);
  const { data, isError } = useQuery({
    queryKey: ['better-auth-google-return'],
    queryFn: betterAuthApi.openApp,
    enabled: isDone,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const nextPath = googleReturn.pathAfterSignIn(search);

  useEffect(() => {
    if (data) {
      authenticationSession.saveResponse(data, false);
      navigate(nextPath, { replace: true });
    }
  }, [data, navigate, nextPath]);

  const message = isError
    ? t("We couldn't connect to Google. Please try again.")
    : googleReturn.errorMessage(search);
  if (message) {
    return (
      <Alert variant="destructive" className="mb-4">
        <AlertDescription>{message}</AlertDescription>
      </Alert>
    );
  }
  return isDone ? (
    <p role="status" className="mb-4 text-center text-sm text-gray-11">
      {t('Signing you in…')}
    </p>
  ) : null;
}
