import { describe, expect, it } from 'vitest';
import { demoSources, KB, measure, report, toMarkdown } from './bundle-budget.mjs';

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

describe('demoSources', () => {
  it('should_list_every_demo_feature_source_in_the_manifest', () => {
    expect(
      demoSources({
        ...manifest,
        'src/features/demo/pages.ts': {
          file: 'assets/pages-demo.js',
          src: 'src/features/demo/pages.ts',
          isDynamicEntry: true,
        },
        'src/features/demo/DemoPage.tsx': {
          file: 'assets/demo.js',
          src: 'src/features/demo/DemoPage.tsx',
        },
      }),
    ).toEqual(['src/features/demo/pages.ts', 'src/features/demo/DemoPage.tsx']);
  });

  it('should_be_empty_when_the_build_has_no_demo_guide', () => {
    expect(demoSources(manifest)).toEqual([]);
  });

  it('should_match_the_manifest_key_when_a_chunk_has_no_src', () => {
    expect(demoSources({ 'src/features/demo/copy.ts': { file: 'assets/copy.js' } })).toEqual([
      'src/features/demo/copy.ts',
    ]);
  });
});

describe('report', () => {
  it('should_list_the_initial_set_first_and_then_each_lazy_chunk_with_its_budget', () => {
    expect(
      report({
        initialSize: 150 * KB,
        lazy: [{ name: 'src/features/admin/pages.ts', size: 18 * KB }],
      }),
    ).toEqual([
      { chunk: 'initial', kind: 'initial', size: 150 * KB, budget: 200 * KB, pass: true },
      {
        chunk: 'src/features/admin/pages.ts',
        kind: 'lazy',
        size: 18 * KB,
        budget: 100 * KB,
        pass: true,
      },
    ]);
  });

  it('should_fail_a_row_whose_size_is_over_its_budget', () => {
    const rows = report({ initialSize: 201 * KB, lazy: [{ name: 'big.ts', size: 100 * KB + 1 }] });
    expect(rows.map((row) => row.pass)).toEqual([false, false]);
  });

  it('should_pass_a_row_exactly_on_its_budget', () => {
    expect(report({ initialSize: 200 * KB, lazy: [] })[0]?.pass).toBe(true);
  });
});

describe('toMarkdown', () => {
  it('should_render_a_titled_table_with_right_aligned_sizes_in_kilobytes', () => {
    const markdown = toMarkdown([
      { chunk: 'initial', kind: 'initial', size: 148.24 * KB, budget: 200 * KB, pass: true },
      { chunk: 'big.ts', kind: 'lazy', size: 120 * KB, budget: 100 * KB, pass: false },
    ]);
    expect(markdown.split('\n')).toEqual([
      '### Bundle sizes (gzip)',
      '',
      '| Chunk | Kind | Size | Budget | Result |',
      '| --- | --- | ---: | ---: | --- |',
      '| initial | initial | 148.2 kB | 200.0 kB | ✅ pass |',
      '| big.ts | lazy | 120.0 kB | 100.0 kB | ❌ fail |',
      '',
    ]);
  });

  it('should_render_only_the_header_when_there_are_no_rows', () => {
    expect(toMarkdown([])).toContain('| Chunk | Kind | Size | Budget | Result |');
  });
});
