import { Component, type ReactNode } from 'react';
import { reportError } from '@/shared/lib/errorReport';
import { logger } from '@/shared/lib/logger';
import { RecoveryScreen } from './RecoveryScreen';

interface BoundaryProps {
  readonly children: ReactNode;
  /** What to show once a child has thrown. */
  readonly fallback: ReactNode;
  /** Called once per caught error. */
  readonly onError?: (error: unknown) => void;
}

interface BoundaryState {
  readonly failed: boolean;
}

/** A plain error boundary: `fallback` replaces `children` once they throw. */
class Boundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    this.props.onError?.(error);
  }

  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** The last resort when even the recovery screen fails: no primitives, no router. */
function StaticFallback() {
  return (
    <main>
      <h1>Something went wrong</h1>
      <a href="/">Reload the page</a>
    </main>
  );
}

function reloadPage(): void {
  window.location.reload();
}

function report(error: unknown): void {
  logger.error('app crashed', { name: error instanceof Error ? error.name : 'NonError' });
  reportError('app-boundary', error);
}

export interface AppErrorBoundaryProps {
  readonly children: ReactNode;
  /** Reloads the app; `window.location.reload` by default. */
  readonly onReload?: () => void;
}

/**
 * The global error boundary above the router (specs/008 research R7). Route errors stay with each
 * route's own boundary; this catches what escapes them and shows `RecoveryScreen`, itself wrapped
 * in a boundary whose fallback is a static page. Only the error name is logged; the report keeps
 * name and message, never personal data (principle X).
 */
export function AppErrorBoundary({ children, onReload = reloadPage }: AppErrorBoundaryProps) {
  return (
    <Boundary
      onError={report}
      fallback={
        <Boundary fallback={<StaticFallback />}>
          <RecoveryScreen onReload={onReload} />
        </Boundary>
      }
    >
      {children}
    </Boundary>
  );
}
