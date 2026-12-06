import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { MockPaymentGateway } from './mock-payment-gateway.js';
import { PaymentGateway, UnconfiguredPaymentGateway } from './payment-gateway.js';
import { PaymentGatewayModule } from './payment-gateway.module.js';

const secret = '0123456789abcdef0123456789abcdef';

async function createPaymentsModule(settings: Record<string, string | undefined>) {
  const config = {
    get: (key: string) => settings[key],
    getOrThrow: (key: string) => {
      const value = settings[key];
      if (value === undefined) throw new Error(`Missing config ${key}`);
      return value;
    },
  };
  const module = await Test.createTestingModule({ imports: [PaymentGatewayModule] })
    .overrideProvider(ConfigService).useValue(config)
    .compile();
  return { module };
}

function signature(body: Buffer, signingSecret = secret): string {
  return createHmac('sha256', signingSecret).update(body).digest('hex');
}

describe('PaymentsModule mock gateway safeguards', () => {
  it('keeps the unconfigured provider as the default when mock mode is not selected', async () => {
    const { module } = await createPaymentsModule({ NODE_ENV: 'production' });
    try {
      expect(module.get(PaymentGateway)).toBeInstanceOf(UnconfiguredPaymentGateway);
    } finally {
      await module.close();
    }
  });

  it('returns a deterministic mock initiation and accepts a valid HMAC callback as succeeded', async () => {
    const { module } = await createPaymentsModule({
      NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', MOCK_PAYMENT_SECRET: secret,
    });
    const fetch = vi.spyOn(globalThis, 'fetch');
    try {
      const gateway = module.get(PaymentGateway);
      expect(gateway).toBeInstanceOf(MockPaymentGateway);
      await expect(gateway.initiate({ transactionId: 123, amount: '45.67', paymentMethodId: 5 }))
        .resolves.toEqual({ gatewayReference: 'mock-123', gatewayAction: { mock: true } });

      const rawBody = Buffer.from(JSON.stringify({ gateway_reference: 'mock-123', status: 'failed', amount: '999.00' }));
      await expect(gateway.verifyWebhook(rawBody, { 'x-mock-signature': signature(rawBody) }))
        .resolves.toEqual({ gatewayReference: 'mock-123', status: 'succeeded' });
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      await module.close();
      fetch.mockRestore();
    }
  });

  it('rejects unsigned, malformed, and incorrectly signed callbacks', async () => {
    const { module } = await createPaymentsModule({
      NODE_ENV: 'development', PAYMENT_PROVIDER: 'mock', MOCK_PAYMENT_SECRET: secret,
    });
    try {
      const gateway = module.get(PaymentGateway);
      const validPayload = Buffer.from('{"gateway_reference":"mock-123"}');
      await expect(gateway.verifyWebhook(validPayload, {})).rejects.toMatchObject({ status: 401 });
      await expect(gateway.verifyWebhook(validPayload, { 'x-mock-signature': '00'.repeat(32) }))
        .rejects.toMatchObject({ status: 401 });

      const malformedJson = Buffer.from('{"gateway_reference":');
      await expect(gateway.verifyWebhook(malformedJson, { 'x-mock-signature': signature(malformedJson) }))
        .rejects.toMatchObject({ status: 401 });
      const malformedEvent = Buffer.from('{"status":"succeeded"}');
      await expect(gateway.verifyWebhook(malformedEvent, { 'x-mock-signature': signature(malformedEvent) }))
        .rejects.toMatchObject({ status: 401 });
    } finally {
      await module.close();
    }
  });

  it.each(['staging', 'production'])('allows explicitly configured mock mode in %s', async (nodeEnv) => {
    const { module } = await createPaymentsModule({
      NODE_ENV: nodeEnv, PAYMENT_PROVIDER: 'mock', MOCK_PAYMENT_SECRET: secret,
    });
    try {
      expect(module.get(PaymentGateway)).toBeInstanceOf(MockPaymentGateway);
    } finally {
      await module.close();
    }
  });

  it.each([undefined, 'short-secret'])('rejects missing or weak mock secrets (%s)', async (mockSecret) => {
    await expect(createPaymentsModule({
      NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', MOCK_PAYMENT_SECRET: mockSecret,
    })).rejects.toThrow('MOCK_PAYMENT_SECRET must contain at least 32 characters');
  });
});
