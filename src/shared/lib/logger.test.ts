import { describe, expect, it, vi } from 'vitest';
import { createLogger, defaultLevel, logger } from './logger';

describe('createLogger', () => {
  it('should_forward_entries_at_or_above_the_minimum_level', () => {
    const sink = vi.fn();
    const log = createLogger('warn', sink);
    log.warn('slow response', { route: '/orders' });
    log.error('request failed');
    expect(sink).toHaveBeenCalledTimes(2);
    expect(sink).toHaveBeenNthCalledWith(1, 'warn', 'slow response', { route: '/orders' });
    expect(sink).toHaveBeenNthCalledWith(2, 'error', 'request failed', {});
  });

  it('should_drop_debug_and_info_below_the_minimum_level', () => {
    const sink = vi.fn();
    const log = createLogger('warn', sink);
    log.debug('detail');
    log.info('note');
    expect(sink).not.toHaveBeenCalled();
  });

  it('should_write_to_the_matching_console_method_by_default', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const log = createLogger('debug');
    log.error('e');
    log.warn('w');
    log.info('i');
    log.debug('d');
    expect(error).toHaveBeenCalledWith('[error] e', {});
    expect(warn).toHaveBeenCalledWith('[warn] w', {});
    expect(info).toHaveBeenCalledTimes(2);
  });
});

describe('defaultLevel', () => {
  it('should_emit_only_warn_and_error_in_production', () => {
    expect(defaultLevel(true)).toBe('warn');
    expect(defaultLevel(false)).toBe('debug');
  });

  it('should_export_a_ready_logger', () => {
    expect(typeof logger.error).toBe('function');
  });
});
