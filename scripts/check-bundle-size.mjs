// Enforces the performance budgets of constitution principle IX on the production build:
// initial JavaScript <= 200 kB gzipped, each lazy chunk <= 100 kB gzipped. It also proves that a
// build without demo mode has no demo guide, and that no fixture password reached the bundle
// (specs/008 research R9 and R19).
//
// Flags: --dist <dir> checks another output folder (default `dist`); --skip-budgets runs only the
// demo and password checks (the demo build, which is never shipped).
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { demoSources, measure, report, toMarkdown } from './bundle-budget.mjs';

/** Strings that only test fixtures and docs use as passwords; none may ship. */
const FIXTURE_PASSWORDS = ['fake password', 'Passw0rd', 'a-long-password'];

function parseArgs(argv) {
  const args = { dist: 'dist', skipBudgets: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--dist') {
      args.dist = argv[i + 1] ?? args.dist;
      i += 1;
    } else if (argv[i] === '--skip-budgets') {
      args.skipBudgets = true;
    }
  }
  return args;
}

/** Every emitted `.js` file under `dir`, relative to it. */
function jsFiles(dir, prefix = '') {
  return readdirSync(join(dir, prefix), { withFileTypes: true }).flatMap((entry) => {
    const path = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) return jsFiles(dir, path);
    return entry.name.endsWith('.js') ? [path] : [];
  });
}

function main() {
  const { dist, skipBudgets } = parseArgs(process.argv.slice(2));
  const manifest = JSON.parse(readFileSync(join(dist, '.vite', 'manifest.json'), 'utf8'));
  const failures = [];

  if (!skipBudgets) {
    const sizeOf = (file) => gzipSync(readFileSync(join(dist, file))).length;
    const rows = report(measure(manifest, sizeOf));
    const markdown = toMarkdown(rows);
    process.stdout.write(`${markdown}\n`);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
    for (const row of rows) {
      if (!row.pass) failures.push(`Bundle budget exceeded: ${row.chunk}`);
    }
  }

  if (process.env.VITE_DEMO_MODE !== 'true' && demoSources(manifest).length > 0) {
    failures.push('Demo guide found in a build without demo mode');
  }

  for (const file of jsFiles(dist)) {
    const text = readFileSync(join(dist, file), 'utf8');
    if (FIXTURE_PASSWORDS.some((password) => text.includes(password))) {
      failures.push(`Possible password in the bundle: ${file}`);
    }
  }

  if (failures.length > 0) {
    process.stderr.write(`${failures.join('\n')}\n`);
    process.exit(1);
  }
}

main();
