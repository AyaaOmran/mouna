import { UnprocessableEntityException, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { createDataSourceOptions } from '../src/database/database.config.js';

const databaseConfigured = process.env.NODE_ENV === 'test'
  && Boolean(process.env.DB_DATABASE?.endsWith('_test'))
  && Boolean(process.env.DB_HOST)
  && Boolean(process.env.DB_USERNAME)
  && process.env.DB_PASSWORD !== undefined;

if (process.env.MONAT_REQUIRE_DB === '1' && !databaseConfigured) {
  throw new Error('App E2E tests require NODE_ENV=test and a configured _test database');
}

(databaseConfigured ? describe : describe.skip)('AppModule (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    vi.stubEnv('PUBLIC_WEB_ORIGIN', 'https://website.example.test');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider('TypeOrmModuleOptions')
      .useValue({ ...createDataSourceOptions(), entities: [], autoLoadEntities: true })
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
      exceptionFactory: () => new UnprocessableEntityException(),
    }));
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
    vi.unstubAllEnvs();
  });

  it('serves the public grandma list through AppModule', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/grandmas').expect(200);
    expect(Array.isArray((response.body as { data: unknown[] }).data)).toBe(true);
  });
});
