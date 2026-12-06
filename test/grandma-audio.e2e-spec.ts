import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AdminAudioController } from '../project/src/modules/grandmas/admin-audio.controller.js';
import { ConfigService } from '@nestjs/config';
import { ConfiguredMediaStorage, MediaStorage } from '../project/src/common/storage/media-storage.js';

describe('Grandma audio upload with local storage', () => {
  let app: INestApplication;
  let directory: string;

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), 'monat-audio-e2e-'));
    const module = await Test.createTestingModule({
      controllers: [AdminAudioController],
      providers: [{ provide: MediaStorage, useValue: new ConfiguredMediaStorage(new ConfigService({ STORAGE_PROVIDER: 'local', LOCAL_MEDIA_DIRECTORY: directory, MEDIA_DELIVERY_ORIGIN: 'https://media.example.test/' })) }],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
    if (directory) await rm(directory, { recursive: true, force: true });
  });

  it('stores the uploaded audio at the generated URL and does not store rejected files', async () => {
    const mp3 = Buffer.concat([Buffer.from('fffb9064', 'hex'), Buffer.alloc(8192)]);
    const response = await request(app.getHttpServer()).post('/api/v1/admin/uploads/audio')
      .attach('file', mp3, 'user-supplied.mp3').expect(201);
    const url = new URL((response.body as { url: string }).url);
    const name = basename(url.pathname);
    expect(url.origin).toBe('https://media.example.test');
    expect(url.pathname).toMatch(/^\/audio\/[0-9a-f-]+\.mp3$/);
    expect(await readFile(join(directory, 'audio', name))).toEqual(mp3);

    await request(app.getHttpServer()).post('/api/v1/admin/uploads/audio')
      .attach('file', Buffer.from('not audio'), 'invalid.mp3').expect(415);
    expect(await readdir(join(directory, 'audio'))).toEqual([name]);
  });
});
