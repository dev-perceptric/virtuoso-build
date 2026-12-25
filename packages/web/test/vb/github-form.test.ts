// @vitest-environment jsdom

import { afterEach, expect, it, vi } from 'vitest';

import { githubForm } from '@/vb/app-logins/github-form';

vi.mock('@/features/connections/utils/oauth2-utils', () => ({ OAUTH2_BROADCAST_CHANNEL: 'test-channel' }));

afterEach(() => {
  vi.restoreAllMocks();
});

it('hands the form to GitHub, and takes only the answer that belongs to it', async () => {
  const sent: { action: string; manifest: string | null }[] = [];
  const close = vi.fn();
  vi.spyOn(window, 'open').mockReturnValue(Object.assign(Object.create(window), { close }));
  vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(function (this: HTMLFormElement) {
    sent.push({ action: this.action, manifest: new FormData(this).get('manifest')?.toString() ?? null });
  });
  const answer = githubForm.send({ address: 'https://github.com/settings/apps/new', manifest: '{"name":"Oak"}' });
  const address = new URL(sent[0].action);
  expect(address.origin + address.pathname).toBe('https://github.com/settings/apps/new');
  expect(sent[0].manifest).toBe('{"name":"Oak"}');
  expect(document.querySelector('form')).toBeNull();
  const state = address.searchParams.get('state');
  window.dispatchEvent(new MessageEvent('message', { origin: 'https://evil.test', data: { code: 'stolen' } }));
  const channel = new BroadcastChannel('test-channel');
  channel.postMessage({ code: 'other', state: 'another' });
  channel.postMessage({ code: 'right', state });
  expect(await answer).toBe('right');
  expect(close).toHaveBeenCalled();
  channel.close();
});
