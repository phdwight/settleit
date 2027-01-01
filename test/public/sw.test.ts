import { readFileSync } from 'fs';
import { join } from 'path';

const root = join(__dirname, '..', '..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');

describe('public/sw.js', () => {
  const source = read('public/sw.js');
  const version = /const CACHE_NAME = '(settleit-v\d+)';/.exec(source)?.[1];

  it('is a real service worker with its install, activate, fetch and message handlers', () => {
    expect(version).toBeDefined();
    for (const event of ['install', 'activate', 'fetch', 'message']) {
      expect(source).toContain(`self.addEventListener('${event}'`);
    }
    expect(source).toContain('SKIP_WAITING');
  });

  it('has the cache version the docs describe, with no stale version left in them', () => {
    for (const doc of ['README.md', 'handoff.md']) {
      const mentioned = new Set(read(doc).match(/settleit-v\d+/g) ?? []);
      expect([...mentioned]).toEqual([version]);
    }
  });
});
