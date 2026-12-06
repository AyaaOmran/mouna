import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createValidationPipe } from '../../common/create-validation-pipe.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';
import type { NextFunction, Request, Response } from 'express';

describe('NotificationsController validation (e2e-style)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const service = {
      list: vi.fn().mockResolvedValue({ data: [], meta: { page: 1, limit: 20, total: 0, total_pages: 0 } }),
      markRead: vi.fn(),
    };
    const module = await Test.createTestingModule({
      controllers: [NotificationsController],
      providers: [{ provide: NotificationsService, useValue: service }],
    }).compile();

    app = module.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      Object.assign(req, { user: { id: 11, role: 'customer' } });
      next();
    });
    app.useGlobalPipes(createValidationPipe());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns 422 for page=0', async () => {
    const response = await request(app.getHttpServer()).get('/me/notifications?page=0').expect(422);
    expect(response.body).toHaveProperty('code', 'VALIDATION_ERROR');
  });

  it('returns 422 for limit=101', async () => {
    const response = await request(app.getHttpServer()).get('/me/notifications?limit=101').expect(422);
    expect(response.body).toHaveProperty('code', 'VALIDATION_ERROR');
  });

  it('returns 422 for an invalid notification status', async () => {
    const response = await request(app.getHttpServer())
      .patch('/me/notifications/7')
      .send({ status: 'unread' })
      .expect(422);
    expect(response.body).toHaveProperty('code', 'VALIDATION_ERROR');
  });
});
