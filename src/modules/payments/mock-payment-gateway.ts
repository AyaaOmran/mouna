import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { PaymentGateway, PaymentGatewayEvent, PaymentGatewayInitiation, PaymentGatewayRequest } from './payment-gateway.js';

@Injectable()
export class MockPaymentGateway implements PaymentGateway {
  constructor(private readonly config: ConfigService) {}

  async initiate(request: PaymentGatewayRequest): Promise<PaymentGatewayInitiation> {
    return {
      gatewayReference: `mock-${request.transactionId}`,
      gatewayAction: { mock: true },
    };
  }

  signedSuccess(gatewayReference: string): { rawBody: Buffer; headers: Record<string, string> } {
    const rawBody = Buffer.from(JSON.stringify({ gateway_reference: gatewayReference, status: 'succeeded' }));
    const secret = this.config.getOrThrow<string>('MOCK_PAYMENT_SECRET');
    return { rawBody, headers: { 'x-mock-signature': createHmac('sha256', secret).update(rawBody).digest('hex') } };
  }

  async verifyWebhook(rawBody: Buffer, headers: Readonly<Record<string, string | string[] | undefined>>): Promise<PaymentGatewayEvent> {
    const secret = this.config.getOrThrow<string>('MOCK_PAYMENT_SECRET');
    const signature = headers['x-mock-signature'];
    const expected = createHmac('sha256', secret).update(rawBody).digest();
    const supplied = typeof signature === 'string' && /^[a-f0-9]{64}$/i.test(signature)
      ? Buffer.from(signature, 'hex') : Buffer.alloc(0);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'تعذر التحقق من إشعار الدفع' });
    }
    let payload: unknown;
    try {
      payload = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'إشعار الدفع غير صالح' });
    }
    const reference = (payload as { gateway_reference?: unknown } | null)?.gateway_reference;
    if (typeof reference !== 'string' || !/^mock-[1-9][0-9]*$/.test(reference)) {
      throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'إشعار الدفع غير صالح' });
    }
    return { gatewayReference: reference, status: 'succeeded' };
  }
}
