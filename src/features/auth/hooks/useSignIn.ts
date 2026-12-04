import { useMutation } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { signIn } from '@/shared/api/auth';
import { useUiStore } from '@/shared/store/ui';
import { authKeys } from '../authKeys';
import { authErrorReference, signInErrorCopy } from '../authErrors';
import type { SignInValues } from '../schemas';

export interface UseSignIn {
  /** Signs in with valid form values; ignored while a sign-in is already in flight. */
  readonly submit: (values: SignInValues) => void;
  readonly isPending: boolean;
  /** The form-level message for the last failure, or `null`. */
  readonly errorCopy: string | null;
  /** The request id to quote with the last failure, when the platform sent one. */
  readonly errorReference: string | undefined;
}

/**
 * Signs in and, on success, replaces the sign-in page with `destination` (already resolved by the
 * page from `returnTo`). Never retried. A sign-in still in flight when the page unmounts is
 * aborted, so its late result starts no session.
 */
export function useSignIn(destination: string): UseSignIn {
  const navigate = useNavigate();
  const controller = useRef<AbortController | null>(null);
  // Set synchronously, so a double click before the next render still sends one request.
  const inFlight = useRef(false);

  useEffect(
    () => () => {
      controller.current?.abort();
    },
    [],
  );

  const { mutate, isPending, error } = useMutation({
    mutationKey: authKeys.signIn(),
    mutationFn: (values: SignInValues) => {
      const current = new AbortController();
      controller.current = current;
      return signIn(values, current.signal);
    },
    onSuccess: () => {
      useUiStore.getState().clearSignInNotice();
      void navigate(destination, { replace: true });
    },
    onSettled: () => {
      inFlight.current = false;
    },
  });

  const submit = useCallback(
    (values: SignInValues) => {
      if (inFlight.current) return;
      inFlight.current = true;
      mutate(values);
    },
    [mutate],
  );

  return {
    submit,
    isPending,
    errorCopy: signInErrorCopy(error),
    errorReference: authErrorReference(error),
  };
}
