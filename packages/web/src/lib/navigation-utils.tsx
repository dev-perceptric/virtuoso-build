import { useNavigate, useSearchParams } from 'react-router-dom';

import { useEmbedding } from '@/components/providers/embed-provider';

import { ApStorage } from './ap-browser-storage';

export const useNewWindow = () => {
  const { embedState } = useEmbedding();
  const navigate = useNavigate();
  if (embedState.isEmbedded) {
    return (route: string, searchParams?: string) =>
      navigate({
        pathname: route,
        search: searchParams,
      });
  } else {
    return (route: string, searchParams?: string) =>
      window.open(
        `${route}${searchParams ? '?' + searchParams : ''}`,
        '_blank',
        'noopener noreferrer',
      );
  }
};

export const FROM_QUERY_PARAM = 'from';
export const INVITATION_TOKEN_QUERY_PARAM = 'invitationToken';
/**State param is for oauth2 flow, it is used to redirect to the page after login*/
export const STATE_QUERY_PARAM = 'state';
export const LOGIN_QUERY_PARAM = 'activepiecesLogin';
export const MODE_QUERY_PARAM = 'mode';
export const SIGN_UP_MODE = 'signup';
export const PROVIDER_NAME_QUERY_PARAM = 'providerName';

export const useDefaultRedirectPath = () => {
  return '/';
};

export const pendingRedirect = {
  remember(from: string | null) {
    if (from) {
      ApStorage.getInstance().setItem(PENDING_REDIRECT_KEY, from);
    } else {
      ApStorage.getInstance().removeItem(PENDING_REDIRECT_KEY);
    }
  },
  takeSignInPath(): string {
    const from = ApStorage.getInstance().getItem(PENDING_REDIRECT_KEY);
    ApStorage.getInstance().removeItem(PENDING_REDIRECT_KEY);
    return from
      ? `/sign-in?${FROM_QUERY_PARAM}=${encodeURIComponent(from)}`
      : '/sign-in';
  },
};

// VB-SEAM: only addresses inside this app count, so a link can't send people to
// another website after they sign in.
export const safeRedirectPath = (from: string | null): string => {
  if (from === null || !from.startsWith('/') || !URL.canParse(from, HERE)) {
    return '/';
  }
  const { origin, pathname, search, hash } = new URL(from, HERE);
  return origin === HERE && !pathname.startsWith('//')
    ? `${pathname}${search}${hash}`
    : '/';
};

export const templateIdFromPath = (from: string | null): string | null =>
  /^\/templates\/([A-Za-z0-9_-]+)\/?(?:[?#]|$)/.exec(from ?? '')?.[1] ?? null;

export const useRedirectAfterLogin = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const defaultRedirectPath = useDefaultRedirectPath();
  const from = safeRedirectPath(
    searchParams.get(FROM_QUERY_PARAM) ?? defaultRedirectPath,
  );
  return () => navigate(from);
};

// Stands in for this app's own address when a path is parsed
const HERE = 'https://app.invalid';
const PENDING_REDIRECT_KEY = 'redirectAfterEmailVerification';
