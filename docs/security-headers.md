# Security headers

The headers the delivered web app must be served with (US-08 FR-072, research R16). The values
live in one place, [`security-headers.config.ts`](../security-headers.config.ts), and this page
explains them for the chore that adds the production `Dockerfile` (or the gateway configuration in
front of it). Copy the values from that file, not from here, if the two ever differ.

## The headers

| Header                       | Value                                                                                                                                                                                                | Why                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Content-Security-Policy`    | `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` | Only the app's own scripts, styles, fonts and API calls run or load, so injected markup cannot run script or send data elsewhere. Images may also be `data:` URLs (small inline images); nothing else is allowed. `object-src 'none'`, `base-uri` and `form-action` close the remaining injection routes; `frame-ancestors 'none'` stops framing. |
| `X-Content-Type-Options`     | `nosniff`                                                                                                                                                                                            | The browser uses the declared content type and never guesses one, so a response cannot be run as script by sniffing.                                                                                                                                                                                                                              |
| `Referrer-Policy`            | `strict-origin-when-cross-origin`                                                                                                                                                                    | Other sites see only the origin, never a path that holds an order or notification id.                                                                                                                                                                                                                                                             |
| `X-Frame-Options`            | `DENY`                                                                                                                                                                                               | Clickjacking protection for browsers that ignore `frame-ancestors`. The approval card's buttons must never be clickable through a frame.                                                                                                                                                                                                          |
| `Cross-Origin-Opener-Policy` | `same-origin`                                                                                                                                                                                        | A page opened from another site cannot keep a handle on this window, which isolates the in-memory session.                                                                                                                                                                                                                                        |

## Where they are enforced today

- **`vite preview`** sends them (`preview.headers` in `vite.config.ts`). The end-to-end tests, the
  accessibility sweep and Lighthouse CI all run against `vite preview`, so every pull request runs
  the app under the real policy. A chunk that needs an inline script or style fails those runs and
  is fixed at its source; the policy is never relaxed to make it pass.
- **The dev server** (`npm run dev`) keeps Vite's defaults on purpose: hot module replacement
  injects inline scripts and styles that this policy would block.

## For the Dockerfile chore

1. Serve the files in `dist/` with these five headers on every response, including `index.html`
   and the fallback that serves `index.html` for client-side routes.
2. Keep `/api` on the same origin (proxied to the gateway), or `connect-src 'self'` will block it.
   A different API origin is a change to this policy and to this page, in the same pull request.
3. Check the running container with the browser's devtools (Network, response headers) and run
   `npx playwright test --project=e2e` against it.
