/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document, jest-dom/prefer-to-have-attribute -- @testing-library/jest-dom is not a dependency of packages/web */
import { render, screen } from '@testing-library/react';
import i18next from 'i18next';

import { VbNoAccessPage } from '@/vb/auth/no-access-page';

beforeAll(async () => {
  await i18next.init({ lng: 'en', resources: {} });
});

describe('VbNoAccessPage', () => {
  it('says the user has no access and links back to VirtuosoBuild', () => {
    render(
      <VbNoAccessPage
        homeUrl="https://virtuosobuild.test/"
        logoutUrl="https://virtuosobuild.test/logout"
      />,
    );
    expect(
      screen.getByRole('heading', {
        name: 'You do not have access to automations',
      }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole('link', { name: 'Back to VirtuosoBuild' })
        .getAttribute('href'),
    ).toBe('https://virtuosobuild.test/');
    expect(
      screen.getByRole('link', { name: 'Sign out' }).getAttribute('href'),
    ).toBe('https://virtuosobuild.test/logout');
  });
});
