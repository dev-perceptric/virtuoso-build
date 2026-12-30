// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SignInPage } from '@/app/routes/sign-in';
import { SignUpPage } from '@/app/routes/sign-up';
import {
  pendingRedirect,
  safeRedirectPath,
  templateIdFromPath,
} from '@/lib/navigation-utils';

const mocks = vi.hoisted(() => ({
  getTemplate: vi.fn(),
  getToken: vi.fn(),
  emailCodes: false,
}));

vi.mock('i18next', () => ({
  t: (key: string, values: Record<string, unknown> = {}) =>
    key.replace(/{(\w+)}/g, (_, name) => String(values[name])),
}));
vi.mock('@/features/templates/api/templates-api', () => ({
  templatesApi: { getTemplate: mocks.getTemplate },
}));
vi.mock('@/lib/authentication-session', () => ({
  authenticationSession: {
    getToken: mocks.getToken,
    isOnboarding: () => false,
  },
}));
vi.mock('@/hooks/flags-hooks', () => ({
  flagsHooks: {
    useFlag: (id: string) => ({
      data: {
        USER_CREATED: true,
        EMAIL_AUTH_ENABLED: true,
        EDITION: 'ce',
        EMAIL_CODE_AUTH_ENABLED: mocks.emailCodes,
        SMTP_CONFIGURED: mocks.emailCodes,
      }[id],
    }),
    useWebsiteBranding: () => ({ websiteName: 'VirtuosoBuild', logos: {} }),
  },
}));
vi.mock('@/components/providers/telemetry-provider', () => ({
  useTelemetry: () => ({ capture: () => undefined }),
}));
vi.mock('@/components/providers/theme-provider', () => ({
  useTheme: () => ({ theme: 'light' }),
}));
vi.mock(
  '@/features/authentication/components/auth-landing/auth-backdrop',
  () => ({ AuthBackdrop: () => null }),
);

function Where() {
  const location = useLocation();
  return <p>at {location.pathname}</p>;
}

function open(address: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[address]}>
        <Routes>
          <Route path="/sign-in" element={<SignInPage />} />
          <Route path="/sign-up" element={<SignUpPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  mocks.emailCodes = false;
  mocks.getToken.mockReturnValue(null);
  mocks.getTemplate.mockResolvedValue({ id: 'vbtplabc', name: 'Deal alerts' });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('templateIdFromPath', () => {
  it('reads only template addresses in this app', () => {
    expect(templateIdFromPath('/templates/vbtplabc')).toBe('vbtplabc');
    expect(templateIdFromPath('/templates/vbtplabc?a=1')).toBe('vbtplabc');
    expect(templateIdFromPath(null)).toBeNull();
    expect(templateIdFromPath('/flows')).toBeNull();
    expect(templateIdFromPath('https://evil.test/templates/x')).toBeNull();
    expect(templateIdFromPath('//evil.test/templates/x')).toBeNull();
  });
});

describe('safeRedirectPath', () => {
  it('keeps addresses in this app and drops the rest', () => {
    expect(safeRedirectPath('/templates/x?a=1')).toBe('/templates/x?a=1');
    expect(safeRedirectPath(null)).toBe('/');
    expect(safeRedirectPath('https://evil.test')).toBe('/');
    expect(safeRedirectPath('//evil.test')).toBe('/');
    expect(safeRedirectPath('/\\evil.test')).toBe('/');
    expect(safeRedirectPath('/\t/evil.test')).toBe('/');
    expect(safeRedirectPath('/\n/evil.test')).toBe('/');
    expect(safeRedirectPath('/..//evil.test')).toBe('/');
    expect(safeRedirectPath('javascript:alert(1)')).toBe('/');
    expect(safeRedirectPath('/flows?x=1#top')).toBe('/flows?x=1#top');
  });
});

describe('signing up from an automation page', () => {
  it('opens on sign-up and names the flow', async () => {
    open('/sign-up?from=/templates/vbtplabc');
    expect(await screen.findByText('Create your account')).toBeTruthy();
    expect(await screen.findByText('You picked: Deal alerts')).toBeTruthy();
    expect(mocks.getTemplate).toHaveBeenCalledWith('vbtplabc');
  });

  it('keeps sign-in as it was', async () => {
    open('/sign-in?from=/templates/vbtplabc');
    expect(await screen.findByText('Welcome back')).toBeTruthy();
  });

  it('still shows the form when the flow is gone', async () => {
    mocks.getTemplate.mockRejectedValue(new Error('gone'));
    open('/sign-up?from=/templates/vbtplabc');
    expect(await screen.findByText('Create your account')).toBeTruthy();
    await waitFor(() => expect(mocks.getTemplate).toHaveBeenCalled());
    expect(screen.queryByText(/You picked/)).toBeNull();
  });

  it('never looks up an address on another website', async () => {
    open('/sign-up?from=https://evil.test/templates/x');
    expect(await screen.findByText('Create your account')).toBeTruthy();
    expect(mocks.getTemplate).not.toHaveBeenCalled();
  });

  it('sends a signed-in visitor straight to the flow', async () => {
    mocks.getToken.mockReturnValue('token');
    open('/sign-up?from=/templates/vbtplabc');
    expect(await screen.findByText('at /templates/vbtplabc')).toBeTruthy();
  });

  it('lets someone with a password switch to sign-in', async () => {
    mocks.emailCodes = true;
    open('/sign-up?from=/templates/vbtplabc');
    fireEvent.click(await screen.findByText(/use password/i));
    expect(await screen.findByText('Create your account')).toBeTruthy();
    fireEvent.click(screen.getByText('Sign in'));
    expect(await screen.findByText('Sign in with password')).toBeTruthy();
  });

  it('remembers the flow while an email is confirmed', () => {
    pendingRedirect.remember('/templates/vbtplabc');
    expect(pendingRedirect.takeSignInPath()).toBe(
      '/sign-in?from=%2Ftemplates%2Fvbtplabc',
    );
  });
});
