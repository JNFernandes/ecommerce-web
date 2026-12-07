import { z } from 'zod';

/**
 * The CSP has no 'unsafe-eval' (docs/security-headers.md). Unless `jitless` is set, zod probes for
 * eval with `new Function` when it builds an object schema: the probe fails safely, but the browser
 * still reports a script-src violation on every page load. Schemas are built when their modules
 * load, so main.tsx imports this module before anything else.
 */
z.config({ jitless: true });
