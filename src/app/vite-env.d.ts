/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public configuration only: the API base path, `/api` by default. */
  readonly VITE_API_BASE_URL?: string;
  /** Public build setting: 'true' includes the /demo guide. Default false. */
  readonly VITE_DEMO_MODE?: string;
}
