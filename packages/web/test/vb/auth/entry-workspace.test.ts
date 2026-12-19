import { describe, expect, it } from 'vitest';

import { vbEntryWorkspace } from '@/vb/auth/entry-workspace';

describe('dashboard entry workspace', () => {
  it('reads the workspace the dashboard opened', () => {
    expect(
      vbEntryWorkspace.read(
        'https://automations.virtuosobuild.com/flows?workspace=ws_abc',
      ),
    ).toBe('ws_abc');
  });

  it('returns null when the link has no workspace', () => {
    expect(
      vbEntryWorkspace.read('https://automations.virtuosobuild.com/flows'),
    ).toBeNull();
  });

  it('removes only the workspace from the address', () => {
    expect(
      vbEntryWorkspace.strip(
        'https://automations.virtuosobuild.com/flows?workspace=ws_abc&tab=runs#top',
      ),
    ).toBe('/flows?tab=runs#top');
  });
});
