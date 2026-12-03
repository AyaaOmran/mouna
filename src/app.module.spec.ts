import { beforeAll, describe, expect, it, vi } from 'vitest';

const config = vi.hoisted(() => ({
  schema: undefined as
    | {
        validate: (value: object) => {
          error?: Error;
          value?: Record<string, unknown>;
        };
      }
    | undefined,
}));

vi.mock('@nestjs/config', () => {
  class ConfigModuleStub {}
  class ConfigServiceStub {}
  return {
    ConfigModule: Object.assign(ConfigModuleStub, {
      forRoot: (options: { validationSchema: typeof config.schema }) => {
        config.schema = options.validationSchema;
        return { module: ConfigModuleStub };
      },
    }),
    ConfigService: ConfigServiceStub,
  };
});

const databaseEnvironment = {
  NODE_ENV: 'production',
  DB_HOST: 'db.example.test',
  DB_PORT: 5432,
  DB_USERNAME: 'monat',
  DB_PASSWORD: 'test-only',
  DB_DATABASE: 'monat',
  DB_SSL: true,
};

describe('AppModule environment validation', () => {
  beforeAll(async () => {
    await import('./app.module.js');
  }, 120_000);

  function validate(overrides: Record<string, unknown> = {}) {
    if (!config.schema)
      throw new Error('AppModule validation schema was not captured');
    return config.schema.validate({
      ...databaseEnvironment,
      JWT_ACCESS_SECRET: 'x'.repeat(32),
      REDIS_URL: 'redis://localhost:6379',
      SMS_PROVIDER: 'console',
      ...overrides,
    });
  }

  it('accepts explicitly configured production local media with HTTPS delivery', () => {
    const result = validate({
      STORAGE_PROVIDER: 'local',
      LOCAL_MEDIA_DIRECTORY: 'D:/monat-media',
      MEDIA_DELIVERY_ORIGIN: 'https://media.example.test/media/',
    });
    expect(result.error).toBeUndefined();
    expect(result.value?.STORAGE_PROVIDER).toBe('local');
  });

  it('rejects production local media when delivery origin is absent, insecure, or local', () => {
    for (const mediaOrigin of [
      undefined,
      'http://media.example.test/media/',
      'https://localhost/media/',
    ]) {
      const result = validate({
        STORAGE_PROVIDER: 'local',
        ...(mediaOrigin ? { MEDIA_DELIVERY_ORIGIN: mediaOrigin } : {}),
      });
      expect(result.error).toBeDefined();
    }
  });

  it('requires an explicit production provider and a bucket and region for S3', () => {
    expect(
      validate({ MEDIA_DELIVERY_ORIGIN: 'https://media.example.test/' }).error,
    ).toBeDefined();
    expect(
      validate({
        STORAGE_PROVIDER: 's3',
        MEDIA_DELIVERY_ORIGIN: 'https://media.example.test/',
      }).error,
    ).toBeDefined();
    expect(
      validate({
        STORAGE_PROVIDER: 's3',
        S3_BUCKET: 'monat-media',
        S3_REGION: 'eu-central-1',
        MEDIA_DELIVERY_ORIGIN: 'https://media.example.test/',
      }).error,
    ).toBeUndefined();
  });

  it('defaults development to local media and localhost delivery', () => {
    const result = validate({
      NODE_ENV: 'development',
      DB_SSL: false,
      STORAGE_PROVIDER: undefined,
      MEDIA_DELIVERY_ORIGIN: undefined,
    });
    expect(result.error).toBeUndefined();
    expect(result.value?.STORAGE_PROVIDER).toBe('local');
    expect(result.value?.MEDIA_DELIVERY_ORIGIN).toBe(
      'http://localhost:3000/media/',
    );
  });
});
