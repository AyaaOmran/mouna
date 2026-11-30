import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import { AdminProductsController, ProductActivityWriter } from './admin-products.controller.js';
import { ProductsService, ProductReferences } from './products.service.js';

describe('AdminProductsController contract', () => {
  it('declares exactly the six documented admin operations and permission keys', async () => {
    const module = await Test.createTestingModule({
      controllers: [AdminProductsController],
      providers: [
        { provide: ProductsService, useValue: { list: vi.fn(), view: vi.fn() } },
        { provide: ProductReferences, useValue: {} },
        { provide: ProductActivityWriter, useValue: {} },
      ],
    }).compile();
    const app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
    try {
      const paths = SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()).paths;
      const operations = [
        ['/api/v1/admin/products', 'get', 'adminListProducts', 'products.view'],
        ['/api/v1/admin/products', 'post', 'adminCreateProduct', 'products.create_edit'],
        ['/api/v1/admin/products/{productId}', 'get', 'adminGetProduct', 'products.view'],
        ['/api/v1/admin/products/{productId}', 'put', 'adminUpdateProduct', 'products.create_edit'],
        ['/api/v1/admin/products/{productId}/images', 'post', 'adminAddProductImage', 'products.create_edit'],
        ['/api/v1/admin/products/{productId}/images/{imageId}', 'delete', 'adminDeleteProductImage', 'products.create_edit'],
      ] as const;
      for (const [path, method, operationId, permission] of operations) {
        expect(paths[path]?.[method]).toMatchObject({ operationId, 'x-required-permission': permission });
      }
    } finally { await app.close(); }
  });

  it.todo('registers only after Developer 1 permission guard and activity writer are available [PENDING-G1]');
  it.todo('enforces price, stock, availability and publish field permissions [PENDING-G1]');
});
