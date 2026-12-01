import { getEpoch, startSession, type SessionProfile } from '@/shared/store/session';
import { ApiError } from '../errors';
import { getMe, login, toSessionProfile } from '../services/identity';
import { credentialsFrom, startClock } from './sessionClock';

/** The credentials a person types on the sign-in form. */
export interface SignInInput {
  readonly email: string;
  readonly password: string;
}

function abortedError(): ApiError {
  return new ApiError({ status: 0, code: 'ABORTED', messageKey: 'aborted' });
}

/**
 * Signs in (contracts/session-module.md): `POST /auth/login`, then `GET /users/me` with the new
 * token, then starts the session (and its renewal clock) with the confirmed profile. The email is trimmed; the password is
 * sent exactly as typed. Resolves with the profile, never a token; rejects with `ApiError`.
 *
 * Nothing starts when `signal` aborts first, or when another session started or ended meanwhile
 * (the late result is discarded and the call rejects with `ABORTED`). A `401` from either call is
 * returned to the caller: there is no session yet for the central handler to end.
 */
export async function signIn(input: SignInInput, signal?: AbortSignal): Promise<SessionProfile> {
  if (signal?.aborted) throw abortedError();
  const epoch = getEpoch();

  const tokens = await login({ email: input.email.trim(), password: input.password }, signal);
  const receivedAt = Date.now();
  const me = await getMe({ bearer: tokens.accessToken }, signal);
  if (signal?.aborted || getEpoch() !== epoch) throw abortedError();

  const profile = toSessionProfile(me);
  startClock(startSession(credentialsFrom(tokens, receivedAt), profile));
  return profile;
}
