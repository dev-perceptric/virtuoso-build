import { isNil } from '@activepieces/core-utils';
import { t } from 'i18next';

import {
  FROM_QUERY_PARAM,
  INVITATION_TOKEN_QUERY_PARAM,
} from '@/lib/navigation-utils';

const DONE_PARAM = 'google';
const DONE_VALUE = 'done';
const ERROR_PARAM = 'error';
const KEPT_PARAMS = [FROM_QUERY_PARAM, INVITATION_TOKEN_QUERY_PARAM];

export const googleReturn = {
  signInPaths(search: URLSearchParams): {
    returnPath: string;
    errorPath: string;
  } {
    const kept = KEPT_PARAMS.flatMap((name) => {
      const value = search.get(name);
      return isNil(value) ? [] : [[name, value]];
    });
    const errorSearch = new URLSearchParams(kept).toString();
    return {
      returnPath: `/sign-in?${new URLSearchParams([
        ...kept,
        [DONE_PARAM, DONE_VALUE],
      ])}`,
      errorPath: errorSearch ? `/sign-in?${errorSearch}` : '/sign-in',
    };
  },
  isDone(search: URLSearchParams): boolean {
    return (
      search.get(DONE_PARAM) === DONE_VALUE && isNil(search.get(ERROR_PARAM))
    );
  },
  errorMessage(search: URLSearchParams): string | null {
    const code = search.get(ERROR_PARAM);
    if (isNil(code)) {
      return null;
    }
    switch (code) {
      case 'account_not_linked':
        return t(
          'You already have an account with this email. Sign in with your password, then connect Google in Account Settings.',
        );
      case 'INVITATION_ONLY_SIGN_UP':
        return t('Sign up is by invitation only. Ask your team for an invite.');
      case 'access_denied':
        return t('Google sign-in was cancelled.');
      default:
        return t("We couldn't connect to Google. Please try again.");
    }
  },
  pathAfterSignIn(search: URLSearchParams): string {
    const invitation = search.get(INVITATION_TOKEN_QUERY_PARAM);
    if (!isNil(invitation)) {
      return `/invitation?${new URLSearchParams({ token: invitation })}`;
    }
    const from = search.get(FROM_QUERY_PARAM);
    return !isNil(from) && from.startsWith('/') && !from.startsWith('//')
      ? from
      : '/';
  },
};
