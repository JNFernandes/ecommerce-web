# Security headers

The headers the delivered web app is served with (US-08 FR-072, research R16, constitution
principle II). The values live in one place, [`security-headers.config.ts`](../security-headers.config.ts);
the production image sends them from [`docker/security-headers.conf`](../docker/security-headers.conf),
and a unit test fails when the two differ. Copy the values from the config file, not from here, if
this page and it ever differ.

## The headers

| Header                       | Value                                                                                                                                                                                                | Why                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Content-Security-Policy`    | `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` | Only the app's own scripts, styles, fonts and API calls run or load, so injected markup cannot run script or send data elsewhere. Images may also be `data:` URLs (small inline images); nothing else is allowed. `object-src 'none'`, `base-uri` and `form-action` close the remaining injection routes; `frame-ancestors 'none'` stops framing. |
| `X-Content-Type-Options`     | `nosniff`                                                                                                                                                                                            | The browser uses the declared content type and never guesses one, so a response cannot be run as script by sniffing.                                                                                                                                                                                                                              |
| `Referrer-Policy`            | `strict-origin-when-cross-origin`                                                                                                                                                                    | Other sites see only the origin, never a path that holds an order or notification id.                                                                                                                                                                                                                                                             |
| `X-Frame-Options`            | `DENY`                                                                                                                                                                                               | Clickjacking protection for browsers that ignore `frame-ancestors`. The approval card's buttons must never be clickable through a frame.                                                                                                                                                                                                          |
| `Cross-Origin-Opener-Policy` | `same-origin`                                                                                                                                                                                        | A page opened from another site cannot keep a handle on this window, which isolates the in-memory session.                                                                                                                                                                                                                                        |
| `Permissions-Policy`         | `camera=(), microphone=(), geolocation=()`                                                                                                                                                           | The app never needs the camera, the microphone or the location, so no script (injected or from a dependency) can ask for them.                                                                                                                                                                                                                    |

### No exceptions in the policy

The CSP has no exception: no `'unsafe-inline'` and no `'unsafe-eval'`.

- **Styles:** Tailwind's output is one CSS file under `/assets`, so `style-src 'self'` is enough.
- **Fonts:** self-hosted through `@fontsource` and bundled under `/assets` (`font-src 'self'`).
- **Scripts:** the built `index.html` has no inline script (the smoke test checks it). zod probes
  for `eval` when it builds a schema; the probe fails safely under this policy, but the browser
  still reports a violation, so [`src/app/zodConfig.ts`](../src/app/zodConfig.ts) turns zod's JIT
  off before any schema is built.

[`e2e/csp.spec.ts`](../e2e/csp.spec.ts) fails on any `securitypolicyviolation` during a signed-in
session, so a dependency that needs an exception is caught in the pull request that adds it. An
exception, if one is ever unavoidable, is the smallest possible change to the config file, with a
comment there and a row here.

## Where they are enforced

- **The production image** ([`Dockerfile`](../Dockerfile), [`docker/nginx.conf`](../docker/nginx.conf))
  sends them on every response, including `index.html` for client routes, `/healthz`, the hashed
  assets and the `404`s (`add_header … always`). The CI job **Container image** checks each value
  on each kind of response ([`scripts/docker-smoke.mjs`](../scripts/docker-smoke.mjs)).
- **`vite preview`** sends them (`preview.headers` in `vite.config.ts`). The end-to-end tests, the
  accessibility sweep and Lighthouse all run against `vite preview`, so every pull request runs
  the app under the real policy. A chunk that needs an inline script or style fails those runs and
  is fixed at its source; the policy is never relaxed to make it pass.
- **The dev server** (`npm run dev`) keeps Vite's defaults on purpose: hot module replacement
  injects inline scripts and styles that this policy would block.

`/api` stays on the same origin (the gateway routes it), or `connect-src 'self'` would block it. A
different API origin is a change to this policy and to this page, in the same pull request.

To check a running container by hand: `node scripts/docker-smoke.mjs http://localhost:8080`, or
run the end-to-end tests against it by publishing it on port 4173 (`docker run -p 4173:8080 …`)
before `npx playwright test --project=mocked`, which then reuses it instead of starting `vite preview`.
