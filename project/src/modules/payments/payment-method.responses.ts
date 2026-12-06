import type { PaymentMethodType } from './enums/payment-method-type.enum.js';

/** OpenAPI `PaymentMethod` item (listPaymentMethods). */
export type PaymentMethodResponse = {
  id: string;
  name: string;
  type: PaymentMethodType;
  is_active: boolean;
};