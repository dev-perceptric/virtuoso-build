import { ErrorCode, isNil } from '@activepieces/core-utils';
import { ApFlagId, AuthenticationResponse } from '@activepieces/shared';
import { isAxiosError } from 'axios';

import { queryClient } from '@/app/query-client';
import { flagsHooks } from '@/hooks/flags-hooks';
import { acquisitionUtils } from '@/lib/acquisition-utils';
import { API_URL, api } from '@/lib/api';

const BASE_PATH = '/v1/vb/auth';
const APP_CODE_BY_BETTER_AUTH_CODE: Record<string, ErrorCode> = {
  INVALID_EMAIL_OR_PASSWORD: ErrorCode.INVALID_CREDENTIALS,
  EMAIL_NOT_VERIFIED: ErrorCode.EMAIL_IS_NOT_VERIFIED,
};

export const betterAuthApi = {
  async signIn(request: PasswordRequest): Promise<{ needsCode: boolean }> {
    const response = await post<{ twoFactorRedirect?: boolean }>(
      '/sign-in/email',
      request,
    );
    return { needsCode: response.twoFactorRedirect === true };
  },
  openApp(): Promise<AuthenticationResponse> {
    return post('/token', {
      attribution: acquisitionUtils.getAcquisitionParams(),
    });
  },
  verifyCode({ code, isBackupCode }: VerifyCodeRequest): Promise<unknown> {
    return isBackupCode
      ? post('/two-factor/verify-backup-code', { code })
      : post('/two-factor/verify-totp', { code });
  },
  startTwoStepLogin({ password }: { password: string }): Promise<TwoStepSetup> {
    return post('/two-factor/enable', { password });
  },
  stopTwoStepLogin({ password }: { password: string }): Promise<unknown> {
    return post('/two-factor/disable', { password });
  },
  async googleUrl({
    purpose,
    returnPath,
    errorPath,
  }: GoogleRequest): Promise<string> {
    const { origin } = window.location;
    const { url } = await post<{ url: string }>(
      purpose === 'connect' ? '/link-social' : '/sign-in/social',
      {
        provider: 'google',
        callbackURL: `${origin}${returnPath}`,
        errorCallbackURL: `${origin}${errorPath}`,
        disableRedirect: true,
      },
    );
    return url;
  },
  requestPasswordReset({
    email,
    captchaToken,
  }: {
    email: string;
    captchaToken?: string;
  }): Promise<unknown> {
    return post('/request-password-reset', { email, captchaToken });
  },
  resetPassword(request: {
    token: string;
    newPassword: string;
    captchaToken?: string;
  }): Promise<unknown> {
    return post('/reset-password', request);
  },
  account(): Promise<SignInAccount> {
    return api.get<SignInAccount>(`${BASE_PATH}/account`);
  },
  signOutInBackground(): void {
    const flags = queryClient.getQueryData<Record<string, unknown>>(
      flagsHooks.queryKey,
    );
    if (flags?.[ApFlagId.VB_BETTER_AUTH] !== true) {
      return;
    }
    fetch(`${API_URL}${BASE_PATH}/sign-out`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      keepalive: true,
    }).catch(() => undefined);
  },
  errorCode(error: unknown): string | null {
    const data: unknown = isAxiosError(error) ? error.response?.data : null;
    if (
      typeof data !== 'object' ||
      isNil(data) ||
      !('code' in data) ||
      typeof data.code !== 'string'
    ) {
      return null;
    }
    return APP_CODE_BY_BETTER_AUTH_CODE[data.code] ?? data.code;
  },
};

export const useBetterAuthEnabled = (): boolean => {
  const { data } = flagsHooks.useFlag<boolean>(ApFlagId.VB_BETTER_AUTH);
  return data === true;
};

function post<T>(path: string, body: Record<string, unknown> = {}): Promise<T> {
  return api.post<T>(`${BASE_PATH}${path}`, body);
}

export type SignInAccount = {
  hasPassword: boolean;
  twoStepLogin: boolean;
  googleAvailable: boolean;
  googleConnected: boolean;
};

export type TwoStepSetup = {
  totpURI: string;
  backupCodes: string[];
};

type PasswordRequest = {
  email: string;
  password: string;
  captchaToken?: string;
};

type VerifyCodeRequest = {
  code: string;
  isBackupCode: boolean;
};

type GoogleRequest = {
  purpose: 'sign-in' | 'connect';
  returnPath: string;
  errorPath: string;
};
