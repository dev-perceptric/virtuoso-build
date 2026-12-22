import { isNil } from '@activepieces/core-utils';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { QRCodeSVG } from 'qrcode.react';
import { FormEvent, useId, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import {
  AdminSection,
  SettingsPanel,
  SettingsRow,
} from '@/app/components/admin';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { TurnstileWidget } from '@/features/authentication/components/auth-landing/turnstile-widget';
import { useCaptcha } from '@/features/authentication/components/auth-landing/use-captcha';
import { userHooks } from '@/hooks/user-hooks';

import {
  TwoStepSetup,
  betterAuthApi,
  useBetterAuthEnabled,
} from './better-auth-api';
import { googleReturn } from './google-return';
import { TwoStepCodeForm } from './two-step-code-form';

const ACCOUNT_PATH = '/account-settings';
const accountQueryKey = ['better-auth-account'];

export function SignInSecuritySection() {
  const enabled = useBetterAuthEnabled();
  const [search] = useSearchParams();
  const [action, setAction] = useState<SecurityAction | null>(null);
  const { data: account } = useQuery({
    queryKey: accountQueryKey,
    queryFn: betterAuthApi.account,
    enabled,
  });
  const googleError = googleReturn.errorMessage(search);

  if (!enabled || isNil(account)) {
    return null;
  }

  return (
    <AdminSection
      title={t('Sign-in security')}
      description={t('How you sign in and how your account is protected.')}
      className="gap-3"
    >
      {googleError && (
        <Alert variant="destructive">
          <AlertDescription>{googleError}</AlertDescription>
        </Alert>
      )}
      <SettingsPanel flush>
        <SettingsRow
          title={t('Two-step login')}
          description={
            account.hasPassword
              ? t(
                  'Asks for a code from your phone after your password. Google sign-in uses the checks on your Google account.',
                )
              : t(
                  'You sign in with Google, so two-step login is managed in your Google account.',
                )
          }
        >
          {account.hasPassword && (
            <Button
              variant="outline"
              onClick={() =>
                setAction(account.twoStepLogin ? 'turn-off' : 'turn-on')
              }
              data-testid="two-step-toggle"
            >
              {account.twoStepLogin ? t('Turn off') : t('Turn on')}
            </Button>
          )}
        </SettingsRow>
        {account.googleAvailable && (
          <SettingsRow
            title={t('Google')}
            description={t('Sign in with your Google account.')}
          >
            {account.googleConnected ? (
              <span className="text-sm text-gray-11">{t('Connected')}</span>
            ) : (
              <Button
                variant="outline"
                onClick={() => setAction('connect-google')}
              >
                {t('Connect')}
              </Button>
            )}
          </SettingsRow>
        )}
      </SettingsPanel>
      <Dialog
        open={!isNil(action)}
        onOpenChange={(open) => !open && setAction(null)}
      >
        <DialogContent
          className="max-w-md"
          onInteractOutside={(event) => event.preventDefault()}
        >
          {!isNil(action) && (
            <SecurityFlow action={action} onClose={() => setAction(null)} />
          )}
        </DialogContent>
      </Dialog>
    </AdminSection>
  );
}

function SecurityFlow({ action, onClose }: SecurityFlowProps) {
  const queryClient = useQueryClient();
  const { data: user } = userHooks.useCurrentUser();
  const captcha = useCaptcha({ surface: 'account-security' });
  const passwordId = useId();
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<FlowStep>({ name: 'password' });

  const finishAction = async (): Promise<void> => {
    switch (action) {
      case 'turn-on': {
        const setup = await betterAuthApi.startTwoStepLogin({ password });
        setStep({ name: 'setup', setup });
        return;
      }
      case 'turn-off': {
        await betterAuthApi.stopTwoStepLogin({ password });
        await queryClient.invalidateQueries({ queryKey: accountQueryKey });
        toast.success(t('Two-step login is off'));
        onClose();
        return;
      }
      case 'connect-google': {
        const url = await betterAuthApi.googleUrl({
          purpose: 'connect',
          returnPath: ACCOUNT_PATH,
          errorPath: ACCOUNT_PATH,
        });
        window.location.assign(url);
        return;
      }
    }
  };

  const confirmPassword = useMutation({
    meta: { inlineError: true },
    mutationFn: async () => {
      const { needsCode } = await betterAuthApi.signIn({
        email: user?.email ?? '',
        password,
        captchaToken: captcha.take(),
      });
      if (needsCode) {
        setStep({ name: 'code' });
        return;
      }
      await finishAction();
    },
  });
  const confirmCode = useMutation({
    meta: { inlineError: true },
    mutationFn: async (params: { code: string; isBackupCode: boolean }) => {
      await betterAuthApi.verifyCode(params);
      await finishAction();
    },
  });
  const confirmSetup = useMutation({
    meta: { inlineError: true },
    mutationFn: ({ code }: { code: string }) =>
      betterAuthApi.verifyCode({ code, isBackupCode: false }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: accountQueryKey });
      if (step.name === 'setup') {
        setStep({ name: 'backup-codes', codes: step.setup.backupCodes });
      }
    },
  });

  switch (step.name) {
    case 'password':
      return (
        <form
          className="grid gap-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            confirmPassword.mutate();
          }}
        >
          <FlowHeader
            title={flowTitle(action)}
            description={t('Enter your password to continue.')}
          />
          <div className="grid gap-2">
            <Label htmlFor={passwordId}>{t('Password')}</Label>
            <Input
              id={passwordId}
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={confirmPassword.isError}
              data-testid="security-password"
            />
            {confirmPassword.isError && (
              <p role="alert" className="text-sm text-danger-11">
                {passwordErrorMessage(confirmPassword.error)}
              </p>
            )}
          </div>
          <TurnstileWidget {...captcha.widgetProps} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('Cancel')}
            </Button>
            <Button
              type="submit"
              loading={confirmPassword.isPending}
              disabled={captcha.blocked || password.length === 0}
              data-testid="security-continue"
            >
              {t('Continue')}
            </Button>
          </DialogFooter>
        </form>
      );
    case 'code':
      return (
        <>
          <FlowHeader
            title={flowTitle(action)}
            description={t('Enter your sign-in code to continue.')}
          />
          <TwoStepCodeForm
            submitLabel={t('Continue')}
            isPending={confirmCode.isPending}
            hasFailed={confirmCode.isError}
            allowBackupCode
            onSubmit={confirmCode.mutate}
          />
        </>
      );
    case 'setup':
      return (
        <>
          <FlowHeader
            title={flowTitle(action)}
            description={t(
              'Scan this with an authenticator app, such as Google Authenticator or 1Password. Then enter the code it shows.',
            )}
          />
          <div className="mx-auto rounded-lg bg-white p-3">
            <QRCodeSVG
              value={step.setup.totpURI}
              size={168}
              title={t('Two-step login QR code')}
            />
          </div>
          <p className="text-center text-xs text-gray-11">
            {t("Can't scan it? Enter this key:")}{' '}
            <code
              className="break-all font-mono text-gray-12"
              data-testid="two-step-key"
            >
              {new URL(step.setup.totpURI).searchParams.get('secret')}
            </code>
          </p>
          <TwoStepCodeForm
            submitLabel={t('Turn on')}
            isPending={confirmSetup.isPending}
            hasFailed={confirmSetup.isError}
            allowBackupCode={false}
            onSubmit={confirmSetup.mutate}
          />
        </>
      );
    case 'backup-codes':
      return (
        <>
          <FlowHeader
            title={t('Two-step login is on')}
            description={t(
              'Save these backup codes somewhere safe. Each one works once if you lose your phone.',
            )}
          />
          <ul
            className="grid grid-cols-2 gap-2 rounded-lg bg-gray-2 p-4 font-mono text-sm"
            data-testid="backup-codes"
          >
            {step.codes.map((code) => (
              <li key={code}>{code}</li>
            ))}
          </ul>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() =>
                navigator.clipboard
                  .writeText(step.codes.join('\n'))
                  .then(() => toast.success(t('Copied')))
                  .catch(() => undefined)
              }
            >
              {t('Copy codes')}
            </Button>
            <Button onClick={onClose}>{t('I saved my codes')}</Button>
          </DialogFooter>
        </>
      );
  }
}

function FlowHeader({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <DialogHeader>
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription>{description}</DialogDescription>
    </DialogHeader>
  );
}

function flowTitle(action: SecurityAction): string {
  switch (action) {
    case 'turn-on':
      return t('Turn on two-step login');
    case 'turn-off':
      return t('Turn off two-step login');
    case 'connect-google':
      return t('Connect Google');
  }
}

function passwordErrorMessage(error: unknown): string {
  return betterAuthApi.errorCode(error) === 'INVALID_CREDENTIALS'
    ? t("That password isn't right. Please try again.")
    : t('Something went wrong, please try again later');
}

type SecurityAction = 'turn-on' | 'turn-off' | 'connect-google';

type FlowStep =
  | { name: 'password' }
  | { name: 'code' }
  | { name: 'setup'; setup: TwoStepSetup }
  | { name: 'backup-codes'; codes: string[] };

type SecurityFlowProps = {
  action: SecurityAction;
  onClose: () => void;
};
