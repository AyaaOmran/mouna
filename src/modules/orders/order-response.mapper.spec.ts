import { describe, expect, it } from 'vitest';
import { mapOrderToResponse } from './order-response.mapper.js';

describe('mapOrderToResponse review projection', () => {
  const timestamp = new Date('2026-12-01T10:00:00.000Z');
  const order = {
    id: 21,
    order_type: 'regular',
    is_scheduled: false,
    is_gift: false,
    status: 'delivered',
    payment_status: 'paid',
    total_amount: '30.00',
    grandma_id: 7,
    delivery_date: null,
    created_at: timestamp,
    updated_at: timestamp,
    subtotal: '30.00',
    fee_amount: '0.00',
    customer_notes: null,
    cancel_reason: null,
  } as never;
  const items = [
    { id: 31, product_id: 8, product_name: 'زيتون', quantity: '1', unit_price: '10.00' },
    { id: 32, product_id: 9, product_name: 'زعتر', quantity: '2', unit_price: '10.00' },
  ] as never;

  it('projects a saved item review, eligibility, and deadline without grandma ratings', () => {
    const response = mapOrderToResponse({
      order,
      items,
      timeline: [],
      paymentMethod: null,
      address: null,
      deliveryPeriod: null,
      gift: null,
      shipping: null,
      event: null,
      reviews: new Map([[31, {
        id: '41',
        order_item_id: '31',
        product_id: '8',
        rating: 5,
        comment: 'ممتاز',
        published_at: timestamp.toISOString(),
        created_at: timestamp.toISOString(),
        updated_at: timestamp.toISOString(),
      }]]),
      reviewDeadline: new Date('2026-12-08T10:00:00.000Z'),
      reviewWindowOpen: true,
    });

    expect(response.items).toMatchObject([
      { id: '31', review: { id: '41', rating: 5 }, can_review: false },
      { id: '32', review: null, can_review: true },
    ]);
    expect(response.review_deadline).toBe('2026-12-08T10:00:00.000Z');
    expect(response.grandma).toEqual({ id: '7', name: '' });
    expect(response.grandma).not.toHaveProperty('rating');
    expect(response.grandma).not.toHaveProperty('rating_avg');
  });

  it('keeps reviews visible when eligibility is closed or delivery history is absent', () => {
    const response = mapOrderToResponse({
      order,
      items: [items[0]],
      timeline: [],
      paymentMethod: null,
      address: null,
      deliveryPeriod: null,
      gift: null,
      shipping: null,
      event: null,
      reviews: new Map([[31, {
        id: '41',
        order_item_id: '31',
        product_id: '8',
        rating: 5,
        comment: null,
        published_at: timestamp.toISOString(),
        created_at: timestamp.toISOString(),
        updated_at: timestamp.toISOString(),
      }]]),
      reviewDeadline: null,
      reviewWindowOpen: false,
    });

    expect(response.items[0]).toMatchObject({ review: { id: '41', rating: 5 }, can_review: false });
    expect(response.review_deadline).toBeNull();
  });
});
