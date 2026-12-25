import { t } from 'i18next';
import { useState } from 'react';

import {
  adminLayout,
  SettingsPanel,
  SettingsRow,
} from '@/app/components/admin';
import { Badge } from '@/components/ui/badge';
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
import { formatUtils } from '@/lib/format-utils';

import { BillingSetup, vbPlansHooks } from './plans-api';
import { plansUtils } from './plans-utils';

export function StripePanel({ setup }: { setup: BillingSetup }) {
  const [isOpen, setIsOpen] = useState(false);
  const { stripe } = setup;
  return (
    <SettingsPanel flush>
      <SettingsRow
        title={
          <>
            {t('Stripe')}
            {stripe !== null && (
              <Badge variant={stripe.isLive ? 'success' : 'warning'}>
                {stripe.isLive ? t('Real payments') : t('Test mode')}
              </Badge>
            )}
          </>
        }
        description={
          stripe === null
            ? t('Takes the payments. Add your key so companies can pay.')
            : statusText(stripe)
        }
      >
        <Button variant="outline" size="sm" onClick={() => setIsOpen(true)}>
          {stripe === null ? t('Add key') : t('Change key')}
        </Button>
      </SettingsRow>
      {isOpen && <KeyDialog setup={setup} onClose={() => setIsOpen(false)} />}
    </SettingsPanel>
  );
}

function KeyDialog({
  setup,
  onClose,
}: {
  setup: BillingSetup;
  onClose: () => void;
}) {
  const [secretKey, setSecretKey] = useState('');
  const connect = vbPlansHooks.useConnect();
  const disconnect = vbPlansHooks.useDisconnect();
  const isKey = KEY.test(secretKey.trim());
  const error = connect.error ?? disconnect.error;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={adminLayout.dialog.md}>
        <DialogHeader>
          <DialogTitle>{t('Stripe key')}</DialogTitle>
          <DialogDescription>
            {t(
              'In Stripe, open Developers, then API keys, and copy the secret key. Start with a test key: it works the same, but no real money moves.',
            )}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (isKey) {
              connect.mutate(secretKey.trim(), { onSuccess: onClose });
            }
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="vb-stripe-key">{t('Secret key')}</Label>
            <Input
              id="vb-stripe-key"
              type="password"
              autoComplete="off"
              placeholder="sk_test_…"
              value={secretKey}
              onChange={(event) => setSecretKey(event.target.value)}
            />
            <p className="text-sm text-gray-11">
              {secretKey.length > 0 && !isKey
                ? t('A secret key starts with sk_test_, sk_live_ or rk_.')
                : t(
                    'We keep it locked away and never show it again. The rest of the Stripe setup happens by itself.',
                  )}
            </p>
            {error !== null && (
              <p role="alert" className="text-sm text-danger-11">
                {plansUtils.problemText(error)}
              </p>
            )}
          </div>
          <DialogFooter>
            {setup.stripe !== null && (
              <Button
                type="button"
                variant="ghost"
                className="sm:mr-auto"
                loading={disconnect.isPending}
                onClick={() =>
                  disconnect.mutate(undefined, { onSuccess: onClose })
                }
              >
                {t('Remove key')}
              </Button>
            )}
            <Button type="button" variant="outline" onClick={onClose}>
              {t('Cancel')}
            </Button>
            <Button type="submit" loading={connect.isPending} disabled={!isKey}>
              {t('Save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function statusText(stripe: NonNullable<BillingSetup['stripe']>): string {
  if (!stripe.canCharge) {
    return t(
      '{account}. Stripe still needs some details before it can take payments. Finish that in Stripe.',
      { account: stripe.accountName },
    );
  }
  return stripe.lastEventAt === null
    ? t('{account}. No message from Stripe yet.', {
        account: stripe.accountName,
      })
    : t('{account}. Last message from Stripe: {ago}.', {
        account: stripe.accountName,
        ago: formatUtils.formatDateToAgo(new Date(stripe.lastEventAt)),
      });
}

const KEY = /^(sk|rk)_(test|live)_\w+$/;
