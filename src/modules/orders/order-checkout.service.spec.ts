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
});