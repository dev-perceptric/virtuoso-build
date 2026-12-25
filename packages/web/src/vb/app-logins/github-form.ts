import { OAUTH2_BROADCAST_CHANNEL } from '@/features/connections/utils/oauth2-utils';

export const githubForm = {
  send({ address, manifest }: { address: string; manifest: string }) {
    const state = crypto.randomUUID();
    const popup = window.open('', WINDOW_NAME, WINDOW_LOOK);
    const form = document.createElement('form');
    form.method = 'post';
    form.action = `${address}?state=${state}`;
    form.target = WINDOW_NAME;
    const field = document.createElement('input');
    field.type = 'hidden';
    field.name = 'manifest';
    field.value = manifest;
    form.append(field);
    document.body.append(form);
    form.submit();
    form.remove();
    return waitForCode({ popup, state });
  },
};

function waitForCode({
  popup,
  state,
}: {
  popup: Window | null;
  state: string;
}) {
  return new Promise<string>((resolve) => {
    const channel =
      typeof BroadcastChannel === 'undefined'
        ? null
        : new BroadcastChannel(OAUTH2_BROADCAST_CHANNEL);
    const finish = (code: string) => {
      window.removeEventListener('message', onMessage);
      channel?.close();
      popup?.close();
      resolve(code);
    };
    const onMessage = (event: MessageEvent) => {
      const code: unknown = event.data?.code;
      if (
        event.origin === window.location.origin &&
        event.source === popup &&
        typeof code === 'string'
      ) {
        finish(code);
      }
    };
    window.addEventListener('message', onMessage);
    if (channel !== null) {
      channel.onmessage = (event: MessageEvent) => {
        const code: unknown = event.data?.code;
        if (event.data?.state === state && typeof code === 'string') {
          finish(code);
        }
      };
    }
  });
}

const WINDOW_NAME = 'vb-github-app';
const WINDOW_LOOK = 'width=900,height=800,left=100,top=100';
