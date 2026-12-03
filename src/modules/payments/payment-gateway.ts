import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';

export type PaymentGatewayRequest = {
  transactionId: number;
  amount: string;
  paymentMethodId: number;
  returnUrl?: string;
};

export type PaymentGatewayAction = Record<string, unknown> & { payment_url?: string };

export type PaymentGatewayInitiation = {
  gatewayReference: string | null;
  gatewayAction: PaymentGatewayAction | null;
};

export type PaymentGatewayEvent = {
  gatewayReference: string;
  status: 'succeeded' | 'failed';
  amount?: string;
  failureReason?: string | null;
};

export abstract class PaymentGateway {
  abstract initiate(request: PaymentGatewayRequest): Promise<PaymentGatewayInitiation>;
  abstract verifyWebhook(rawBody: Buffer, headers: Readonly<Record<string, string | string[] | undefined>>): Promise<PaymentGatewayEvent>;
}

@Injectable()
export class UnconfiguredPaymentGateway implements PaymentGateway {
  async initiate(_request: PaymentGatewayRequest): Promise<PaymentGatewayInitiation> {
    throw new ServiceUnavailableException({
      code: 'PAYMENT_PROVIDER_UNAVAILABLE',
      message: 'خدمة الدفع الإلكتروني غير متاحة حالياً',
    });
  }

  async verifyWebhook(_rawBody: Buffer, _headers: Readonly<Record<string, string | string[] | undefined>>): Promise<PaymentGatewayEvent> {
    throw new UnauthorizedException({
      code: 'UNAUTHORIZED',
      message: 'تعذر التحقق من إشعار الدفع',
    });
  }
}
