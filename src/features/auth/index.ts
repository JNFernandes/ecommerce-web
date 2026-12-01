/**
 * The auth feature's eager public surface (contracts/session-module.md): what the app shell needs
 * on every page. The screens are in `./pages`, imported lazily by the router so they stay in their
 * own chunk (a static import of a module that also exports them would pull them into the initial
 * bundle).
 */
export { authKeys } from './authKeys';
export { useSignOut, type UseSignOut } from './hooks/useSignOut';
