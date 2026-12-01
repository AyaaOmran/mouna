import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EntityManager, Repository } from 'typeorm';
import { Product } from './entities/product.entity.js';
import { Box } from './entities/box.entity.js';
import { ProductsService } from './products.service.js';

function mockProduct(id: number, overrides: Partial<Product> = {}): Product {
  return Object.assign(new Product(), {
    id,
    name: `product-${id}`,
    price: '10.00',
    stock: '5',
    status: 'active',
    fulfillment_type: 'ready',
    lead_time_days: null,
    allow_scheduling: false,
    channel_regular: true,
    channel_shipping: false,
    channel_event: false,
    grandma_id: 1,
    category_id: 1,
    grandma: { id: 1, status: 'active', name: 'Grandma One' },
    category: { id: 1, allows_shipping: true },
    ...overrides,
  });
}

describe('ProductsService checkout operations', () => {
  let service: ProductsService;
  let productRepo: {
    findOne: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let boxRepo: { find: ReturnType<typeof vi.fn> };
  let manager: EntityManager;

  beforeEach(() => {
    productRepo = {
      findOne: vi.fn(),
      save: vi.fn(async (entity: Product) => entity),
    };
    boxRepo = { find: vi.fn().mockResolvedValue([]) };
    manager = {
      getRepository: vi.fn((entity) => {
        if (entity === Product) return productRepo as unknown as Repository<Product>;
        if (entity === Box) return boxRepo as unknown as Repository<Box>;
        throw new Error(`unexpected entity ${String(entity)}`);
      }),
    } as unknown as EntityManager;

    service = new ProductsService(
      {} as Repository<Product>,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { today: () => '2026-06-01' },
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('loadForCheckoutPreview returns snapshots without pessimistic locks', async () => {
    const productsRepo = {
      find: vi.fn().mockResolvedValue([mockProduct(1), mockProduct(2)]),
    };
    const dataSource = {
      getRepository: vi.fn((entity) => {
        if (entity === Box) return boxRepo;
        return productsRepo;
      }),
    };
    const previewService = new ProductsService(
      productsRepo as never,
      dataSource as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const result = await previewService.loadForCheckoutPreview([2, 1]);
    expect(result).toHaveLength(2);
    expect(result[0]?.grandma_name).toBe('Grandma One');
    expect(productsRepo.find).toHaveBeenCalled();
  });

  it('locks product ids in ascending order and returns checkout snapshots', async () => {
    const lockOrder: number[] = [];
    productRepo.findOne.mockImplementation(async ({ where }: { where: { id: number } }) => {
      lockOrder.push(where.id);
      return mockProduct(where.id);
    });

    const result = await service.loadForCheckout(manager, [3, 1, 2]);

    expect(lockOrder).toEqual([1, 2, 3]);
    expect(result).toHaveLength(3);
    expect(result.map((row) => row.id)).toEqual([1, 2, 3]);
    expect(productRepo.findOne).toHaveBeenCalledTimes(3);
    for (const call of productRepo.findOne.mock.calls) {
      expect(call[0]).toMatchObject({ lock: { mode: 'pessimistic_write' } });
    }
  });

  it('deduplicates product ids passed to loadForCheckout', async () => {
    productRepo.findOne.mockImplementation(async ({ where }: { where: { id: number } }) =>
      mockProduct(where.id),
    );

    const result = await service.loadForCheckout(manager, [2, 1, 2, 1]);

    expect(result.map((row) => row.id)).toEqual([1, 2]);
    expect(productRepo.findOne).toHaveBeenCalledTimes(2);
  });

  it('throws when a requested product id is missing', async () => {
    productRepo.findOne.mockResolvedValueOnce(mockProduct(1)).mockResolvedValueOnce(null);

    await expect(service.loadForCheckout(manager, [1, 2])).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('marks box products via the boxes table', async () => {
    productRepo.findOne.mockImplementation(async ({ where }: { where: { id: number } }) =>
      mockProduct(where.id),
    );
    boxRepo.find.mockResolvedValue([{ product_id: 2 }]);

    const result = await service.loadForCheckout(manager, [1, 2]);

    expect(result.find((row) => row.id === 1)?.is_box).toBe(false);
    expect(result.find((row) => row.id === 2)?.is_box).toBe(true);
  });

  it('aggregates duplicate stock lines before locking and decrementing', async () => {
    const product = mockProduct(10, { stock: '10' });
    productRepo.findOne.mockImplementation(async ({ where }: { where: { id: number } }) =>
      where.id === 10 ? product : null,
    );

    await service.reserveStockForOrder(manager, [
      { productId: 10, quantity: 1 },
      { productId: 10, quantity: 2 },
    ]);

    expect(productRepo.findOne).toHaveBeenCalledTimes(1);
    expect(productRepo.findOne.mock.calls[0]![0].where.id).toBe(10);
    expect(product.stock).toBe('7');
    expect(productRepo.save).toHaveBeenCalledTimes(1);
  });

  it.each([
    [0],
    [-1],
    [Number.NaN],
    [Number.POSITIVE_INFINITY],
  ])('reserveStockForOrder rejects invalid quantity %s', async (quantity) => {
    await expect(
      service.reserveStockForOrder(manager, [{ productId: 1, quantity }]),
    ).rejects.toMatchObject({
      status: 422,
      response: { code: 'VALIDATION_ERROR', message: 'بيانات المنتج غير صالحة' },
    });
    expect(productRepo.findOne).not.toHaveBeenCalled();
  });

  it.each([
    [0],
    [-1],
    [Number.NaN],
    [Number.POSITIVE_INFINITY],
  ])('restoreStockForOrder rejects invalid quantity %s', async (quantity) => {
    await expect(
      service.restoreStockForOrder(manager, [{ productId: 1, quantity }]),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(productRepo.findOne).not.toHaveBeenCalled();
  });

  it('persists stock deltas without floating-point noise', async () => {
    const product = mockProduct(12, { stock: '10.10' });
    productRepo.findOne.mockResolvedValue(product);

    await service.reserveStockForOrder(manager, [{ productId: 12, quantity: 0.2 }]);

    expect(product.stock).toBe('9.9');
    expect(product.stock).not.toContain('00000');
  });

  it('reserveStockForOrder decrements stock using the supplied transaction manager', async () => {
    const ready = mockProduct(10, { stock: '4', fulfillment_type: 'ready' });
    const madeToOrder = mockProduct(11, {
      stock: null,
      fulfillment_type: 'made_to_order',
      lead_time_days: 2,
      allow_scheduling: true,
    });
    productRepo.findOne.mockImplementation(async ({ where }: { where: { id: number } }) => {
      if (where.id === 10) return ready;
      if (where.id === 11) return madeToOrder;
      return null;
    });

    await service.reserveStockForOrder(manager, [
      { productId: 11, quantity: 1 },
      { productId: 10, quantity: 2 },
    ]);

    expect(productRepo.findOne.mock.calls.map((call) => call[0].where.id)).toEqual([10, 11]);
    expect(productRepo.save).toHaveBeenCalledTimes(1);
    expect(ready.stock).toBe('2');
  });

  it('reserveStockForOrder throws OUT_OF_STOCK when quantity exceeds stock under lock', async () => {
    productRepo.findOne.mockResolvedValue(mockProduct(5, { stock: '1' }));

    await expect(
      service.reserveStockForOrder(manager, [{ productId: 5, quantity: 2 }]),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        code: 'OUT_OF_STOCK',
        message: 'الكمية المطلوبة غير متوفرة في المخزون',
      },
    });
    expect(productRepo.save).not.toHaveBeenCalled();
  });

  it('restoreStockForOrder adds quantities back for ready products', async () => {
    const product = mockProduct(7, { stock: '1' });
    productRepo.findOne.mockResolvedValue(product);

    await service.restoreStockForOrder(manager, [{ productId: 7, quantity: 3 }]);

    expect(product.stock).toBe('4');
    expect(productRepo.save).toHaveBeenCalledWith(product);
  });

  it('restoreStockForOrder skips made_to_order products', async () => {
    const madeToOrder = mockProduct(11, {
      stock: null,
      fulfillment_type: 'made_to_order',
      lead_time_days: 2,
      allow_scheduling: true,
    });
    productRepo.findOne.mockResolvedValue(madeToOrder);

    await service.restoreStockForOrder(manager, [{ productId: 11, quantity: 2 }]);

    expect(productRepo.save).not.toHaveBeenCalled();
    expect(madeToOrder.stock).toBeNull();
  });
});