// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { googleReturn } from '@/vb/auth/better-auth/google-return';

describe('googleReturn', () => {
  it('keeps the invitation and the page the person wanted', () => {
    const { returnPath, errorPath } = googleReturn.signInPaths(
      new URLSearchParams({
        from: '/flows?x=1',
        invitationToken: 'abc',
        other: 'x',
      }),
    );
    const search = new URL(returnPath, 'http://app.test').searchParams;
    expect(Object.fromEntries(search)).toEqual({
      from: '/flows?x=1',
      invitationToken: 'abc',
      google: 'done',
    });
    expect(errorPath).not.toContain('google=done');
  });

  it('finishes only when Google reported no error', () => {
    expect(googleReturn.isDone(new URLSearchParams('google=done'))).toBe(true);
    expect(
      googleReturn.isDone(new URLSearchParams('google=done&error=x')),
    ).toBe(false);
    expect(googleReturn.isDone(new URLSearchParams(''))).toBe(false);
  });

  it('goes to the invitation first, and never to another website', () => {
    const next = (search: Record<string, string>) =>
      googleReturn.pathAfterSignIn(new URLSearchParams(search));
    expect(next({ invitationToken: 'abc', from: '/flows' })).toBe(
      '/invitation?token=abc',
    );
    expect(next({ from: '/flows' })).toBe('/flows');
    expect(next({ from: '//evil.test' })).toBe('/');
    expect(next({ from: 'https://evil.test' })).toBe('/');
    expect(next({ from: '/\\evil.test' })).toBe('/');
    expect(next({ from: '/\t/evil.test' })).toBe('/');
    expect(next({})).toBe('/');
  });
});
