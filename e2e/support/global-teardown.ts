import { COMPOSE_DIR, startServices, STOPPABLE } from './compose';

/**
 * The last line of defence of `playwright.stack.config.ts`: whatever happened during the run
 * (a crash, an interrupted worker), every service a spec may stop is started again. `docker
 * compose start` leaves running services alone.
 */
export default async function globalTeardown() {
  if (!COMPOSE_DIR) return;
  await startServices(STOPPABLE);
}
