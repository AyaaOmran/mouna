import type { PaymentMethod } from './entities/payment-method.entity.js';
import type { PaymentMethodResponse } from './payment-method.responses.js';

export function toPaymentMethodResponse(
  method: PaymentMethod,
): PaymentMethodResponse {
  return {
    id: String(method.id),
    name: method.name,
    type: method.type,
    is_active: method.isActive,
  };
}