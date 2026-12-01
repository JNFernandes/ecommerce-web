import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useSession } from '@/shared/store/session';
import {
  customerProfileFixture,
  identityError,
  identityHandlers,
  identityUrls,
  tokenFixture,
} from '@/shared/test/handlers/identity';
import { server } from '@/shared/test/server';
import { resetSession } from '@/shared/test/session';
import { useSignIn } from './useSignIn';

const values = { email: 'customer@example.test', password: 'fake password 1' };

function hold() {
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { released, release };
}

function setup(destination = '/orders') {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  let router: ReturnType<typeof createMemoryRouter> | undefined;
  function wrapper({ children }: { readonly children: ReactNode }) {
    router ??= createMemoryRouter([{ path: '*', element: children }], {
      initialEntries: ['/sign-in'],
    });
    return (
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    );
  }
  const hook = renderHook(() => ({ signIn: useSignIn(destination), session: useSession() }), {
    wrapper,
  });
  return { ...hook, location: () => router?.state.location };
}

beforeEach(() => {
  server.use(...identityHandlers);
});

afterEach(() => {
  resetSession();
});

describe('useSignIn', () => {
  it('should_replace_the_page_with_the_destination_after_signing_in', async () => {
    const { result, location } = setup('/orders?page=2');
    act(() => {
      result.current.signIn.submit(values);
    });
    await waitFor(() => {
      expect(location()?.pathname).toBe('/orders');
    });
    expect(location()?.search).toBe('?page=2');
    expect(result.current.session.isAuthenticated).toBe(true);
    expect(result.current.signIn.errorCopy).toBeNull();
  });

  it('should_send_one_request_when_submitted_twice_while_pending', async () => {
    const gate = hold();
    let requests = 0;
    server.use(
      http.post(identityUrls.login, async () => {
        requests++;
        await gate.released;
        return HttpResponse.json(tokenFixture);
      }),
    );
    const { result } = setup();
    act(() => {
      result.current.signIn.submit(values);
      result.current.signIn.submit(values);
    });
    await waitFor(() => {
      expect(result.current.signIn.isPending).toBe(true);
    });
    act(() => {
      result.current.signIn.submit(values);
    });
    gate.release();
    await waitFor(() => {
      expect(result.current.session.isAuthenticated).toBe(true);
    });
    expect(requests).toBe(1);
  });

  it('should_allow_a_new_attempt_after_a_failure', async () => {
    server.use(identityError('login', 401));
    const { result } = setup();
    act(() => {
      result.current.signIn.submit(values);
    });
    await waitFor(() => {
      expect(result.current.signIn.errorCopy).toBe(
        "That email and password don't match. Check them and try again.",
      );
    });
    server.use(...identityHandlers);
    act(() => {
      result.current.signIn.submit(values);
    });
    await waitFor(() => {
      expect(result.current.session.isAuthenticated).toBe(true);
    });
  });

  it('should_abort_the_sign_in_when_the_page_unmounts', async () => {
    const gate = hold();
    let meSignal: AbortSignal | undefined;
    server.use(
      http.get(identityUrls.me, async ({ request }) => {
        meSignal = request.signal;
        await gate.released;
        return HttpResponse.json(customerProfileFixture);
      }),
    );
    const { result, unmount } = setup();
    act(() => {
      result.current.signIn.submit(values);
    });
    await waitFor(() => {
      expect(meSignal).toBeDefined();
    });
    unmount();
    expect(meSignal?.aborted).toBe(true);
    gate.release();
  });
});
