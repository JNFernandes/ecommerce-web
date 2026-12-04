import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useSession } from '@/shared/store/session';
import { useUiStore } from '@/shared/store/ui';
import { expectNoA11yViolations } from '@/shared/test/axe';
import {
  identityError,
  identityHandlers,
  identityUrls,
  registeredFixture,
} from '@/shared/test/handlers/identity';
import { server } from '@/shared/test/server';
import { resetSession } from '@/shared/test/session';
import { RegisterPage } from './RegisterPage';
import { SignInPage } from './SignInPage';

const NAME = 'Ada Lovelace';
const EMAIL = 'customer@example.test';
const PASSWORD = 'fake password 1';

function Landed() {
  const { pathname, search, hash } = useLocation();
  const { isAuthenticated } = useSession();
  return (
    <p>
      Landed on {pathname}
      {search}
      {hash} {isAuthenticated ? 'signed in' : 'signed out'}
    </p>
  );
}

let registerRequests: unknown[];

function renderRegister(path = '/register') {
  const router = createMemoryRouter(
    [
      { path: '/register', element: <RegisterPage /> },
      { path: '/sign-in', element: <SignInPage /> },
      { path: '*', element: <Landed /> },
    ],
    { initialEntries: [path] },
  );
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const user = userEvent.setup();
  const view = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...view, user, router };
}

function fields() {
  return {
    name: screen.getByLabelText('Name'),
    email: screen.getByLabelText('Email'),
    password: screen.getByLabelText(/^Password/),
    submit: screen.getByRole('button', { name: 'Create account' }),
  };
}

async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>) {
  const { name, email, password, submit } = fields();
  await user.type(name, NAME);
  await user.type(email, EMAIL);
  await user.type(password, PASSWORD);
  await user.click(submit);
}

function spyRegister(
  respond: () => Response | Promise<Response> = () =>
    HttpResponse.json(registeredFixture, { status: 201 }),
) {
  server.use(
    http.post(identityUrls.register, async ({ request }) => {
      registerRequests.push(await request.json());
      return respond();
    }),
  );
}

beforeEach(() => {
  registerRequests = [];
  server.use(...identityHandlers);
});

afterEach(() => {
  resetSession();
  useUiStore.setState({ signInNotice: null });
});

describe('RegisterPage', () => {
  it('should_render_the_register_form_with_title_and_heading', async () => {
    const { container } = renderRegister();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Create an account' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Create an account | Parcel');
    const { name, email, password } = fields();
    expect(name).toHaveAttribute('autocomplete', 'name');
    expect(email).toHaveAttribute('type', 'email');
    expect(email).toHaveAttribute('autocomplete', 'email');
    expect(password).toHaveAttribute('type', 'password');
    expect(password).toHaveAttribute('autocomplete', 'new-password');
    expect(password).toHaveAccessibleDescription(/At least 10 characters\./);
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in');
    await expectNoA11yViolations(container);
  });

  it('should_keep_the_return_path_on_the_sign_in_link', () => {
    renderRegister('/register?returnTo=%2Fcart');
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/sign-in?returnTo=%2Fcart',
    );
  });

  it('should_create_the_account_sign_in_and_land_on_the_home_page', async () => {
    spyRegister();
    const { user } = renderRegister();
    await fillAndSubmit(user);
    expect(await screen.findByText('Landed on / signed in')).toBeInTheDocument();
    expect(registerRequests).toEqual([{ email: EMAIL, name: NAME, password: PASSWORD }]);
  });

  it('should_land_on_a_valid_return_path', async () => {
    const { user } = renderRegister('/register?returnTo=%2Fcart%3Fstep%3D2');
    await fillAndSubmit(user);
    expect(await screen.findByText('Landed on /cart?step=2 signed in')).toBeInTheDocument();
  });

  it('should_send_nothing_and_focus_the_first_invalid_field', async () => {
    spyRegister();
    const { user } = renderRegister();
    await user.type(fields().email, EMAIL);
    await user.type(fields().password, 'short');
    await user.click(fields().submit);
    expect(await screen.findByText('Enter your name')).toBeInTheDocument();
    expect(screen.getByText('Use at least 10 characters')).toBeInTheDocument();
    expect(fields().name).toHaveFocus();
    expect(registerRequests).toEqual([]);
  });

  it('should_offer_sign_in_when_an_account_may_already_exist', async () => {
    server.use(identityError('register', 409));
    const { user, container } = renderRegister('/register?returnTo=%2Fcart');
    await fillAndSubmit(user);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('An account may already exist for this email.');
    expect(alert).toHaveTextContent('Or use another email.');
    expect(alert).toHaveFocus();
    const links = screen.getAllByRole('link', { name: 'Sign in' });
    for (const link of links) expect(link).toHaveAttribute('href', '/sign-in?returnTo=%2Fcart');
    expect(links).toHaveLength(2);
    expect(fields().submit).toBeEnabled();
    await expectNoA11yViolations(container);
  });

  it.each([
    ['400', identityError('register', 400), 'Check the details and try again.'],
    ['network', identityError('register', 'network'), "We couldn't reach the service."],
    ['429', identityError('register', 429), 'Too many attempts. Wait a minute and try again.'],
  ])('should_show_the_%s_message', async (_label, handler, copy) => {
    server.use(handler);
    const { user } = renderRegister();
    await fillAndSubmit(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(copy);
  });

  it('should_hand_off_to_sign_in_when_the_account_is_ready_but_sign_in_fails', async () => {
    server.use(identityError('login', 500));
    const { user, router } = renderRegister('/register?returnTo=%2Fcart');
    await fillAndSubmit(user);
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    const { pathname, search } = router.state.location;
    expect(`${pathname}${search}`).toBe('/sign-in?returnTo=%2Fcart');
    expect(screen.getByRole('status')).toHaveTextContent(
      'Your account is ready. Sign in to continue.',
    );
    expect(screen.getByLabelText('Email')).toHaveValue(EMAIL);
    expect(screen.getByLabelText('Password')).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('should_disable_the_button_while_creating_and_send_one_request', async () => {
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    spyRegister(async () => {
      await released;
      return HttpResponse.json(registeredFixture, { status: 201 });
    });
    const { user } = renderRegister();
    await user.type(fields().name, NAME);
    await user.type(fields().email, EMAIL);
    await user.type(fields().password, PASSWORD);
    await user.dblClick(fields().submit);
    const pending = await screen.findByRole('button', { name: 'Creating account…' });
    expect(pending).toBeDisabled();
    release();
    expect(await screen.findByText('Landed on / signed in')).toBeInTheDocument();
    expect(registerRequests).toHaveLength(1);
  });
});
