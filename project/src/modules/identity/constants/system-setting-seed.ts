/**
 * Singleton `SystemSetting` seed (ADR-025).
 * `platform_name` matches the product title in `docs/api/swagger.yaml`.
 * Numeric defaults match Swagger examples (`payment_deadline_minutes` 1440, `commission_rate` 15).
 */
export const SYSTEM_SETTING_SEED = {
  id: 1,
  platform_name: 'مونة الجدّات',
  currency: 'SYP',
  payment_deadline_minutes: 1440,
  commission_rate: '15.00',
} as const;