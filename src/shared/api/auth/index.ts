/**
 * The credential flows features and the app may use (contracts/session-module.md). They return
 * profiles, never tokens; the token-bearing Identity calls and session transitions stay inside
 * `shared/api` (lint-enforced).
 */
export { signIn, type SignInInput } from './signIn';
export {
  RegisterAndSignInError,
  registerAndSignIn,
  type RegisterInput,
  type RegisterStage,
} from './registerAndSignIn';
export { signOut } from './signOut';
