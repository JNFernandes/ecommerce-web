import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { server } from './server';

// The default test run never touches the network: any unhandled request fails the test.
beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => {
  server.close();
});

// jsdom does not lay out pages, so it has no `scrollIntoView`; a no-op lets code that scrolls a
// focus target into view (the Shop after a page change) run in component tests.
Element.prototype.scrollIntoView = function scrollIntoView() {
  // Nothing to scroll in jsdom.
};
