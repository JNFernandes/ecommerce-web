import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setSessionNavigator } from '@/shared/api/unauthorized';
import { useSession } from '@/shared/store/session';
import { useUiStore } from '@/shared/store/ui';
import { expectNoA11yViolations } from '@/shared/test/axe';
import {
  customerProfileFixture,
  IDENTITY_REQUEST_ID,
  identityError,
  identityHandlers,
  identityUrls,
  tokenFixture,
} from '@/shared/test/handlers/identity';
import { server } from '@/shared/test/server';
import { resetSession } from '@/shared/test/session';
import { SignInPage } from './SignInPage';

const CREDENTIALS = "That email and password don't match. Check them and try again.";
const EMAIL = 'customer@example.test';
const PASSWORD = 'fake password 1';

function Landed() {
  const location = useLocation();
  const { isAuthenticated } = useSession();
  return (
    <p>
      Landed on {location.pathname}
      {location.search}
      {location.hash} {isAuthenticated ? 'signed in' : 'signed out'}
    </p>
  );
}

let loginRequests: unknown[];

function renderSignIn(path = '/sign-in') {
  const router = createMemoryRouter(
    [
      { path: '/sign-in', element: <SignInPage /> },
      { path: '*', element: <Landed /> },
    ],
    { initialEntries: [path] },
  );
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const user = userEvent.setup();
  const result = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...result, user, router };
}

function fields() {
  return {
    email: screen.getByLabelText('Email'),
    password: screen.getByLabelText('Password'),
    submit: screen.getByRole('button', { name: 'Sign in' }),
  };
}

/** Counts login requests, answering with `respond` (the happy path by default). */
function spyLogin(
  respond: () => Response | Promise<Response> = () => HttpResponse.json(tokenFixture),
) {
  server.use(
    http.post(identityUrls.login, async ({ request }) => {
      loginRequests.push(await request.json());
      return respond();
    }),
  );
}

async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>, email = EMAIL) {
  const { email: emailField, password, submit } = fields();
  await user.type(emailField, email);
  await user.type(password, PASSWORD);
  await user.click(submit);
}

beforeEach(() => {
  loginRequests = [];
  setSessionNavigator(() => Promise.resolve());
  server.use(...identityHandlers);
});

afterEach(() => {
  resetSession();
  useUiStore.setState({ signInNotice: null });
});

describe('SignInPage', () => {
  it('should_render_the_sign_in_form_with_title_and_heading', async () => {
    const { container } = renderSignIn();
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(document.title).toBe('Sign in | Parcel');
    const { email, password } = fields();
    expect(email).toHaveAttribute('type', 'email');
    expect(email).toHaveAttribute('autocomplete', 'email');
    expect(password).toHaveAttribute('type', 'password');
    expect(password).toHaveAttribute('autocomplete', 'current-password');
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      '/register',
    );
    await expectNoA11yViolations(container);
  });

  it('should_keep_the_return_path_on_the_create_account_link', () => {
    renderSignIn('/sign-in?returnTo=%2Forders%3Fpage%3D2');
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      '/register?returnTo=%2Forders%3Fpage%3D2',
    );
  });

  it('should_sign_in_and_land_on_the_home_page', async () => {
    spyLogin();
    const { user } = renderSignIn();
    await fillAndSubmit(user);
    expect(await screen.findByText('Landed on / signed in')).toBeInTheDocument();
    expect(loginRequests).toEqual([{ email: EMAIL, password: PASSWORD }]);
  });

  it('should_sign_in_and_land_on_a_valid_return_path', async () => {
    const { user } = renderSignIn('/sign-in?returnTo=%2Forders%3Fpage%3D2%23top');
    await fillAndSubmit(user);
    expect(await screen.findByText('Landed on /orders?page=2#top signed in')).toBeInTheDocument();
  });

  it('should_land_home_when_the_return_path_is_not_safe', async () => {
    const { user } = renderSignIn('/sign-in?returnTo=https%3A%2F%2Fevil.example');
    await fillAndSubmit(user);
    expect(await screen.findByText('Landed on / signed in')).toBeInTheDocument();
  });

  it.each([
    ['a wrong password', EMAIL],
    ['an unknown email', 'nobody@example.test'],
  ])('should_show_the_credential_message_for_%s', async (_label, email) => {
    server.use(identityError('login', 401));
    const { user, container } = renderSignIn();
    await fillAndSubmit(user, email);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(CREDENTIALS);
    expect(alert).toHaveFocus();
    expect(fields().email).toHaveValue(email);
    expect(fields().password).toHaveValue('');
    expect(fields().submit).toBeEnabled();
    expect(screen.queryByText(/Landed on/)).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it.each([
    ['network', identityError('login', 'network'), "We couldn't reach the service."],
    ['500', identityError('login', 500), 'Something went wrong on our side.'],
    ['429', identityError('login', 429), 'Too many attempts. Wait a minute and try again.'],
    ['a failed profile check', identityError('me', 500), 'Something went wrong on our side.'],
  ])('should_show_the_%s_message', async (_label, handler, copy) => {
    server.use(handler);
    const { user } = renderSignIn();
    await fillAndSubmit(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(copy);
    expect(fields().submit).toBeEnabled();
  });

  it('should_quote_the_reference_of_a_service_failure_but_not_of_wrong_details', async () => {
    server.use(identityError('login', 500));
    const { user } = renderSignIn();
    await fillAndSubmit(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(`Reference: ${IDENTITY_REQUEST_ID}`);
    server.use(identityError('login', 401));
    // The email is kept after a failure; only the password is typed again.
    await user.type(fields().password, PASSWORD);
    await user.click(fields().submit);
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(CREDENTIALS);
    });
    expect(screen.getByRole('alert')).not.toHaveTextContent('Reference');
  });

  it('should_send_nothing_and_focus_the_first_invalid_field_when_empty', async () => {
    spyLogin();
    const { user } = renderSignIn();
    await user.click(fields().submit);
    expect(await screen.findByText('Enter your email address')).toBeInTheDocument();
    expect(screen.getByText('Enter your password')).toBeInTheDocument();
    expect(fields().email).toHaveFocus();
    expect(fields().email).toHaveAttribute('aria-invalid', 'true');
    expect(loginRequests).toEqual([]);
  });

  it('should_send_nothing_and_focus_the_email_when_it_is_malformed', async () => {
    spyLogin();
    const { user } = renderSignIn();
    await user.type(fields().email, 'customer@');
    await user.type(fields().password, PASSWORD);
    await user.click(fields().submit);
    expect(
      await screen.findByText('Enter an email address like name@example.com'),
    ).toBeInTheDocument();
    expect(fields().email).toHaveFocus();
    expect(loginRequests).toEqual([]);
  });

  it('should_validate_on_blur_and_not_on_each_keystroke', async () => {
    const { user } = renderSignIn();
    await user.type(fields().email, 'customer@');
    expect(screen.queryByText('Enter an email address like name@example.com')).toBeNull();
    await user.tab();
    expect(
      await screen.findByText('Enter an email address like name@example.com'),
    ).toBeInTheDocument();
    await user.click(fields().email);
    await user.type(fields().email, 'example.test');
    expect(screen.getByText('Enter an email address like name@example.com')).toBeInTheDocument();
    await user.tab();
    expect(screen.queryByText('Enter an email address like name@example.com')).toBeNull();
  });

  it('should_disable_the_button_while_signing_in_and_send_one_request', async () => {
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    spyLogin(async () => {
      await released;
      return HttpResponse.json(tokenFixture);
    });
    const { user } = renderSignIn();
    await user.type(fields().email, EMAIL);
    await user.type(fields().password, PASSWORD);
    await user.dblClick(fields().submit);
    const pending = await screen.findByRole('button', { name: 'Signing in…' });
    expect(pending).toBeDisabled();
    await user.type(screen.getByLabelText('Password'), '{Enter}');
    release();
    expect(await screen.findByText('Landed on / signed in')).toBeInTheDocument();
    expect(loginRequests).toHaveLength(1);
  });

  it('should_sign_in_when_the_profile_has_an_unknown_role', async () => {
    server.use(
      http.get(identityUrls.me, () =>
        HttpResponse.json({ ...customerProfileFixture, roles: ['CUSTOMER', 'AUDITOR'] }),
      ),
    );
    const { user } = renderSignIn();
    await fillAndSubmit(user);
    expect(await screen.findByText('Landed on / signed in')).toBeInTheDocument();
  });

  it('should_show_the_session_ended_notice_once_without_taking_focus', async () => {
    useUiStore.getState().setSignInNotice({ kind: 'sessionEnded' });
    const { container, unmount } = renderSignIn();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Your session ended. Sign in to continue.',
    );
    expect(screen.getByRole('status')).not.toHaveFocus();
    expect(fields().email).toHaveValue('');
    await expectNoA11yViolations(container);
    unmount();
    renderSignIn();
    expect(screen.queryByText('Your session ended. Sign in to continue.')).not.toBeInTheDocument();
  });
});
