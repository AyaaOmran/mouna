import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createValidationPipe } from '../../common/create-validation-pipe.js';
import { AdminProductsController, ProductActivityWriter } from './admin-products.controller.js';
import { ProductsService } from './products.service.js';

describe('AdminProductsController contract', () => {
  it('declares exactly the six documented admin operations and permission keys', async () => {
    const module = await Test.createTestingModule({
      controllers: [AdminProductsController],
      providers: [
        { provide: ProductsService, useValue: { list: vi.fn(), view: vi.fn() } },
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

  it('returns a string id when adding a product image', async () => {
    const addImage = vi.fn().mockResolvedValue({
      id: 88,
      image_url: 'https://example.com/image.png',
    });
    const module = await Test.createTestingModule({
      controllers: [AdminProductsController],
      providers: [
        { provide: ProductsService, useValue: { addImage } },
        { provide: ProductActivityWriter, useValue: { record: vi.fn() } },
      ],
    }).compile();
    const app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(createValidationPipe());
    await app.init();
    try {
      const response = await request(app.getHttpServer())
        .post('/api/v1/admin/products/7/images')
        .send({ image_url: 'https://example.com/image.png' })
        .expect(201);
      expect(response.body).toEqual({
        id: '88',
        image_url: 'https://example.com/image.png',
      });
      expect(typeof (response.body as { id: string }).id).toBe('string');
      expect(addImage).toHaveBeenCalledWith(
        7,
        'https://example.com/image.png',
        expect.any(Function),
      );
    } finally {
      await app.close();
    }
  });

});
