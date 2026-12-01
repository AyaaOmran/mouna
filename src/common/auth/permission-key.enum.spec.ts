import { describe, expect, it } from 'vitest';
import { PermissionKey } from './permission-key.enum.js';

describe('PermissionKey', () => {
  it('contains the exact 26 official permission keys', () => {
    expect(Object.values(PermissionKey)).toEqual([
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
      'customers.view_addresses',
      'customers.view_orders_subscriptions',
      'reports.orders_sales',
      'reports.subscriptions',
      'reports.grandma_dues',
    ]);
  });
});
