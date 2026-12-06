import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProductsService } from '../catalog/products.service.js';
import type { DeliveryAvailabilityService } from '../delivery/delivery-availability.service.js';
import type { DeliveryReferenceService } from '../delivery/delivery-reference.service.js';
import type { AddressesService } from '../identity/addresses/addresses.service.js';
import { OrderCheckoutService } from './order-checkout.service.js';
import type { CheckoutRequestDto } from './dto/checkout-request.dto.js';

describe('OrderCheckoutService', () => {
  let service: OrderCheckoutService;
  let products: {
    loadForCheckoutPreview: ReturnType<typeof vi.fn>;
  };
  let addresses: { findActiveForCustomer: ReturnType<typeof vi.fn> };
  let deliveryReference: {
    findActiveDeliveryZone: ReturnType<typeof vi.fn>;
    findActiveShippingCountry: ReturnType<typeof vi.fn>;
    findShippingCity: ReturnType<typeof vi.fn>;
    findDeliveryPeriod: ReturnType<typeof vi.fn>;
    deliveryPeriodToSlice: ReturnType<typeof vi.fn>;
  };
  let deliveryAvailability: {
    getAvailabilityForMaxLeadTime: ReturnType<typeof vi.fn>;
    isScheduledDeliverySlotAvailable: ReturnType<typeof vi.fn>;
  };

  const snapshot = {
    id: 1,
    name: 'Test product',
    price: 10,
    stock: 5,
    status: 'active' as const,
    fulfillment_type: 'ready' as const,
    lead_time_days: 0,
    allow_scheduling: false,
    channel_regular: true,
    channel_shipping: false,
    channel_event: false,
    grandma_id: 1,
    grandma_name: 'Grandma',
    grandma_status: 'active' as const,
    category_id: 1,
    category_allows_shipping: true,
    is_box: false,
  };

  const madeToOrderSnapshot = {
    ...snapshot,
    id: 2,
    name: 'MTO product',
    stock: null as null,
    fulfillment_type: 'made_to_order' as const,
    lead_time_days: 5,
    allow_scheduling: true,
  };

  const readySchedulableSnapshot = {
    ...snapshot,
    id: 3,
    name: 'Ready schedulable',
    allow_scheduling: true,
    lead_time_days: 0,
  };

  beforeEach(() => {
    products = {
      loadForCheckoutPreview: vi.fn().mockResolvedValue([snapshot]),
    };
    addresses = {
      findActiveForCustomer: vi.fn().mockResolvedValue({
        id: 10,
        delivery_zone_id: 3,
      }),
    };
    deliveryReference = {
      findActiveDeliveryZone: vi.fn().mockResolvedValue({ fee: '5.00' }),
      findActiveShippingCountry: vi.fn(),
      findShippingCity: vi.fn(),
      findDeliveryPeriod: vi.fn(),
      deliveryPeriodToSlice: vi.fn(),
    };
    deliveryAvailability = {
      getAvailabilityForMaxLeadTime: vi.fn().mockResolvedValue({
        min_date: '2026-12-02',
        earliest: {
          date: '2026-12-02',
          delivery_period: {
            id: '2',
            name: 'Morning',
            start_time: '09:00',
            end_time: '12:00',
          },
        },
        dates: [],
      }),
      isScheduledDeliverySlotAvailable: vi.fn(),
    };
    service = new OrderCheckoutService(
      products as unknown as ProductsService,
      addresses as unknown as AddressesService,
      deliveryReference as unknown as DeliveryReferenceService,
      deliveryAvailability as unknown as DeliveryAvailabilityService,
    );
  });

  it('assigns the nearest delivery slot when scheduling fields are omitted', async () => {
    const body: CheckoutRequestDto = {
      order_type: 'regular',
      items: [{ product_id: 1, quantity: 1 }],
      address_id: 10,
    };
    const result = await service.resolveCheckout(99, body);
    expect(result.preview.delivery_date).toBe('2026-12-02');
    expect(result.preview.delivery_period?.id).toBe('2');
    expect(result.preview.is_scheduled).toBe(false);
    expect(deliveryAvailability.getAvailabilityForMaxLeadTime).toHaveBeenCalled();
  });

  it('rejects scheduling with only delivery_date', async () => {
    const body: CheckoutRequestDto = {
      order_type: 'regular',
      items: [{ product_id: 1, quantity: 1 }],
      address_id: 10,
      delivery_date: '2026-12-05',
    };
    await expect(service.resolveCheckout(99, body)).rejects.toMatchObject({
      response: {
        code: 'ORDER_VALIDATION_FAILED',
        details: [{ code: 'SCHEDULING_INCOMPLETE' }],
      },
    });
  });

  it('rejects explicit scheduling when a ready product disallows scheduling', async () => {
    const body: CheckoutRequestDto = {
      order_type: 'regular',
      items: [{ product_id: 1, quantity: 1 }],
      address_id: 10,
      delivery_date: '2026-12-20',
      delivery_period_id: 4,
    };
    await expect(service.resolveCheckout(99, body)).rejects.toMatchObject({
      response: {
        code: 'ORDER_VALIDATION_FAILED',
        details: [{ field: 'delivery_date', code: 'SCHEDULING_NOT_ALLOWED' }],
      },
    });
    expect(deliveryAvailability.isScheduledDeliverySlotAvailable).not.toHaveBeenCalled();
  });

  it('rejects made-to-order cart without scheduling fields', async () => {
    products.loadForCheckoutPreview.mockResolvedValue([madeToOrderSnapshot]);
    const body: CheckoutRequestDto = {
      order_type: 'regular',
      items: [{ product_id: 2, quantity: 1 }],
      address_id: 10,
    };
    await expect(service.resolveCheckout(99, body)).rejects.toMatchObject({
      response: {
        code: 'ORDER_VALIDATION_FAILED',
        details: [{ field: 'delivery_date', code: 'SCHEDULING_REQUIRED' }],
      },
    });
    expect(deliveryAvailability.getAvailabilityForMaxLeadTime).not.toHaveBeenCalled();
  });

  it('accepts made-to-order cart with valid date and period', async () => {
    products.loadForCheckoutPreview.mockResolvedValue([madeToOrderSnapshot]);
    deliveryAvailability.isScheduledDeliverySlotAvailable.mockResolvedValue(true);
    deliveryReference.findDeliveryPeriod.mockResolvedValue({
      id: 4,
      name: 'Morning',
      startTime: '09:00:00',
      endTime: '12:00:00',
    });
    deliveryReference.deliveryPeriodToSlice.mockReturnValue({
      id: '4',
      name: 'Morning',
      start_time: '09:00',
      end_time: '12:00',
    });

    const body: CheckoutRequestDto = {
      order_type: 'regular',
      items: [{ product_id: 2, quantity: 1 }],
      address_id: 10,
      delivery_date: '2026-12-20',
      delivery_period_id: 4,
    };
    const result = await service.resolveCheckout(99, body);
    expect(result.preview.scheduling_required).toBe(true);
    expect(result.preview.is_scheduled).toBe(true);
    expect(result.preview.delivery_date).toBe('2026-12-20');
    expect(deliveryAvailability.isScheduledDeliverySlotAvailable).toHaveBeenCalledWith(
      '2026-12-20',
      4,
      5,
    );
    expect(deliveryAvailability.getAvailabilityForMaxLeadTime).not.toHaveBeenCalled();
  });

  it('rejects mixed ready and made-to-order cart without scheduling', async () => {
    products.loadForCheckoutPreview.mockResolvedValue([readySchedulableSnapshot, madeToOrderSnapshot]);
    const body: CheckoutRequestDto = {
      order_type: 'regular',
      items: [
        { product_id: 3, quantity: 1 },
        { product_id: 2, quantity: 1 },
      ],
      address_id: 10,
    };
    await expect(service.resolveCheckout(99, body)).rejects.toMatchObject({
      response: {
        code: 'ORDER_VALIDATION_FAILED',
        details: [{ code: 'SCHEDULING_REQUIRED' }],
      },
    });
  });

  it('accepts mixed cart with valid scheduling using longest lead time', async () => {
    const shortLeadMto = { ...madeToOrderSnapshot, id: 4, lead_time_days: 2 };
    products.loadForCheckoutPreview.mockResolvedValue([readySchedulableSnapshot, shortLeadMto, madeToOrderSnapshot]);
    deliveryAvailability.isScheduledDeliverySlotAvailable.mockResolvedValue(true);
    deliveryReference.findDeliveryPeriod.mockResolvedValue({
      id: 7,
      name: 'Afternoon',
      startTime: '12:00:00',
      endTime: '17:00:00',
    });
    deliveryReference.deliveryPeriodToSlice.mockReturnValue({
      id: '7',
      name: 'Afternoon',
      start_time: '12:00',
      end_time: '17:00',
    });

    const body: CheckoutRequestDto = {
      order_type: 'regular',
      items: [
        { product_id: 3, quantity: 1 },
        { product_id: 4, quantity: 1 },
        { product_id: 2, quantity: 1 },
      ],
      address_id: 10,
      delivery_date: '2026-12-25',
      delivery_period_id: 7,
    };
    const result = await service.resolveCheckout(99, body);
    expect(result.preview.is_scheduled).toBe(true);
    expect(deliveryAvailability.isScheduledDeliverySlotAvailable).toHaveBeenCalledWith(
      '2026-12-25',
      7,
      5,
    );
  });

  it('rejects mixed cart when the slot is unavailable, using max lead time', async () => {
    const shortLeadMto = { ...madeToOrderSnapshot, id: 4, lead_time_days: 2 };
    products.loadForCheckoutPreview.mockResolvedValue([readySchedulableSnapshot, shortLeadMto, madeToOrderSnapshot]);
    deliveryAvailability.isScheduledDeliverySlotAvailable.mockResolvedValue(false);

    const body: CheckoutRequestDto = {
      order_type: 'regular',
      items: [
        { product_id: 3, quantity: 1 },
        { product_id: 4, quantity: 1 },
        { product_id: 2, quantity: 1 },
      ],
      address_id: 10,
      delivery_date: '2026-12-25',
      delivery_period_id: 7,
    };

    await expect(service.resolveCheckout(99, body)).rejects.toMatchObject({
      response: {
        code: 'ORDER_VALIDATION_FAILED',
        details: [{ field: 'delivery_date', code: 'SLOT_NOT_AVAILABLE' }],
      },
    });
    expect(deliveryAvailability.isScheduledDeliverySlotAvailable).toHaveBeenCalledWith(
      '2026-12-25',
      7,
      5,
    );
  });

  const shippingSnapshot = {
    ...snapshot,
    channel_regular: false,
    channel_shipping: true,
  };

  const shippingPayload = {
    shipping_country_id: 5,
    shipping_city_id: 11,
    recipient_name: 'هدى',
    recipient_phone: '+962790000000',
    recipient_address: 'شارع الملك',
    preferred_send_date: '2026-12-15',
  };

  const shippingGiftPayload = {
    wrapping_type: 'قماش',
    hide_sender: false,
    card_message: 'مع أطيب التمنيات',
  };

  it('resolves a valid shipping gift with country-based fee only', async () => {
    products.loadForCheckoutPreview.mockResolvedValue([shippingSnapshot]);
    deliveryReference.findActiveShippingCountry.mockResolvedValue({
      id: 5,
      fee: '12.00',
    });
    deliveryReference.findShippingCity.mockResolvedValue({
      id: 11,
      name: 'عمّان',
      isActive: true,
      shippingCountryId: 5,
    });

    const body: CheckoutRequestDto = {
      order_type: 'shipping',
      is_gift: true,
      items: [{ product_id: 1, quantity: 1 }],
      shipping: shippingPayload,
      gift: shippingGiftPayload,
    };

    const result = await service.resolveCheckout(99, body);

    expect(result.isGift).toBe(true);
    expect(result.preview.fee_amount).toBe(12);
    expect(result.preview.total_amount).toBe(22);
    expect(result.giftDetail).toMatchObject({
      recipient_name: null,
      recipient_phone: null,
      recipient_delivery_zone_id: null,
      recipient_address: null,
      wrapping_type: 'قماش',
      hide_sender: false,
    });
    expect(result.shippingDetail).toMatchObject({
      recipient_name: 'هدى',
      recipient_city: 'عمّان',
      shipping_city_id: 11,
    });
    expect(deliveryReference.findActiveShippingCountry).toHaveBeenCalledWith(5);
    expect(deliveryReference.findShippingCity).toHaveBeenCalledWith(11);
    expect(deliveryReference.findActiveDeliveryZone).not.toHaveBeenCalled();
  });

  it('rejects unknown or inactive shipping city with SHIPPING_CITY_NOT_FOUND', async () => {
    products.loadForCheckoutPreview.mockResolvedValue([shippingSnapshot]);
    deliveryReference.findActiveShippingCountry.mockResolvedValue({
      id: 5,
      fee: '12.00',
    });
    deliveryReference.findShippingCity.mockResolvedValue(null);

    await expect(
      service.resolveCheckout(99, {
        order_type: 'shipping',
        items: [{ product_id: 1, quantity: 1 }],
        shipping: shippingPayload,
      }),
    ).rejects.toMatchObject({
      response: {
        code: 'ORDER_VALIDATION_FAILED',
        details: [
          {
            field: 'shipping.shipping_city_id',
            code: 'SHIPPING_CITY_NOT_FOUND',
          },
        ],
      },
    });
  });

  it('rejects shipping city of another country with CITY_COUNTRY_MISMATCH', async () => {
    products.loadForCheckoutPreview.mockResolvedValue([shippingSnapshot]);
    deliveryReference.findActiveShippingCountry.mockResolvedValue({
      id: 5,
      fee: '12.00',
    });
    deliveryReference.findShippingCity.mockResolvedValue({
      id: 11,
      name: 'بيروت',
      isActive: true,
      shippingCountryId: 9,
    });

    await expect(
      service.resolveCheckout(99, {
        order_type: 'shipping',
        items: [{ product_id: 1, quantity: 1 }],
        shipping: shippingPayload,
      }),
    ).rejects.toMatchObject({
      response: {
        code: 'ORDER_VALIDATION_FAILED',
        details: [
          {
            field: 'shipping.shipping_city_id',
            code: 'CITY_COUNTRY_MISMATCH',
          },
        ],
      },
    });
  });

  it.each([
    ['gift.recipient_name', { recipient_name: 'اسم' }],
    ['gift.recipient_phone', { recipient_phone: '+962790000001' }],
    ['gift.recipient_delivery_zone_id', { recipient_delivery_zone_id: 3 }],
    ['gift.recipient_address', { recipient_address: 'عنوان' }],
  ] as const)(
    'rejects shipping gift when %s is supplied',
    async (field, extra) => {
      products.loadForCheckoutPreview.mockResolvedValue([shippingSnapshot]);

      const body: CheckoutRequestDto = {
        order_type: 'shipping',
        is_gift: true,
        items: [{ product_id: 1, quantity: 1 }],
        shipping: shippingPayload,
        gift: { ...shippingGiftPayload, ...extra },
      };

      await expect(service.resolveCheckout(99, body)).rejects.toMatchObject({
        response: {
          code: 'ORDER_VALIDATION_FAILED',
          details: [{ field, code: 'ORDER_VALIDATION_FAILED' }],
        },
      });
      expect(deliveryReference.findActiveShippingCountry).not.toHaveBeenCalled();
    },
  );

  it('rejects event orders with gift with GIFT_NOT_ALLOWED', async () => {
    const eventSnapshot = {
      ...snapshot,
      channel_regular: false,
      channel_event: true,
    };
    products.loadForCheckoutPreview.mockResolvedValue([eventSnapshot]);
    deliveryReference.findActiveDeliveryZone.mockResolvedValue({ fee: '8.00' });

    const body: CheckoutRequestDto = {
      order_type: 'event',
      is_gift: true,
      items: [{ product_id: 1, quantity: 1 }],
      event: {
        event_type: 'birthday',
        event_date: '2026-12-20',
        event_time: '18:00',
        guests_count: 10,
        delivery_zone_id: 3,
        event_address: 'قاعة',
        contact_phone: '+963911111111',
      },
      gift: { wrapping_type: 'قماش', hide_sender: true },
    };

    await expect(service.resolveCheckout(99, body)).rejects.toMatchObject({
      response: {
        code: 'ORDER_VALIDATION_FAILED',
        details: [{ field: 'is_gift', code: 'GIFT_NOT_ALLOWED' }],
      },
    });
    expect(deliveryReference.findActiveDeliveryZone).not.toHaveBeenCalled();
  });
});
