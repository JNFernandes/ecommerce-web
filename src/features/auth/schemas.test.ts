import { describe, expect, it } from 'vitest';
import { registerSchema, signInSchema } from './schemas';

function issues(input: unknown): Record<string, string | undefined> {
  const result = signInSchema.safeParse(input);
  if (result.success) return {};
  return Object.fromEntries(result.error.issues.map((i) => [String(i.path[0]), i.message]));
}

describe('signInSchema', () => {
  it('should_trim_a_valid_email', () => {
    const result = signInSchema.parse({ email: '  customer@example.test ', password: 'pw' });
    expect(result.email).toBe('customer@example.test');
  });

  it('should_ask_for_an_email_when_it_is_empty', () => {
    expect(issues({ email: '   ', password: 'pw' }).email).toBe('Enter your email address');
  });

  it('should_ask_for_a_well_formed_email_when_it_is_malformed', () => {
    expect(issues({ email: 'customer@', password: 'pw' }).email).toBe(
      'Enter an email address like name@example.com',
    );
  });

  it('should_ask_for_a_password_when_it_is_empty', () => {
    expect(issues({ email: 'customer@example.test', password: '' }).password).toBe(
      'Enter your password',
    );
  });

  it('should_keep_the_password_exactly_as_typed', () => {
    const result = signInSchema.parse({
      email: 'customer@example.test',
      password: '  fake password 1 ',
    });
    expect(result.password).toBe('  fake password 1 ');
  });

  it('should_accept_a_password_of_only_spaces', () => {
    expect(issues({ email: 'customer@example.test', password: '   ' }).password).toBeUndefined();
  });
});

function registerIssues(input: unknown): Record<string, string | undefined> {
  const result = registerSchema.safeParse(input);
  if (result.success) return {};
  return Object.fromEntries(result.error.issues.map((i) => [String(i.path[0]), i.message]));
}

const validRegister = {
  name: 'Ada Lovelace',
  email: 'customer@example.test',
  password: 'fake password 1',
};

describe('registerSchema', () => {
  it('should_trim_the_name_and_email_and_keep_the_password_as_typed', () => {
    const result = registerSchema.parse({
      name: '  Ada Lovelace ',
      email: ' customer@example.test ',
      password: ' fake password 1 ',
    });
    expect(result).toEqual({
      name: 'Ada Lovelace',
      email: 'customer@example.test',
      password: ' fake password 1 ',
    });
  });

  it('should_ask_for_a_name_when_it_is_blank', () => {
    expect(registerIssues({ ...validRegister, name: '   ' }).name).toBe('Enter your name');
  });

  it('should_accept_a_name_of_100_characters_and_reject_101', () => {
    expect(registerIssues({ ...validRegister, name: 'a'.repeat(100) }).name).toBeUndefined();
    expect(registerIssues({ ...validRegister, name: 'a'.repeat(101) }).name).toBe(
      'Use 100 characters or fewer',
    );
  });

  it('should_validate_the_email_like_sign_in', () => {
    expect(registerIssues({ ...validRegister, email: '' }).email).toBe('Enter your email address');
    expect(registerIssues({ ...validRegister, email: 'customer@' }).email).toBe(
      'Enter an email address like name@example.com',
    );
  });

  it('should_require_a_password_of_10_to_128_characters', () => {
    expect(registerIssues({ ...validRegister, password: 'a'.repeat(9) }).password).toBe(
      'Use at least 10 characters',
    );
    expect(registerIssues({ ...validRegister, password: 'a'.repeat(10) }).password).toBeUndefined();
    expect(
      registerIssues({ ...validRegister, password: 'a'.repeat(128) }).password,
    ).toBeUndefined();
    expect(registerIssues({ ...validRegister, password: 'a'.repeat(129) }).password).toBe(
      'Use 128 characters or fewer',
    );
  });

  it('should_reject_a_password_equal_to_the_email_in_any_case', () => {
    expect(registerIssues({ ...validRegister, password: 'CUSTOMER@Example.test' }).password).toBe(
      "Choose a password that isn't your email",
    );
  });
});
