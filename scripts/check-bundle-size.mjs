// Enforces the performance budgets of constitution principle IX on the production build:
// initial JavaScript <= 200 kB gzipped, each lazy chunk <= 100 kB gzipped.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { INITIAL_BUDGET, KB, LAZY_BUDGET, measure } from './bundle-budget.mjs';

function main() {
  const dist = 'dist';
  const manifest = JSON.parse(readFileSync(join(dist, '.vite', 'manifest.json'), 'utf8'));
  const sizeOf = (file) => gzipSync(readFileSync(join(dist, file))).length;
  const { initialSize, lazy } = measure(manifest, sizeOf);
  const fmt = (n) => `${(n / KB).toFixed(1)} kB`;
  const failures = [];
  process.stdout.write(`initial JS (gzip): ${fmt(initialSize)} / ${fmt(INITIAL_BUDGET)}\n`);
  if (initialSize > INITIAL_BUDGET) failures.push('initial JS');
  for (const chunk of lazy) {
    process.stdout.write(`lazy ${chunk.name} (gzip): ${fmt(chunk.size)} / ${fmt(LAZY_BUDGET)}\n`);
    if (chunk.size > LAZY_BUDGET) failures.push(chunk.name);
  }
  if (failures.length > 0) {
    process.stderr.write(`Bundle budget exceeded: ${failures.join(', ')}\n`);
    process.exit(1);
  }
}

main();
