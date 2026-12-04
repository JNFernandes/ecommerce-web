# Module contract: US-08 Polish and demo readiness

These are the code surfaces that this story adds or changes. Layering is unchanged:
app → features → shared.

## `shared/lib`

```ts
// brand.ts (replaces src/app/brand.ts)
/** Product name: wordmark and title suffix. The only place the brand is spelled. */
export const BRAND = 'Parcel';
/** "{page} | Parcel". */
export function documentTitle(page: string): string;

// useOnlineStatus.ts
/** The browser's online signal (navigator.onLine + online/offline events). No pinging. */
export function useOnlineStatus(): boolean;

// useCanGoBack.ts
/** True when the router history has an earlier entry in this tab (history.state.idx > 0). */
export function useCanGoBack(): boolean;

// useCopyToClipboard.ts
export type CopyState = 'idle' | 'copied' | 'failed';
/** Copies text; `copied` lasts COPIED_MS (2,000) then returns to idle. Never throws. */
export function useCopyToClipboard(): {
  readonly state: CopyState;
  copy(text: string): Promise<void>;
};
export const COPIED_MS = 2_000;
```

## `shared/ui`

```ts
// PageTitle.tsx: non-visual primitive (documented in design-system.md)
export interface PageTitleProps {
  readonly page: string;
}
/** Renders <title>{documentTitle(page)}</title> (React 19 hoists it). The only <title> allowed. */
export function PageTitle(props: PageTitleProps): JSX.Element;

// OfflineBanner.tsx
/** Persistent polite status region; shows the offline strip while `offline` is true. */
export function OfflineBanner(props: { readonly offline: boolean }): JSX.Element;

// NoAccessState.tsx (CHANGE)
export interface NoAccessStateProps {
  // existing: headingLevel, description
  /** Actions under the description (e.g. "Go to the shop", "Go back"). */
  readonly actions?: ReactNode;
}
```

There is a styleguide entry for `OfflineBanner` (offline state) and for `NoAccessState` with
actions. `PageTitle` is listed in the design-system doc without a visual entry.

## `features/demo` (NEW)

```text
features/demo/
├── index.ts         # export { DemoPage }
├── pages.ts         # lazy target: export { DemoPage }
├── DemoPage.tsx     # renders copy + DemoStep list; PageTitle "Demo guide"
├── components/DemoStep.tsx, CopyPromptButton.tsx
├── copy.ts          # DEMO_STEPS (8), DEMO_ACCOUNTS (2), all strings
└── *.test.tsx       # axe, order, gating-independent rendering, copy states, no password text
```

The feature imports only `shared`. It has no query and no store, so it has no key factory (there
is no server state).

## `app`

```ts
// routes.tsx (CHANGE)
export interface RouteOptions {
  readonly loadStyleguide?: (() => Promise<ComponentType>) | undefined;
  /** Loads the demo guide. Pass it only when VITE_DEMO_MODE === 'true'. */
  readonly loadDemo?: (() => Promise<ComponentType>) | undefined;
}
export const demoLoader: () => Promise<ComponentType>; // import('@/features/demo/pages')

// App.tsx (CHANGE)
//   buildRoutes({ loadStyleguide: DEV ? styleguideLoader : undefined,
//                 loadDemo: import.meta.env.VITE_DEMO_MODE === 'true' ? demoLoader : undefined })
//   <QueryClientProvider><AppErrorBoundary><RouterProvider/></AppErrorBoundary></QueryClientProvider>

// AppErrorBoundary.tsx (NEW): class component; fallback RecoveryScreen; nested static fallback;
//   componentDidCatch → reportError('app-boundary', error), logger.error(name only)
// RecoveryScreen.tsx (NEW)
// AppLayout.tsx (CHANGE): BRAND from shared; <OfflineBanner offline={!useOnlineStatus()} />
// pages/NotFoundPage.tsx (CHANGE): PageTitle, copy, "Go back"
// guards/RequireRole.tsx, RouteError.tsx (CHANGE): PageTitle, actions, "Reload the page"
// queryClient.ts (CHANGE): networkMode 'always' for queries and mutations (research R6)
// brand.ts (DELETED)
```

```ts
// vite-env.d.ts (CHANGE)
interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  /** Public build setting: 'true' includes the /demo guide. Default false. */
  readonly VITE_DEMO_MODE?: string;
}
```

## Features (CHANGE, all)

Every `<title>` is replaced by `<PageTitle page=… />` using the names in
[ui.md](ui.md#page-titles). Copy fixes and four-state gaps come from the audit findings. There is
no change to hooks' public contracts unless a finding requires it, and any such change is recorded
in the finding.

## Root and scripts

```text
security-headers.config.ts  NEW  export const SECURITY_HEADERS: Record<string, string>
vite.config.ts              CHANGE  preview.headers = SECURITY_HEADERS
.env.example                CHANGE  VITE_DEMO_MODE=false (with comment)
eslint.config.js            CHANGE  designSyntax += font-[, rgb()/hsl()/oklch(, raw <title>;
                                    applied to src/app/**/*.tsx
scripts/bundle-budget.mjs   CHANGE  report(), toMarkdown(), demoSources(manifest)
scripts/check-bundle-size.mjs CHANGE  table to stdout + $GITHUB_STEP_SUMMARY; demo absence when
                                    flag off; fixture-secret tripwire; --dist/--skip flags for the demo build
lighthouserc.json           CHANGE  URLs /, /cart, /orders, /assistant, /products/SKU-001
playwright.config.ts        CHANGE  projects e2e | demo | sweep; two webServers (4173, 4174)
.github/workflows/ci.yml    CHANGE  e2e blocking; new a11y job
```
