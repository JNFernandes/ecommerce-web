/**
 * Pluggable error-report hook (constitution principle X). A no-op by default; replaced only by an
 * ADR-approved backend through `setErrorReporter`. Reports carry an error name, a fixed English
 * message, where it happened and an optional request id: never tokens, form values, assistant
 * messages or personal data.
 */
export interface ErrorReport {
  /** Where the error was caught, e.g. `route-boundary` or `api.validation`. */
  readonly source: string;
  readonly name: string;
  readonly message: string;
  readonly requestId?: string | undefined;
}

export type ErrorReporter = (report: ErrorReport) => void;

const noop: ErrorReporter = () => undefined;
let reporter: ErrorReporter = noop;

/** Installs the reporter; `undefined` restores the default no-op. */
export function setErrorReporter(next: ErrorReporter | undefined): void {
  reporter = next ?? noop;
}

/** Reports an unknown thrown value, keeping only its name and message. */
export function reportError(source: string, error: unknown, requestId?: string): void {
  const name = error instanceof Error ? error.name : 'NonError';
  const message = error instanceof Error ? error.message : 'A non-error value was thrown';
  reporter({ source, name, message, requestId });
}
