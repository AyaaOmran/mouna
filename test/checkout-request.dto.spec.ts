import { UnprocessableEntityException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { createValidationPipe } from '../project/src/common/create-validation-pipe.js';
import { CheckoutRequestDto } from '../project/src/modules/orders/dto/checkout-request.dto.js';

const pipe = createValidationPipe();
const metadata = { type: 'body' as const, metatype: CheckoutRequestDto };

const baseShipping = {
  shipping_country_id: 1,
  shipping_city_id: 2,
  recipient_name: 'هدى',
  recipient_phone: '+962790000000',
  recipient_address: 'شارع الملك',
};

function shippingBody(preferred_send_date: string) {
  return {
    order_type: 'shipping',
    items: [{ product_id: 1, quantity: 1 }],
    shipping: { ...baseShipping, preferred_send_date },
  };
}

async function transform(value: unknown) {
  return pipe.transform(value, metadata);
}

describe('CheckoutRequestDto shipping.preferred_send_date', () => {
  it('accepts a valid YYYY-MM-DD date', async () => {
    await expect(transform(shippingBody('2026-12-15'))).resolves.toBeDefined();
  });

  it.each([
    ['15-12-2026', 'non-ISO ordering'],
    ['2026-02-30', 'invalid calendar day'],
    ['2026-12-15T10:00:00', 'date-time instead of date'],
  ])('rejects %s (%s)', async (preferred_send_date) => {
    await expect(transform(shippingBody(preferred_send_date))).rejects.toMatchObject({
      response: {
        code: 'VALIDATION_ERROR',
        details: expect.arrayContaining([
          expect.objectContaining({ field: 'shipping.preferred_send_date' }),
        ]),
      },
    });
  });

  it('returns HTTP 422 with VALIDATION_ERROR for invalid preferred_send_date', async () => {
    try {
      await transform(shippingBody('not-a-date'));
      throw new Error('Expected validation to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(UnprocessableEntityException);
      const exception = error as UnprocessableEntityException;
      expect(exception.getStatus()).toBe(422);
      const body = exception.getResponse() as {
        code: string;
        details: Array<{ field: string; code: string; message: string }>;
      };
      expect(body.code).toBe('VALIDATION_ERROR');
      expect(body.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'shipping.preferred_send_date' }),
        ]),
      );
    }
  });

  it('requires shipping_city_id and rejects free-text recipient_city', async () => {
    await expect(
      transform({
        order_type: 'shipping',
        items: [{ product_id: 1, quantity: 1 }],
        shipping: {
          shipping_country_id: 1,
          recipient_name: 'هدى',
          recipient_phone: '+962790000000',
          recipient_address: 'شارع الملك',
          preferred_send_date: '2026-12-15',
        },
      }),
    ).rejects.toMatchObject({
      response: {
        code: 'VALIDATION_ERROR',
        details: expect.arrayContaining([
          expect.objectContaining({ field: 'shipping.shipping_city_id' }),
        ]),
      },
    });

    await expect(
      transform({
        order_type: 'shipping',
        items: [{ product_id: 1, quantity: 1 }],
        shipping: {
          ...baseShipping,
          preferred_send_date: '2026-12-15',
          recipient_city: 'عمّان',
        },
      }),
    ).rejects.toMatchObject({
      response: {
        code: 'VALIDATION_ERROR',
        details: expect.arrayContaining([
          expect.objectContaining({
            field: 'shipping.recipient_city',
            code: 'WHITELISTVALIDATION',
          }),
        ]),
      },
    });
  });
});