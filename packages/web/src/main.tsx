import { StrictMode } from 'react';
import * as ReactDOM from 'react-dom/client';

import './i18n';
import { chatLayoutUtils } from './features/workspace/lib/chat-layout';
import { acquisitionUtils } from './lib/acquisition-utils';
import { API_URL } from './lib/api';
import { errorReporting } from './lib/error-reporting';
import { reloadOnceForStaleChunk } from './lib/lazy-with-retry';
import { VbSignedOutError } from './vb/auth/token-store';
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

vbAuth
  .bootstrap({ apiUrl: API_URL })
  .then(renderApp)
  .catch((error: unknown) => {
    if (error instanceof VbSignedOutError) {
      return;
    }
    errorReporting.report({ error, source: 'unhandled-rejection' });
  });
