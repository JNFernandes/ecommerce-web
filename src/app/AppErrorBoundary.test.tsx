import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { setErrorReporter, type ErrorReport } from '@/shared/lib/errorReport';
import { logger, type Logger } from '@/shared/lib/logger';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { AppErrorBoundary } from './AppErrorBoundary';

const recovery = vi.hoisted(() => ({ fails: false }));

vi.mock('./RecoveryScreen', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./RecoveryScreen')>();
  return {
    RecoveryScreen: (props: Parameters<typeof actual.RecoveryScreen>[0]) => {
      if (recovery.fails) throw new Error('Fake recovery failure');
      return actual.RecoveryScreen(props);
    },
  };
});

class FakeCrash extends Error {
  override name = 'FakeCrash';
}

function Crash(): never {
  throw new FakeCrash('fake private detail');
}

let reports: ErrorReport[];
let logError: MockInstance<Logger['error']>;
const reload = vi.fn();

beforeEach(() => {
  reports = [];
  setErrorReporter((report) => reports.push(report));
  // React logs caught render errors; keep the test output clean.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  logError = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  setErrorReporter(undefined);
  vi.restoreAllMocks();
  reload.mockReset();
  recovery.fails = false;
});

describe('AppErrorBoundary', () => {
  it('should_render_its_children_while_nothing_throws', () => {
    render(
      <AppErrorBoundary>
        <p>The app</p>
      </AppErrorBoundary>,
    );
    expect(screen.getByText('The app')).toBeInTheDocument();
  });

  it('should_show_the_recovery_screen_when_a_child_throws', async () => {
    const { container } = render(
      <AppErrorBoundary onReload={reload}>
        <Crash />
      </AppErrorBoundary>,
    );
    expect(screen.getByText('Parcel')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Parcel' })).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Something went wrong' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('The app stopped working. Reload the page to start again.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Reloading signs you out, because your session is kept only in this tab.'),
    ).toBeInTheDocument();
    await expectNoA11yViolations(container);
    await userEvent.click(screen.getByRole('button', { name: 'Reload the page' }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('should_report_the_error_name_only_to_the_logger', () => {
    render(
      <AppErrorBoundary>
        <Crash />
      </AppErrorBoundary>,
    );
    expect(reports).toEqual([
      expect.objectContaining({ source: 'app-boundary', name: 'FakeCrash' }),
    ]);
    expect(logError).toHaveBeenCalledWith('app crashed', { name: 'FakeCrash' });
    expect(JSON.stringify(logError.mock.calls)).not.toContain('fake private detail');
  });

  it('should_fall_back_to_a_static_page_when_the_recovery_screen_throws', async () => {
    recovery.fails = true;
    const { container } = render(
      <AppErrorBoundary>
        <Crash />
      </AppErrorBoundary>,
    );
    expect(
      screen.getByRole('heading', { level: 1, name: 'Something went wrong' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Reload the page' })).toHaveAttribute('href', '/');
    await expectNoA11yViolations(container);
  });
});
