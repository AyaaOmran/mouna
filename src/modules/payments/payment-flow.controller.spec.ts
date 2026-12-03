import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import { PaymentFlowController } from './payment-flow.controller.js';
import { PaymentFlowService } from './payment-flow.service.js';

describe('PaymentFlowController initiation status', () => {
  let app: INestApplication;
  const initiate = vi.fn();

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [PaymentFlowController],
      providers: [{ provide: PaymentFlowService, useValue: { initiate } }],
    }).compile();

    app = module.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      Object.assign(req, { user: { id: 12, role: 'customer' } });
      next();
    });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns HTTP 200 and the same response body for a successful mock payment', async () => {
    const body = {
      transaction: { id: 51, status: 'succeeded' },
      payment_url: null,
      gateway_action: { mock: true },
    };
    initiate.mockResolvedValueOnce({ resumed: false, simulated: true, body });

    const response = await request(app.getHttpServer()).post('/payments')
      .send({ payment_method_id: 4, order_id: 19 })
      .expect(200);

    expect(response.body).toEqual(body);
    expect(initiate).toHaveBeenCalledWith(12, { payment_method_id: 4, order_id: 19 });
  });

  it('keeps HTTP 201 for a newly initiated hosted checkout', async () => {
    const body = {
      transaction: { id: 52, status: 'pending' },
      payment_url: 'https://gateway.example.test/pay/52',
      gateway_action: { payment_url: 'https://gateway.example.test/pay/52' },
    };
    initiate.mockResolvedValueOnce({ resumed: false, simulated: false, body });

    const response = await request(app.getHttpServer()).post('/payments')
      .send({ payment_method_id: 4, order_id: 20 })
      .expect(201);

    expect(response.body).toEqual(body);
  });
});
