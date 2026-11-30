/**
 * The single client logger (constitution principle X). Structured, levelled and English only.
 * Fields must never contain tokens, passwords, form values, assistant messages or personal data.
 * Production emits only `warn` and `error`.
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type LogFields = Readonly<Record<string, string | number | boolean | null | undefined>>;

export interface Logger {
  debug(message: string, fields?: LogFields): void;
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
}

export type LogSink = (level: LogLevel, message: string, fields: LogFields) => void;

const ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const consoleSink: LogSink = (level, message, fields) => {
  const write = level === 'error' ? console.error : level === 'warn' ? console.warn : console.info;
  write(`[${level}] ${message}`, fields);
};

/** Builds a logger that drops entries below `minLevel` and hands the rest to `sink`. */
export function createLogger(minLevel: LogLevel, sink: LogSink = consoleSink): Logger {
  const log =
    (level: LogLevel) =>
    (message: string, fields: LogFields = {}) => {
      if (ORDER[level] >= ORDER[minLevel]) sink(level, message, fields);
    };
  return { debug: log('debug'), info: log('info'), warn: log('warn'), error: log('error') };
}

/** Minimum level for the current build: `warn` in production, `debug` otherwise. */
export function defaultLevel(isProduction: boolean): LogLevel {
  return isProduction ? 'warn' : 'debug';
}

export const logger: Logger = createLogger(defaultLevel(import.meta.env.PROD));
