import { afterEach, describe, expect, it, vi } from 'vitest';
import { reportError, setErrorReporter } from './errorReport';

afterEach(() => {
  setErrorReporter(undefined);
});

describe('reportError', () => {
  it('should_do_nothing_by_default', () => {
    expect(() => {
      reportError('test', new Error('boom'));
    }).not.toThrow();
  });

  it('should_send_only_the_error_name_message_source_and_request_id', () => {
    const reporter = vi.fn();
    setErrorReporter(reporter);
    reportError('route-boundary', new TypeError('bad value'), 'req-1');
    expect(reporter).toHaveBeenCalledWith({
      source: 'route-boundary',
      name: 'TypeError',
      message: 'bad value',
      requestId: 'req-1',
    });
  });

  it('should_not_forward_the_content_of_a_non_error_value', () => {
    const reporter = vi.fn();
    setErrorReporter(reporter);
    reportError('test', { password: 'not-a-real-secret' });
    expect(reporter).toHaveBeenCalledWith({
      source: 'test',
      name: 'NonError',
      message: 'A non-error value was thrown',
      requestId: undefined,
    });
  });
});
