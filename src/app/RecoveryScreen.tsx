import { BRAND } from '@/shared/lib/brand';
import { Button } from '@/shared/ui/Button';
import { PageTitle } from '@/shared/ui/PageTitle';

export interface RecoveryScreenProps {
  /** Reloads the app ("Reload the page"). */
  readonly onReload: () => void;
}

/**
 * What the app shows when it stopped working outside any route (specs/008 contracts/ui.md
 * § Recovery screen): the wordmark (not a link, the router may be what failed), what happened,
 * that reloading signs out, and one way out.
 */
export function RecoveryScreen({ onReload }: RecoveryScreenProps) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-prose flex-col gap-6 px-6 py-8">
      <PageTitle page="Something went wrong" />
      <p className="text-xl font-bold tracking-tight text-ink">{BRAND}</p>
      <main className="flex flex-col items-start gap-4">
        <h1 className="text-2xl font-semibold text-ink">Something went wrong</h1>
        <p className="text-base text-ink">
          The app stopped working. Reload the page to start again.
        </p>
        <p className="text-base text-ink-soft">
          Reloading signs you out, because your session is kept only in this tab.
        </p>
        <Button onClick={onReload}>Reload the page</Button>
      </main>
    </div>
  );
}
