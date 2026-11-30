import { setupServer } from 'msw/node';

/** MSW server shared by every test; tests add handlers built from the documented contracts. */
export const server = setupServer();
