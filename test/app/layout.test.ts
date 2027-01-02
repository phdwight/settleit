import { readFileSync } from 'fs';
import { join } from 'path';
import { MAIN_CONTENT_ID } from '@/lib/focus';

// The root layout renders <html> and imports the global stylesheet, so it is
// checked as source text (as test/public/sw.test.ts does for the worker).
const source = readFileSync(join(__dirname, '..', '..', 'src', 'app', 'layout.tsx'), 'utf8');

describe('root layout', () => {
  it('gives the main region the id and tabIndex that restoreFocus relies on', () => {
    expect(MAIN_CONTENT_ID).toBe('main-content');
    const main = /<main\b[^>]*>/.exec(source)?.[0] ?? '';

    expect(main).toContain('id={MAIN_CONTENT_ID}');
    // Without tabIndex={-1} the region cannot take focus and a closed dialog
    // whose opener is gone would drop focus on <body> again.
    expect(main).toContain('tabIndex={-1}');
  });
});
