import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { ConfiguredMediaStorage, MediaStorage } from '../../common/storage/media-storage.js';
import { AdminProductImagesUploadController } from './admin-product-images-upload.controller.js';

describe('AdminProductImagesUploadController', () => {
  it('validates image content and size before calling storage', async () => {
    const putImage = vi.fn(async (name: string) => `https://media.example.test/${name}`);
    const module = await Test.createTestingModule({ controllers: [AdminProductImagesUploadController], providers: [{ provide: MediaStorage, useValue: { store: putImage } }] }).compile();
    const app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
    try {
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lXcAAAAASUVORK5CYII=', 'base64');
      const uploaded = await request(app.getHttpServer()).post('/api/v1/admin/uploads/images').attach('file', png, 'image.png').expect(201);
      expect((uploaded.body as { url: string }).url).toMatch(/^https:\/\/media\.example\.test\/images\/[0-9a-f-]+\.png$/);
      await request(app.getHttpServer()).post('/api/v1/admin/uploads/images').attach('file', Buffer.from('not an image'), 'image.png').expect(415);
      await request(app.getHttpServer()).post('/api/v1/admin/uploads/images').attach('file', png, { filename: 'wrong.jpg', contentType: 'image/jpeg' }).expect(415);
      await request(app.getHttpServer()).post('/api/v1/admin/uploads/images').expect(422);
      await request(app.getHttpServer()).post('/api/v1/admin/uploads/images').attach('file', Buffer.alloc(5 * 1024 * 1024 + 1), 'huge.png').expect(413);
      expect(putImage).toHaveBeenCalledTimes(1);
    } finally { await app.close(); }
  });

  it('stores a validated upload through the local adapter', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'monat-upload-'));
    const settings: Record<string, string> = {
      STORAGE_PROVIDER: 'local',
      LOCAL_MEDIA_DIRECTORY: directory,
      MEDIA_DELIVERY_ORIGIN: 'http://localhost:3000/media/',
    };
    const storage = new ConfiguredMediaStorage({ get: (key: string) => settings[key] } as ConfigService);
    const module = await Test.createTestingModule({
      controllers: [AdminProductImagesUploadController],
      providers: [{ provide: MediaStorage, useValue: storage }],
    }).compile();
    const app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
    try {
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lXcAAAAASUVORK5CYII=', 'base64');
      const uploaded = await request(app.getHttpServer()).post('/api/v1/admin/uploads/images').attach('file', png, 'image.png').expect(201);
      expect((uploaded.body as { url: string }).url).toMatch(/^http:\/\/localhost:3000\/media\/images\/[0-9a-f-]+\.png$/);
      const imageDirectories = await readdir(directory);
      const imageFiles = await readdir(join(directory, imageDirectories[0]));
      expect(imageFiles).toHaveLength(1);
      expect(await readFile(join(directory, imageDirectories[0], imageFiles[0]))).toEqual(png);
    } finally {
      await app.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
});
