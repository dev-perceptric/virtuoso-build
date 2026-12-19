const enabled = vi.hoisted(() => ({ value: false }));

vi.mock('@/vb/auth/use-vb-session', () => ({
  vbAuth: { enabled: () => enabled.value, store: () => null },
}));

import { vbAuthRoutes, VbSignInRedirect } from '@/vb/vb-sign-in-redirect';

const routes = [
  { path: '/sign-in', element: <div>sign in</div> },
  { path: '/sign-up', element: <div>sign up</div> },
  { path: '/invitation', element: <div>invite</div> },
];

describe('vbAuthRoutes', () => {
  it('keeps the email sign-in pages when VirtuosoBuild sign-in is off', () => {
    enabled.value = false;
    expect(vbAuthRoutes(routes)).toBe(routes);
  });

  it('sends every sign-in, sign-up and invite page to VirtuosoBuild when it is on', () => {
    enabled.value = true;
    const result = vbAuthRoutes(routes);
    expect(result.map((route) => route.path)).toEqual([
      '/sign-in',
      '/sign-up',
      '/invitation',
    ]);
    expect(
      result.every((route) => route.element.type === VbSignInRedirect),
    ).toBe(true);
  });
});
