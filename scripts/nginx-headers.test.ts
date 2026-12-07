import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SECURITY_HEADERS } from '../security-headers.config.ts';

/** The `add_header` lines of the image's nginx include (Vitest runs from the project root). */
const ADD_HEADER_LINES = readFileSync(resolve('docker/security-headers.conf'), 'utf8')
  .split(/\r?\n/)
  .filter((line) => line.startsWith('add_header'));

describe('docker/security-headers.conf', () => {
  it('should_send_exactly_the_headers_of_security_headers_config', () => {
    const headers: Record<string, string> = {};
    for (const line of ADD_HEADER_LINES) {
      const [, name, value] = /^add_header\s+(\S+)\s+"([^"]*)"/.exec(line) ?? [];
      if (name !== undefined && value !== undefined) headers[name] = value;
    }
    expect(headers).toEqual(SECURITY_HEADERS);
  });

  it('should_mark_every_header_always_so_errors_carry_it_too', () => {
    expect(ADD_HEADER_LINES).toHaveLength(Object.keys(SECURITY_HEADERS).length);
    for (const line of ADD_HEADER_LINES) expect(line).toMatch(/ always;$/);
  });
});
