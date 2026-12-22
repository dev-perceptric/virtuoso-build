import { AuthenticationResponse } from '@activepieces/shared';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';

import { Button } from '@/components/ui/button';

import { betterAuthApi } from './better-auth-api';
import { TwoStepCodeForm } from './two-step-code-form';

export function TwoStepSignIn({ onBack, onSignedIn }: TwoStepSignInProps) {
  const { mutate, isPending, isError } = useMutation({
    meta: { inlineError: true },
    mutationFn: async (params: { code: string; isBackupCode: boolean }) => {
      await betterAuthApi.verifyCode(params);
      return betterAuthApi.openApp();
    },
    onSuccess: onSignedIn,
  });
  return (
    <div className="grid gap-4">
      <TwoStepCodeForm
        submitLabel={t('Sign in')}
        isPending={isPending}
        hasFailed={isError}
        allowBackupCode
        onSubmit={mutate}
      />
      <Button variant="ghost" onClick={onBack}>
        {t('Back')}
      </Button>
    </div>
  );
}

type TwoStepSignInProps = {
  onBack: () => void;
  onSignedIn: (response: AuthenticationResponse) => void;
};
