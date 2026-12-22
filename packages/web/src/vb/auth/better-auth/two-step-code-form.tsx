import { t } from 'i18next';
import { FormEvent, useId, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function TwoStepCodeForm({
  submitLabel,
  isPending,
  hasFailed,
  allowBackupCode,
  onSubmit,
}: TwoStepCodeFormProps) {
  const inputId = useId();
  const [code, setCode] = useState('');
  const [isBackupCode, setIsBackupCode] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const entered = isBackupCode ? code.trim() : code.replace(/\s/g, '');
    if (entered.length > 0) {
      onSubmit({ code: entered, isBackupCode });
    }
  };

  return (
    <form className="grid gap-4" onSubmit={submit}>
      <div className="grid gap-2">
        <Label htmlFor={inputId}>
          {isBackupCode
            ? t('Backup code')
            : t('6-digit code from your authenticator app')}
        </Label>
        <Input
          key={isBackupCode ? 'backup' : 'app'}
          id={inputId}
          autoFocus
          value={code}
          onChange={(event) => setCode(event.target.value)}
          inputMode={isBackupCode ? 'text' : 'numeric'}
          autoComplete="one-time-code"
          aria-invalid={hasFailed}
          data-testid="two-step-code"
        />
        {hasFailed && (
          <p role="alert" className="text-sm text-danger-11">
            {t("That code didn't work. Please try again.")}
          </p>
        )}
      </div>
      <Button type="submit" loading={isPending} data-testid="two-step-submit">
        {submitLabel}
      </Button>
      {allowBackupCode && (
        <Button
          type="button"
          variant="link"
          className="h-auto p-0"
          onClick={() => {
            setIsBackupCode((current) => !current);
            setCode('');
          }}
        >
          {isBackupCode
            ? t('Use your authenticator app')
            : t('Use a backup code')}
        </Button>
      )}
    </form>
  );
}

type TwoStepCodeFormProps = {
  submitLabel: string;
  isPending: boolean;
  hasFailed: boolean;
  allowBackupCode: boolean;
  onSubmit: (params: { code: string; isBackupCode: boolean }) => void;
};
