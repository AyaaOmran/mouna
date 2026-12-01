import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PaymentGateway, UnconfiguredPaymentGateway } from './payment-gateway.js';
import { PaymentGatewayModule } from './payment-gateway.module.js';

describe('UnconfiguredPaymentGateway', () => {
  afterEach(() => vi.restoreAllMocks());

  it('uses the PaymentGatewayModule default and fails initiation closed without side effects', async () => {
    const module = await Test.createTestingModule({ imports: [PaymentGatewayModule] })
      .overrideProvider(ConfigService).useValue({ get: () => undefined, getOrThrow: () => { throw new Error('missing'); } })
      .compile();
    const fetch = vi.spyOn(globalThis, 'fetch');
    try {
      const gateway = module.get(PaymentGateway);
      expect(gateway).toBeInstanceOf(UnconfiguredPaymentGateway);

      let thrown: unknown;
      try {
        await gateway.initiate({ transactionId: 31, amount: '25.00', paymentMethodId: 4 });
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(ServiceUnavailableException);
      expect((thrown as ServiceUnavailableException).getStatus()).toBe(503);
      expect((thrown as ServiceUnavailableException).getResponse()).toMatchObject({
        code: 'PAYMENT_PROVIDER_UNAVAILABLE',
      });
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      await module.close();
    }
  });

  it('rejects webhook verification as unauthorized without contacting or mutating state', async () => {
    const module = await Test.createTestingModule({ imports: [PaymentGatewayModule] })
      .overrideProvider(ConfigService).useValue({ get: () => undefined, getOrThrow: () => { throw new Error('missing'); } })
      .compile();
    const fetch = vi.spyOn(globalThis, 'fetch');
    try {
      const gateway = module.get(PaymentGateway);
      let thrown: unknown;
      try {
        await gateway.verifyWebhook(Buffer.from('{"status":"succeeded"}'), {
        'x-gateway-signature': 'invalid',
        });
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(UnauthorizedException);
      expect((thrown as UnauthorizedException).getStatus()).toBe(401);
      expect((thrown as UnauthorizedException).getResponse()).toMatchObject({ code: 'UNAUTHORIZED' });
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      await module.close();
    }
  });
});
