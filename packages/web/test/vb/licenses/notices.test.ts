import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { vbNotices } from '@/vb/licenses/notices';

describe('licenses notices', () => {
  it('keeps the Activepieces MIT text the same as LICENSES/activepieces-MIT.txt', () => {
    const file = readFileSync(
      path.resolve(__dirname, '../../../../../LICENSES/activepieces-MIT.txt'),
      'utf8',
    );
    expect(vbNotices.activepiecesLicense).toBe(file.replace(/\n+$/, ''));
  });

  it('reads third-party licenses from the build output', () => {
    expect(vbNotices.thirdPartyUrl).toBe('/vb/third-party-licenses.json');
  });
});
