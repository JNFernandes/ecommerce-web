/**
 * The auth feature's single key factory (principle I). Auth has no queries of its own (the
 * profile lives in the session store, research R13); these key its mutations.
 */
export const authKeys = {
  all: ['auth'] as const,
  signIn: () => [...authKeys.all, 'signIn'] as const,
  register: () => [...authKeys.all, 'register'] as const,
  signOut: () => [...authKeys.all, 'signOut'] as const,
};
