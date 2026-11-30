/** Matches OpenAPI `PaymentTransactionStatus`. */
export const PAYMENT_TRANSACTION_STATUSES = [
  'pending',
  'succeeded',
  'failed',
] as const;

export type PaymentTransactionStatus = (typeof PAYMENT_TRANSACTION_STATUSES)[number];