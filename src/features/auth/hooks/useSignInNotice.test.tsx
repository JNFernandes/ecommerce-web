import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useUiStore } from '@/shared/store/ui';
import { identityHandlers } from '@/shared/test/handlers/identity';
import { server } from '@/shared/test/server';
import { resetSession } from '@/shared/test/session';
import { useSignIn } from './useSignIn';
import { useSignInNotice } from './useSignInNotice';

const notice = () => useUiStore.getState().signInNotice;

beforeEach(() => {
  server.use(...identityHandlers);
});

afterEach(() => {
  resetSession();
  useUiStore.setState({ signInNotice: null });
});

describe('useSignInNotice', () => {
  it('should_return_nothing_when_there_is_no_notice', () => {
    const { result } = renderHook(() => useSignInNotice());
    expect(result.current).toBeNull();
  });

  it('should_return_the_notice_and_keep_it_while_mounted', () => {
    useUiStore.getState().setSignInNotice({ kind: 'sessionEnded' });
    const { result } = renderHook(() => useSignInNotice());
    expect(result.current).toEqual({ kind: 'sessionEnded' });
    expect(notice()).toEqual({ kind: 'sessionEnded' });
  });

  it('should_clear_the_notice_on_unmount', () => {
    useUiStore.getState().setSignInNotice({ kind: 'accountReady', email: 'customer@example.test' });
    const { unmount } = renderHook(() => useSignInNotice());
    unmount();
    expect(notice()).toBeNull();
  });

  it('should_keep_showing_the_notice_under_strict_mode', () => {
    useUiStore.getState().setSignInNotice({ kind: 'sessionEnded' });
    const { result, rerender } = renderHook(() => useSignInNotice(), { reactStrictMode: true });
    rerender();
    expect(result.current).toEqual({ kind: 'sessionEnded' });
  });

  it('should_clear_the_notice_after_a_successful_sign_in', async () => {
    useUiStore.getState().setSignInNotice({ kind: 'sessionEnded' });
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
    const { result } = renderHook(() => ({ notice: useSignInNotice(), signIn: useSignIn('/') }), {
      wrapper,
    });
    act(() => {
      result.current.signIn.submit({ email: 'customer@example.test', password: 'fake password 1' });
    });
    await waitFor(() => {
      expect(router?.state.location.pathname).toBe('/');
    });
    expect(notice()).toBeNull();
  });
});
