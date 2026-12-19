import { StrictMode } from 'react';
import * as ReactDOM from 'react-dom/client';
import { z } from 'zod';

import './i18n';
import { chatLayoutUtils } from './features/workspace/lib/chat-layout';
import { acquisitionUtils } from './lib/acquisition-utils';
import { API_URL } from './lib/api';
import { errorReporting } from './lib/error-reporting';
import { reloadOnceForStaleChunk } from './lib/lazy-with-retry';
import { VbNoAccessError, VbSignedOutError } from './vb/auth/token-store';
import { vbAuth } from './vb/auth/use-vb-session';

acquisitionUtils.stashAcquisitionParams();
chatLayoutUtils.applyMotionVars({ root: document.documentElement });

window.addEventListener('vite:preloadError', (event) => {
  if (reloadOnceForStaleChunk('vite-preload')) {
    event.preventDefault();
  }
});

window.addEventListener('error', (event) => {
  if (errorReporting.isChunkLoadError(event.error ?? event.message)) {
    if (reloadOnceForStaleChunk('window-chunk')) {
      return;
    }
  }
  errorReporting.report({
    error: event.error ?? event.message,
    source: 'window-error',
  });
});

window.addEventListener('unhandledrejection', (event) => {
  if (errorReporting.isChunkLoadError(event.reason)) {
    if (reloadOnceForStaleChunk('window-chunk')) {
      return;
    }
  }
  errorReporting.report({ error: event.reason, source: 'unhandled-rejection' });
});

async function renderApp(): Promise<void> {
  const { App } = await import('./app/app');
  const root = ReactDOM.createRoot(
    document.getElementById('root') as HTMLElement,
  );
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

async function renderNoAccess(): Promise<void> {
  const store = vbAuth.store();
  if (store === null) {
    return;
  }
  const [{ VbNoAccessPage }, { brandSeed }] = await Promise.all([
    import('./vb/auth/no-access-page'),
    import('./lib/brand-seed'),
  ]);
  const flags = VbThemeFlags.safeParse(
    await fetch(`${API_URL}/v1/flags`)
      .then((response) => response.json())
      .catch(() => null),
  );
  if (flags.success) {
    document.title = flags.data.THEME.websiteName;
    brandSeed.apply({ primaryColor: flags.data.THEME.colors.primary.default });
  }
  const root = ReactDOM.createRoot(
    document.getElementById('root') as HTMLElement,
  );
  root.render(
    <StrictMode>
      <VbNoAccessPage homeUrl={store.homeUrl()} logoutUrl={store.logoutUrl()} />
    </StrictMode>,
  );
}

vbAuth
  .bootstrap({ apiUrl: API_URL })
  .then(renderApp)
  .catch((error: unknown) => {
    if (error instanceof VbSignedOutError) {
      return;
    }
    if (error instanceof VbNoAccessError) {
      return renderNoAccess();
    }
    errorReporting.report({ error, source: 'unhandled-rejection' });
  });

const VbThemeFlags = z.object({
  THEME: z.object({
    websiteName: z.string(),
    colors: z.object({ primary: z.object({ default: z.string() }) }),
  }),
});
