import { ReactElement, useEffect } from 'react';

import { vbAuth } from './auth/use-vb-session';

export function VbSignInRedirect() {
  useEffect(() => {
    const store = vbAuth.store();
    if (store) {
      window.location.assign(store.loginUrl());
    }
  }, []);
  return null;
}

export function vbAuthRoutes<T extends { path: string; element: ReactElement }>(
  routes: T[],
): T[] {
  if (!vbAuth.enabled()) {
    return routes;
  }
  return routes.map((route) => ({ ...route, element: <VbSignInRedirect /> }));
}
