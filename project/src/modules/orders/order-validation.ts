import { UnprocessableEntityException } from '@nestjs/common';

export type OrderValidationDetail = {
  field?: string;
  code: string;
  message: string;
};

export function orderValidationFailed(details: OrderValidationDetail[]): never {
  throw new UnprocessableEntityException({
    code: 'ORDER_VALIDATION_FAILED',
    message: 'تعذر إتمام الطلب',
    details,
  });
}