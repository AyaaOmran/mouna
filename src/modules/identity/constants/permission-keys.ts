/** Fixed catalogue from ADR-019 / `docs/product/USER_ROLES_AND_PERMISSIONS.md`. */
export const PERMISSION_KEYS = [
  'dashboard.view_stats',
  'dashboard.view_attention_orders',
  'dashboard.view_upcoming_deliveries',
  'orders.view',
  'orders.accept_reject',
  'orders.update_status',
  'orders.cancel',
  'orders.manage_payment_shipping',
  'products.view',
  'products.create_edit',
  'products.manage_price_stock',
  'products.manage_availability_publish',
  'grandmas.view',
  'grandmas.create_edit',
  'grandmas.change_status',
  'grandmas.set_of_month',
  'subscriptions.view',
  'subscriptions.manage_plans',
  'subscriptions.view_deliveries',
  'subscriptions.update_delivery_status',
  'customers.view',
  'reports.orders_sales',
  'reports.subscriptions',
  'reports.grandma_dues',
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];