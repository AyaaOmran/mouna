import { describe, expect, it } from 'vitest';
import {
  asCatalogId,
  mapAdminProductResponse,
  mapPublicProductResponse,
} from './product-response.mapper.js';

const baseProduct = () =>
  ({
    id: 42,
    name: 'زيتون',
    description: null,
    sale_unit: 'قطعة',
    storage_method: null,
    status: 'active',
    fulfillment_type: 'ready',
    lead_time_days: null,
    allow_scheduling: false,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-02T00:00:00.000Z'),
    price: '10.50',
    stock: '3',
    channel_regular: true,
    channel_shipping: false,
    channel_event: false,
    grandma: { id: 7, name: 'جدة' },
    category: {
      id: 3,
      name: 'مونة',
      status: 'active',
      allows_shipping: true,
      created_at: new Date('2026-01-01T00:00:00.000Z'),
      updated_at: new Date('2026-01-02T00:00:00.000Z'),
    },
    season: {
      id: 9,
      name: 'موسم',
      start_date: '2026-12-01',
      end_date: '2026-12-31',
      created_at: new Date('2026-01-01T00:00:00.000Z'),
      updated_at: new Date('2026-01-02T00:00:00.000Z'),
    },
  }) as never;

describe('asCatalogId', () => {
  it('returns null for null and undefined without stringifying', () => {
    expect(asCatalogId(null)).toBeNull();
    expect(asCatalogId(undefined)).toBeNull();
  });

  it('returns decimal strings for integers', () => {
    expect(asCatalogId(1021)).toBe('1021');
  });
});

describe('mapAdminProductResponse', () => {
  it('stringifies nested ids and keeps money or stock numeric', () => {
    const product = baseProduct();
    const response = mapAdminProductResponse({
      product,
      images: [{ id: 100, image_url: 'https://example.com/a.png', product_id: 42 } as never],
      box: { voice_message_id: null, product_id: 42 } as never,
      boxItems: [
        {
          id: 200,
          product_id: null,
          item_name: 'زيت',
          quantity: '2',
          box_id: 42,
        } as never,
      ],
      seasonStatus: 'active',
    });

    expect(response.id).toBe('42');
    expect(response.grandma).toEqual({ id: '7', name: 'جدة' });
    expect(response.category.id).toBe('3');
    expect(response.season?.id).toBe('9');
    expect(response.images[0]?.id).toBe('100');
    expect(response.price).toBe(10.5);
    expect(response.stock).toBe(3);
    expect(response.box).toEqual({
      voice_message_id: null,
      items: [{ id: '200', product_id: null, item_name: 'زيت', quantity: 2 }],
    });
  });

  it('includes allows_shipping on the admin category projection', () => {
    const product = baseProduct();
    const response = mapAdminProductResponse({
      product,
      images: [],
      box: null,
      boxItems: [],
      seasonStatus: null,
    });

    expect(response.category).toEqual({
      id: '3',
      name: 'مونة',
      status: 'active',
      allows_shipping: true,
    });
    expect(response.category).not.toHaveProperty('created_at');
    expect(response.category).not.toHaveProperty('updated_at');
  });

  it('returns season null when the product has no season', () => {
    const product = { ...baseProduct(), season: null } as never;
    const response = mapAdminProductResponse({
      product,
      images: [],
      box: null,
      boxItems: [],
      seasonStatus: null,
    });

    expect(response.season).toBeNull();
  });
});

describe('mapPublicProductResponse', () => {
  it('omits allows_shipping and keeps public category timestamps', () => {
    const product = baseProduct();
    const response = mapPublicProductResponse({
      product,
      images: [],
      box: null,
      boxItems: [],
      seasonStatus: null,
      ratingAvg: null,
      voice: null,
    });

    expect(response.category).toEqual({
      id: '3',
      name: 'مونة',
      status: 'active',
      created_at: product.category.created_at,
      updated_at: product.category.updated_at,
    });
    expect(response.category).not.toHaveProperty('allows_shipping');
    expect(response.season).toBeNull();
  });

  it('stringifies voice_message.grandma.id and preserves rating_avg as number', () => {
    const product = baseProduct();
    const response = mapPublicProductResponse({
      product,
      images: [],
      box: { voice_message_id: 55, product_id: 42 } as never,
      boxItems: [
        {
          id: 201,
          product_id: 42,
          item_name: null,
          quantity: '1.5',
          box_id: 42,
        } as never,
      ],
      seasonStatus: 'active',
      ratingAvg: 4.25,
      voice: {
        uuid: 'a-uuid',
        audio_url: 'https://example.com/a.mp3',
        public_url: 'https://example.com/v/a-uuid',
        title: null,
        grandma: { id: 7, name: 'جدة' },
      },
    });

    expect(response.rating_avg).toBe(4.25);
    expect(response.box?.voice_message_id).toBe('55');
    expect(response.box?.voice_message?.grandma).toEqual({ id: '7', name: 'جدة' });
    expect(response.box?.items[0]).toMatchObject({
      id: '201',
      product_id: '42',
      quantity: 1.5,
    });
  });
});