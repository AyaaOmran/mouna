import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../project/src/app.module.js';
import { HttpExceptionFilter } from '../../project/src/common/filters/http-exception.filter.js';
import { createValidationPipe } from '../../project/src/common/create-validation-pipe.js';
import { SMS_SENDER } from '../../project/src/modules/identity/auth/sms-sender.provider.js';
// Requires: NODE_ENV=test, DB_DATABASE ending _test (migrated), Redis running, SMS_PROVIDER=console.
// Mirror main.ts bootstrap below (prefix, pipe, filter) if it differs.
const PW = 'Passw0rd!';
const NEW_PW = 'NewPassw0rd!';

let app: INestApplication;
let ds: DataSource;
let lastCode = '';
const phones: string[] = [];

const api = () => request(app.getHttpServer());
const newPhone = () => {
  const p = `+9639${Math.floor(10000000 + Math.random() * 89999999)}`;
  phones.push(p);
  return p;
};

async function signup(phone: string) {
  lastCode = '';
  await api()
    .post('/api/v1/auth/register')
    .send({ first_name: 'Test', last_name: 'User', phone, password: PW, confirm_password: PW, accept_terms: true })
    .expect(202);
  const res = await api().post('/api/v1/auth/register/verify-otp').send({ phone, code: lastCode }).expect(201);
  return res.body as { access_token: string; refresh_token: string; user: Record<string, unknown> };
}

const login = (phone: string, password = PW) => api().post('/api/v1/auth/login').send({ phone, password });
const refresh = (refresh_token: string) => api().post('/api/v1/auth/refresh').send({ refresh_token });
const logout = (access: string, refresh_token: string) =>
  api().post('/api/v1/auth/logout')
    .set('Authorization', 'Bearer ' + access)
    .send({ refresh_token });

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(SMS_SENDER)
    .useValue({
      sendOtp: async (_phone: string, message: string) => {
        const match = message.match(/(?<!\d)(\d{6})(?!\d)/);
        if (match) lastCode = match[1];
        return { delivery_mode: 'mock' as const };
      },
    })
    .compile();
  app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new HttpExceptionFilter());
  await app.init();
  ds = app.get(DataSource);
});

afterAll(async () => {
  if (ds?.isInitialized && phones.length) {
    await ds.query(`DELETE FROM otp_challenges WHERE phone = ANY($1)`, [phones]);
    await ds.query(`DELETE FROM users WHERE phone = ANY($1)`, [phones]);
  }
  await app?.close();
});

describe('register + verify-otp', () => {
  it('registers, verifies, returns tokens without password_hash', async () => {
    const body = await signup(newPhone());
    expect(body.access_token).toBeTruthy();
    expect(body.refresh_token).toBeTruthy();
    expect(JSON.stringify(body)).not.toMatch(/password_hash|token_hash|code_hash/);
    expect(body.user.role).toBe('customer');
  });

  it('rejects an already registered phone (409)', async () => {
    const phone = newPhone();
    await signup(phone);
    await api()
      .post('/api/v1/auth/register')
      .send({ first_name: 'T', last_name: 'U', phone, password: PW, confirm_password: PW, accept_terms: true })
      .expect(409);
  });

  it('rejects password mismatch, missing terms and unknown fields (422)', async () => {
    const base = { first_name: 'T', last_name: 'U', phone: newPhone(), password: PW, confirm_password: PW, accept_terms: true };
    await api().post('/api/v1/auth/register').send({ ...base, confirm_password: 'Other1234' }).expect(422);
    await api().post('/api/v1/auth/register').send({ ...base, accept_terms: false }).expect(422);
    await api().post('/api/v1/auth/register').send({ ...base, role: 'admin' }).expect(422);
  });

  it('rejects a wrong code (400 INVALID_OTP), a malformed code (422) and an unknown phone', async () => {
    const phone = newPhone();
    await api().post('/api/v1/auth/register').send({ first_name: 'T', last_name: 'U', phone, password: PW, confirm_password: PW, accept_terms: true }).expect(202);
    const wrong = lastCode === '000000' ? '111111' : '000000';
    const res = await api().post('/api/v1/auth/register/verify-otp').send({ phone, code: wrong }).expect(400);
    expect(res.body.error.code).toBe('INVALID_OTP');
    await api().post('/api/v1/auth/register/verify-otp').send({ phone, code: '12' }).expect(422);
    await api().post('/api/v1/auth/register/verify-otp').send({ phone: newPhone(), code: '123456' }).expect(400);
  });

  it('counts three wrong codes and caps phone OTP attempts at five', async () => {
    const phone = newPhone();
    await api().post('/api/v1/auth/register').send({ first_name: 'T', last_name: 'U', phone, password: PW, confirm_password: PW, accept_terms: true }).expect(202);

    for (let i = 0; i < 3; i++) {
      const wrong = lastCode === '000000' ? '111111' : '000000';
      const res = await api().post('/api/v1/auth/register/verify-otp').send({ phone, code: wrong }).expect(400);
      expect(res.body.error.code).toBe('INVALID_OTP');
    }

    const rows = await ds.query<{ attempt_count: number }[]>(`SELECT attempt_count FROM otp_challenges WHERE phone = $1 AND consumed_at IS NULL ORDER BY created_at DESC LIMIT 1`, [phone]);
    expect(rows[0].attempt_count).toBe(3);
    expect(rows[0].attempt_count).toBeLessThanOrEqual(5);
  });

  it('rejects an expired code', async () => {
    const phone = newPhone();
    await api().post('/api/v1/auth/register').send({ first_name: 'T', last_name: 'U', phone, password: PW, confirm_password: PW, accept_terms: true }).expect(202);
    await ds.query(`UPDATE otp_challenges SET expires_at = now() - interval '1 minute' WHERE phone = $1`, [phone]);
    await api().post('/api/v1/auth/register/verify-otp').send({ phone, code: lastCode }).expect(400);
  });

  it('rejects the correct code after 5 attempts', async () => {
    const phone = newPhone();
    await api().post('/api/v1/auth/register').send({ first_name: 'T', last_name: 'U', phone, password: PW, confirm_password: PW, accept_terms: true }).expect(202);
    await ds.query(`UPDATE otp_challenges SET attempt_count = 5 WHERE phone = $1`, [phone]);
    await api().post('/api/v1/auth/register/verify-otp').send({ phone, code: lastCode }).expect(400);
  });

  it('does not create the user twice with the same code (single use)', async () => {
    const phone = newPhone();
    await signup(phone);
    await api().post('/api/v1/auth/register/verify-otp').send({ phone, code: lastCode }).expect(400);
  });
});

describe('login', () => {
  it('logs in, and gives the same 401 for wrong password and unknown phone', async () => {
    const phone = newPhone();
    await signup(phone);
    const ok = await login(phone).expect(200);
    expect(ok.body.token_type).toBe('Bearer');
    const badPw = await login(phone, 'WrongPass1').expect(401);
    const unknown = await login(newPhone()).expect(401);
    expect(badPw.body.error.message).toBe(unknown.body.error.message);
  });

  it('refuses a disabled account (403)', async () => {
    const phone = newPhone();
    await signup(phone);
    await ds.query(`UPDATE users SET status = 'disabled' WHERE phone = $1`, [phone]);
    await login(phone).expect(403);
  });
});

describe('refresh', () => {
  it('allows just-rotated reuse within the grace window', async () => {
    const phone = newPhone();
    await signup(phone);
    const rt1 = (await login(phone).expect(200)).body.refresh_token;
    const rt2 = (await refresh(rt1).expect(200)).body.refresh_token;
    expect(rt2).not.toBe(rt1);
    const rt3 = (await refresh(rt1).expect(200)).body.refresh_token;
    expect(rt3).toBeTruthy();
    expect(rt3).not.toBe(rt2);
  });

  it('rejects an explicitly logged-out refresh token immediately', async () => {
    const phone = newPhone();
    const session = await signup(phone);
    await logout(session.access_token, session.refresh_token).expect(204);
    await refresh(session.refresh_token).expect(401);
  });

  it('rejects reuse after grace and revokes only that refresh-token chain', async () => {
    const phone = newPhone();
    await signup(phone);
    const rt1 = (await login(phone).expect(200)).body.refresh_token;
    const rt2 = (await refresh(rt1).expect(200)).body.refresh_token;
    const independent = (await login(phone).expect(200)).body.refresh_token;

    await ds.query(`UPDATE refresh_tokens
      SET revoked_at = now() - interval '61 seconds'
      WHERE id = (
        SELECT id FROM refresh_tokens
        WHERE user_id = (SELECT id FROM users WHERE phone = $1)
          AND replaced_by_id IS NOT NULL
          AND revoked_at IS NOT NULL
        ORDER BY created_at ASC LIMIT 1
      )`, [phone]);

    await refresh(rt1).expect(401);
    await refresh(rt2).expect(401);
    await refresh(independent).expect(200);
  });

  it('rejects unknown, expired and disabled-user tokens', async () => {
    await refresh('not-a-real-token').expect(401);
    const phone = newPhone();
    await signup(phone);
    const rt = (await login(phone).expect(200)).body.refresh_token;
    await ds.query(`UPDATE refresh_tokens SET expires_at = now() - interval '1 minute' WHERE user_id = (SELECT id FROM users WHERE phone = $1)`, [phone]);
    await refresh(rt).expect(401);
    const rt2 = (await login(phone).expect(200)).body.refresh_token;
    await ds.query(`UPDATE users SET status = 'disabled' WHERE phone = $1`, [phone]);
    await refresh(rt2).expect(401);
  });
});

describe('logout + guard', () => {
  it('requires a valid access token', async () => {
    await api().post('/api/v1/auth/logout').send({ refresh_token: 'abc' }).expect(401);
    await api().post('/api/v1/auth/logout').set('Authorization', 'Bearer abc.def.ghi').send({ refresh_token: 'abc' }).expect(401);
  });

  it('revokes the session, and always returns 204 for unknown tokens', async () => {
    const phone = newPhone();
    const s = await signup(phone);
    await logout(s.access_token, 'unknown-token').expect(204);
    await logout(s.access_token, s.refresh_token).expect(204);
    await refresh(s.refresh_token).expect(401);
  });

  it("does not revoke another user's refresh token", async () => {
    const a = await signup(newPhone());
    const b = await signup(newPhone());
    await logout(a.access_token, b.refresh_token).expect(204);
    await refresh(b.refresh_token).expect(200);
  });

  it('rejects an access token of a disabled user (401)', async () => {
    const phone = newPhone();
    const s = await signup(phone);
    await ds.query(`UPDATE users SET status = 'disabled' WHERE phone = $1`, [phone]);
    await logout(s.access_token, s.refresh_token).expect(401);
  });
});

describe('password reset', () => {
  it('returns the same 202 shape for registered and unknown phones', async () => {
    const phone = newPhone();
    await signup(phone);
    const known = await api().post('/api/v1/auth/password/forgot').send({ phone }).expect(202);
    const unknown = await api().post('/api/v1/auth/password/forgot').send({ phone: newPhone() }).expect(202);
    expect(Object.keys(known.body).sort()).toEqual(Object.keys(unknown.body).sort());
  });

  it('full flow: forgot, verify, reset, old password and old sessions die', async () => {
    const phone = newPhone();
    const s = await signup(phone);
    lastCode = '';
    await api().post('/api/v1/auth/password/forgot').send({ phone }).expect(202);
    const v = await api().post('/api/v1/auth/password/verify-otp').send({ phone, code: lastCode }).expect(200);
    const token = v.body.reset_token as string;
    expect(token).toBeTruthy();
    await api().post('/api/v1/auth/password/reset').send({ reset_token: token, password: NEW_PW, confirm_password: NEW_PW }).expect(204);
    await login(phone, NEW_PW).expect(200);
    await login(phone, PW).expect(401);
    await refresh(s.refresh_token).expect(401);
    await api().post('/api/v1/auth/password/reset').send({ reset_token: token, password: NEW_PW, confirm_password: NEW_PW }).expect(400);
  });

  it('rejects a wrong reset code, an invalid token and mismatched passwords', async () => {
    const phone = newPhone();
    await signup(phone);
    await api().post('/api/v1/auth/password/forgot').send({ phone }).expect(202);
    const wrong = lastCode === '000000' ? '111111' : '000000';
    await api().post('/api/v1/auth/password/verify-otp').send({ phone, code: wrong }).expect(400);
    await api().post('/api/v1/auth/password/reset').send({ reset_token: 'bogus', password: NEW_PW, confirm_password: NEW_PW }).expect(400);
    await api().post('/api/v1/auth/password/reset').send({ reset_token: 'bogus', password: NEW_PW, confirm_password: 'Different1' }).expect(422);
  });
});

describe('throttling (run with AUTH_E2E_THROTTLE=1)', () => {
  it.runIf(process.env.AUTH_E2E_THROTTLE === '1')('returns 429 on the 6th login attempt', async () => {
    const phone = newPhone();
    for (let i = 0; i < 5; i++) await login(phone, 'WrongPass1').expect(401);
    await login(phone, 'WrongPass1').expect(429);
  });
});