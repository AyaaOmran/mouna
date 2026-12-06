import { describe, expect, it } from 'vitest';
import { PasswordService } from './password.service.js';

describe('PasswordService', () => {
  const service = new PasswordService();

  it('hashes passwords with Argon2id and verifies the correct password', async () => {
    const hash = await service.hash('StrongPassword123');

    expect(hash).toMatch(/^\$argon2id\$/);
    await expect(service.verify(hash, 'StrongPassword123')).resolves.toBe(true);
  });

  it('rejects an incorrect password', async () => {
    const hash = await service.hash('StrongPassword123');

    await expect(service.verify(hash, 'WrongPassword123')).resolves.toBe(false);
  });
});
