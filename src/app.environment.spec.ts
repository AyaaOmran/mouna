import { describe, expect, it } from 'vitest';
import { environmentSchema } from './config/environment.schema.js';

function productionEnvironment(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    NODE_ENV: 'production',
    DB_HOST: 'localhost',
    DB_PORT: 5432,
    DB_USERNAME: 'mouna',
    DB_PASSWORD: 'password',
    DB_DATABASE: 'mouna_prod',
    DB_SSL: true,
    DB_SSL_REJECT_UNAUTHORIZED: true,
    JWT_ACCESS_SECRET: 'a'.repeat(32),
    REDIS_URL: 'redis://localhost:6379',
    SMS_PROVIDER: 'ultramsg',
    SMS_FALLBACK: '',
    OTP_DEMO_CODE: '',
    SMS_TIMEOUT_MS: 3000,
    PAYMENT_PROVIDER: 'unconfigured',
    ULTRAMSG_TOKEN: 'ultramsg-token',
    STORAGE_PROVIDER: 's3',
    LOCAL_MEDIA_DIRECTORY: 'var/media',
    MEDIA_DELIVERY_ORIGIN: 'https://cdn.example.com/media/',
    S3_BUCKET: 'mouna-media',
    S3_REGION: 'eu-west-1',
    ...overrides,
  };
}

describe('production environment SMS safety', () => {
  it.each(['staging', 'production'])('accepts mock payment mode in %s when explicitly configured', (nodeEnv) => {
    const { error } = environmentSchema.validate(productionEnvironment({
      NODE_ENV: nodeEnv,
      PAYMENT_PROVIDER: 'mock',
      MOCK_PAYMENT_SECRET: 'a'.repeat(32),
    }));
    expect(error).toBeUndefined();
  });

  it('rejects SMS_PROVIDER=mock', () => {
    const { error } = environmentSchema.validate(productionEnvironment({ SMS_PROVIDER: 'mock' }));
    expect(error).toBeDefined();
  });

  it('rejects SMS_FALLBACK=mock', () => {
    const { error } = environmentSchema.validate(productionEnvironment({ SMS_FALLBACK: 'mock' }));
    expect(error).toBeDefined();
  });

  it('rejects OTP_DEMO_CODE set', () => {
    const { error } = environmentSchema.validate(productionEnvironment({ OTP_DEMO_CODE: '123456' }));
    expect(error).toBeDefined();
  });
});
