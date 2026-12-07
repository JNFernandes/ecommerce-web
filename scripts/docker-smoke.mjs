// Smoke test of a running ecommerce-web container (Dockerfile, docker/nginx.conf). CI runs it on
// every pull request; locally:
//
//   docker run -d --rm -p 8080:8080 --name ecommerce-web ecommerce-web:local
//   node scripts/docker-smoke.mjs http://localhost:8080
//
// It checks the health endpoint, the SPA shell and its deep-link fallback, real 404s for missing
// files, the cache and compression headers, and that every response (errors included) carries
// exactly the security headers of security-headers.config.ts, which it imports directly.
import { SECURITY_HEADERS } from '../security-headers.config.ts';

const base = (process.argv[2] ?? 'http://localhost:8080').replace(/\/$/, '');
const failures = [];

function check(condition, message) {
  if (!condition) failures.push(message);
}

async function get(path) {
  const response = await fetch(`${base}${path}`, {
    headers: { 'Accept-Encoding': 'gzip' },
    redirect: 'manual',
    signal: AbortSignal.timeout(5000),
  });
  return { response, body: await response.text() };
}

function checkSecurityHeaders(path, response) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    const actual = response.headers.get(name);
    check(actual === value, `${path}: ${name} is ${JSON.stringify(actual)}, expected ${value}`);
  }
  check(response.headers.get('server') === 'nginx', `${path}: Server header reveals a version`);
}

async function main() {
  const health = await get('/healthz');
  check(health.response.status === 200, `/healthz: status ${health.response.status}`);
  checkSecurityHeaders('/healthz', health.response);

  const shell = await get('/');
  check(shell.response.status === 200, `/: status ${shell.response.status}`);
  check(shell.body.includes('<div id="root">'), '/: the body is not the SPA shell');
  check(
    shell.response.headers.get('cache-control') === 'no-cache',
    `/: Cache-Control is ${shell.response.headers.get('cache-control')}, expected no-cache`,
  );
  // The CSP allows no inline script or style; the shell must not need one.
  check(!/<script(?![^>]*\ssrc=)[^>]*>/.test(shell.body), '/: index.html has an inline script');
  check(!/\sstyle=/.test(shell.body), '/: index.html has an inline style attribute');
  checkSecurityHeaders('/', shell.response);

  for (const path of ['/orders', '/products/SKU-001', '/admin/orders/1', '/index.html']) {
    const deep = await get(path);
    check(deep.response.status === 200, `${path}: status ${deep.response.status}`);
    check(deep.body === shell.body, `${path}: the body is not index.html`);
    check(deep.response.headers.get('cache-control') === 'no-cache', `${path}: not no-cache`);
    checkSecurityHeaders(path, deep.response);
  }

  const script = /<script[^>]*\ssrc="(\/assets\/[^"]+\.js)"/.exec(shell.body)?.[1];
  check(script !== undefined, '/: no /assets/ entry script in index.html');
  if (script !== undefined) {
    const asset = await get(script);
    check(asset.response.status === 200, `${script}: status ${asset.response.status}`);
    check(
      asset.response.headers.get('cache-control') === 'public, max-age=31536000, immutable',
      `${script}: Cache-Control is ${asset.response.headers.get('cache-control')}`,
    );
    check(asset.response.headers.get('content-encoding') === 'gzip', `${script}: not gzipped`);
    checkSecurityHeaders(script, asset.response);
  }

  for (const path of ['/assets/missing.js', '/missing.png', '/favicon.ico', '/api/products']) {
    const missing = await get(path);
    check(missing.response.status === 404, `${path}: status ${missing.response.status}, not 404`);
    checkSecurityHeaders(path, missing.response);
  }

  if (failures.length > 0) {
    process.stderr.write(`Smoke test failed against ${base}:\n- ${failures.join('\n- ')}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`Smoke test passed against ${base}.\n`);
}

await main();
