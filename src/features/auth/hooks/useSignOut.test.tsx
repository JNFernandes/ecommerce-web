import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setSessionNavigator } from '@/shared/api/unauthorized';
import { useSession } from '@/shared/store/session';
import { useUiStore } from '@/shared/store/ui';
import { identityUrls } from '@/shared/test/handlers/identity';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession } from '@/shared/test/session';
import { useSignOut } from './useSignOut';

function setup() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  function wrapper({ children }: { readonly children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  return renderHook(() => ({ signOut: useSignOut(), session: useSession() }), { wrapper });
}

let logoutCalls: number;

beforeEach(() => {
  logoutCalls = 0;
  server.use(
    http.post(identityUrls.logout, () => {
      logoutCalls += 1;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  setSessionNavigator(() => Promise.resolve());
  useUiStore.setState({ toasts: [] });
});

afterEach(() => {
  resetSession();
  useUiStore.setState({ toasts: [] });
});

describe('useSignOut', () => {
  it('should_sign_out_then_show_the_signed_out_toast', async () => {
    startTestSession();
    const { result } = setup();
    expect(result.current.signOut.isSigningOut).toBe(false);
    act(() => {
      result.current.signOut.signOut();
    });
    await waitFor(() => {
      expect(result.current.session.status).toBe('signedOut');
    });
    await waitFor(() => {
      expect(useUiStore.getState().toasts).toEqual([
        expect.objectContaining({ tone: 'success', title: "You're signed out" }),
      ]);
    });
    expect(result.current.signOut.isSigningOut).toBe(false);
    expect(logoutCalls).toBe(1);
  });

  it('should_ignore_a_second_sign_out_while_the_first_is_in_flight', async () => {
    startTestSession();
    const { result } = setup();
    act(() => {
      result.current.signOut.signOut();
      result.current.signOut.signOut();
    });
    await waitFor(() => {
      expect(useUiStore.getState().toasts).toHaveLength(1);
    });
    expect(logoutCalls).toBe(1);
  });
});
