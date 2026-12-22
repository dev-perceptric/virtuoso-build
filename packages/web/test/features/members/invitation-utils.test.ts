// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { invitationUtils } from '@/features/members/utils/invitation-utils';

const invitation = { token: 'tok', email: 'new@acme.test' };

describe('invitationUtils.nextStepSearch', () => {
  it('brings a registered person back to the invitation after sign-in', () => {
    const search = new URLSearchParams(
      invitationUtils.nextStepSearch({
        ...invitation,
        registered: true,
        companySpacesEnabled: true,
      }),
    );
    expect(Object.fromEntries(search)).toEqual({
      from: '/invitation?token=tok',
    });
  });

  it('carries the invitation into sign-up only with company spaces on', () => {
    const search = (companySpacesEnabled: boolean) =>
      Object.fromEntries(
        new URLSearchParams(
          invitationUtils.nextStepSearch({
            ...invitation,
            registered: false,
            companySpacesEnabled,
          }),
        ),
      );
    expect(search(true)).toEqual({
      email: 'new@acme.test',
      invitationToken: 'tok',
    });
    expect(search(false)).toEqual({ email: 'new@acme.test' });
  });
});
