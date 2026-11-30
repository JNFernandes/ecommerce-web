import { describe, expect, it } from 'vitest';
import { measure } from './bundle-budget.mjs';

const manifest = {
  'index.html': { file: 'assets/index.js', isEntry: true, imports: ['_vendor'] },
  _vendor: { file: 'assets/vendor.js' },
  'src/app/Styleguide.tsx': {
    file: 'assets/styleguide.js',
    src: 'src/app/Styleguide.tsx',
    isDynamicEntry: true,
    imports: ['_vendor', '_extra'],
  },
  _extra: { file: 'assets/extra.js' },
};
const sizes: Record<string, number> = {
  'assets/index.js': 10,
  'assets/vendor.js': 20,
  'assets/styleguide.js': 5,
  'assets/extra.js': 7,
};

describe('measure', () => {
  it('should_count_the_entry_and_its_static_imports_as_initial', () => {
    expect(measure(manifest, (f: string) => sizes[f] ?? 0).initialSize).toBe(30);
  });

  it('should_count_lazy_chunks_without_the_code_already_loaded_initially', () => {
    expect(measure(manifest, (f: string) => sizes[f] ?? 0).lazy).toEqual([
      { name: 'src/app/Styleguide.tsx', size: 12 },
    ]);
  });
});
