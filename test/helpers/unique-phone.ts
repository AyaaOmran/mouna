import { randomInt } from 'node:crypto';

let sequence = 0;

/**
 * Syria E.164 mobile for integration tests: +963{d} plus eight digits.
 * Unique across parallel Vitest files (time, pid, sequence, crypto random).
 */
export function uniqueTestPhone(mobileLeadingDigit = '9'): string {
  sequence += 1;
  const entropy = `${Date.now()}-${process.pid}-${sequence}-${randomInt(0, 0x7fffffff)}`;
  const digits = entropy.replace(/\D/g, '').slice(-8).padStart(8, '0');
  return `+963${mobileLeadingDigit}${digits}`;
}