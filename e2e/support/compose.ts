import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

/**
 * Stops and starts services of the ecommerce-infra compose stack, for the specs that prove what
 * the web app does while a service is down. The compose directory comes from E2E_COMPOSE_DIR
 * (the ecommerce-infra checkout); without it those specs skip.
 *
 * `stop`/`start` keep the containers (no rebuild, no recreate), so a restarted service has the
 * same environment, data and LLM settings as before. Every service the `stack` fixture stops is
 * started again in its teardown, which runs even when the test fails or times out, and
 * `global-teardown.ts` starts them once more at the end of the run.
 */

const run = promisify(execFile);

/** The services a spec may stop. Anything else is refused, so a typo cannot stop Kafka. */
export const STOPPABLE = ['inventory', 'payments', 'notifications', 'ai'] as const;
export type StoppableService = (typeof STOPPABLE)[number];

export const COMPOSE_DIR = process.env.E2E_COMPOSE_DIR ?? '';

/** Why compose specs skip, or `null` when they can run. */
export const composeSkipReason: string | null = COMPOSE_DIR
  ? null
  : 'E2E_COMPOSE_DIR is not set: point it at the ecommerce-infra checkout to run the specs that stop services.';

async function compose(args: readonly string[]) {
  if (!COMPOSE_DIR) throw new Error(composeSkipReason ?? 'E2E_COMPOSE_DIR is not set');
  await run('docker', ['compose', '--profile', 'apps', ...args], {
    cwd: COMPOSE_DIR,
    timeout: 120_000,
    windowsHide: true,
  });
}

function checked(names: readonly StoppableService[]): readonly StoppableService[] {
  for (const name of names) {
    if (!STOPPABLE.includes(name)) throw new Error(`Refusing to stop ${name}`);
  }
  return names;
}

/** `docker compose stop <names>`. */
export async function stopServices(names: readonly StoppableService[]) {
  await compose(['stop', ...checked(names)]);
}

/** `docker compose start <names>` (a no-op for running services). */
export async function startServices(names: readonly StoppableService[]) {
  await compose(['start', ...checked(names)]);
}
