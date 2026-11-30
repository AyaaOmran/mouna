import { Test } from '@nestjs/testing';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { AdminProductImagesUploadController, ProductImageStorage } from './admin-product-images-upload.controller.js';

describe('AdminProductImagesUploadController', () => {
  it('validates image content and size before calling storage', async () => {
    const putImage = vi.fn(async (name: string) => `https://media.example.test/${name}`);
    const module = await Test.createTestingModule({ controllers: [AdminProductImagesUploadController], providers: [{ provide: ProductImageStorage, useValue: { putImage } }] }).compile();
    const app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
    try {
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lXcAAAAASUVORK5CYII=', 'base64');
      const uploaded = await request(app.getHttpServer()).post('/api/v1/admin/uploads/images').attach('file', png, 'image.png').expect(201);
      expect((uploaded.body as { url: string }).url).toMatch(/^https:\/\/media\.example\.test\/[0-9a-f-]+\.png$/);
      await request(app.getHttpServer()).post('/api/v1/admin/uploads/images').attach('file', Buffer.from('not an image'), 'image.png').expect(415);
      await request(app.getHttpServer()).post('/api/v1/admin/uploads/images').attach('file', png, { filename: 'wrong.jpg', contentType: 'image/jpeg' }).expect(415);
      await request(app.getHttpServer()).post('/api/v1/admin/uploads/images').expect(422);
      await request(app.getHttpServer()).post('/api/v1/admin/uploads/images').attach('file', Buffer.alloc(5 * 1024 * 1024 + 1), 'huge.png').expect(413);
      expect(putImage).toHaveBeenCalledTimes(1);
    } finally { await app.close(); }
  });
});
