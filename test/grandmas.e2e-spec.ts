import { UnprocessableEntityException, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDataSourceOptions } from '../project/src/database/database.config.js';
import { Grandma } from '../project/src/modules/grandmas/entities/grandma.entity.js';
import { Recipe } from '../project/src/modules/grandmas/entities/recipe.entity.js';
import { VoiceMessage } from '../project/src/modules/grandmas/entities/voice-message.entity.js';
import { GrandmasModule } from '../project/src/modules/grandmas/grandmas.module.js';
import { GrandmasService } from '../project/src/modules/grandmas/grandmas.service.js';
import { GrandmaActivityWriter } from '../project/src/modules/grandmas/admin-grandmas.controller.js';
import { VoicePageUrl } from '../project/src/modules/grandmas/voice-page-url.js';
import { MediaStorage } from '../project/src/common/storage/media-storage.js';
import type { NextFunction, Request, Response } from 'express';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';

const databaseConfigured = process.env.NODE_ENV === 'test' && Boolean(process.env.DB_DATABASE?.endsWith('_test'))
  && Boolean(process.env.DB_HOST) && Boolean(process.env.DB_USERNAME) && process.env.DB_PASSWORD !== undefined;
if (process.env.MONAT_REQUIRE_DB === '1' && !databaseConfigured) throw new Error('Grandmas E2E requires a configured test database');

(databaseConfigured ? describe : describe.skip)('Grandmas public list', () => {
  let app: INestApplication;
  let preparedApp: INestApplication;
  let dataSource: DataSource;
  const ids: number[] = [];
  const voiceIds: number[] = [];
  const uploaded: Array<{ name: string; contentType: string }> = [];
  const name = `grandma-e2e-${Date.now()}-${process.pid}`;

  beforeAll(async () => {
    vi.stubEnv('PUBLIC_WEB_ORIGIN', 'https://website.example.test');
    vi.stubEnv('MEDIA_DELIVERY_ORIGIN', 'https://media.example.test/');
    const module = await Test.createTestingModule({
      imports: [TypeOrmModule.forRoot({ ...createDataSourceOptions(), entities: [Grandma, Recipe, VoiceMessage] }), GrandmasModule],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true,
      transformOptions: { enableImplicitConversion: true }, exceptionFactory: () => new UnprocessableEntityException() }));
    await app.init();
    dataSource = app.get(DataSource);
    const repository = dataSource.getRepository(Grandma);
    for (const status of ['active', 'unavailable', 'pending'] as const) {
      const grandma = await repository.save(repository.create({ name, status, admin_phone: 'secret', is_grandma_of_month: status === 'active' }));
      ids.push(grandma.id);
    }

    const preparedModule = await Test.createTestingModule({
      imports: [TypeOrmModule.forRoot({ ...createDataSourceOptions(), entities: [Grandma, Recipe, VoiceMessage] }), GrandmasModule],
    }).overrideProvider(GrandmaActivityWriter).useValue({ record: async () => {} })
      .overrideProvider(VoicePageUrl).useValue({ forUuid: (uuid: string) => `https://example.com/${uuid}` })
      .overrideProvider(MediaStorage).useValue({
        store: async (key: string, _content: Buffer, contentType: string) => {
          const name = key.slice('audio/'.length);
          uploaded.push({ name, contentType });
          return `https://example.com/media/${name}`;
        },
      }).compile();
    preparedApp = preparedModule.createNestApplication();
    preparedApp.setGlobalPrefix('api/v1');
    preparedApp.use((req: Request, _res: Response, next: NextFunction) => {
      Object.assign(req, { user: { id: 1, role: 'super_admin' } });
      next();
    });
    preparedApp.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true,
      transformOptions: { enableImplicitConversion: true }, exceptionFactory: () => new UnprocessableEntityException() }));
    await preparedApp.init();
  });

  afterAll(async () => {
    if (preparedApp) await preparedApp.close();
    if (dataSource?.isInitialized && voiceIds.length) await dataSource.getRepository(VoiceMessage).delete({ id: In(voiceIds) });
    if (dataSource?.isInitialized && ids.length) await dataSource.getRepository(Recipe).delete({ grandma_id: In(ids) });
    if (dataSource?.isInitialized && ids.length) await dataSource.getRepository(Grandma).delete({ id: In(ids) });
    if (app) await app.close();
    vi.unstubAllEnvs();
  });

  it('returns documented public statuses without admin-only fields', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/grandmas').query({ q: name }).expect(200);
    const body = response.body as { data: Array<{ id: string; status: string }>; meta: { total: number } };
    expect(body.meta.total).toBe(2);
    expect(body.data.map((item) => item.status)).toEqual(['active', 'unavailable']);
    expect(body.data.every((item) => typeof item.id === 'string')).toBe(true);
    for (const item of body.data) expect(item).not.toHaveProperty('admin_phone');
  });

  it('filters grandma of the month and rejects invalid list parameters', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/grandmas').query({ q: name, is_grandma_of_month: 'true' }).expect(200);
    expect((response.body as { data: unknown[] }).data).toHaveLength(1);
    await request(app.getHttpServer()).get('/api/v1/grandmas?is_grandma_of_month=invalid').expect(422);
    await request(app.getHttpServer()).get('/api/v1/grandmas?page=0').expect(422);
  });

  it('rejects IDs outside PostgreSQL integer range before querying', async () => {
    await request(app.getHttpServer()).get('/api/v1/grandmas/2147483648').expect(422);
    await request(preparedApp.getHttpServer()).get('/api/v1/admin/grandmas/2147483648').expect(422);
    await request(preparedApp.getHttpServer()).put('/api/v1/admin/recipes/2147483648').send({ title: 'وصفة' }).expect(422);
    await request(preparedApp.getHttpServer()).get('/api/v1/admin/voice-messages/2147483648/qr').expect(422);
  });

  it('serializes concurrent grandma-of-month updates', async () => {
    const service = app.get(GrandmasService);
    const audit = async () => {};
    try {
      await Promise.all([service.setOfMonth(ids[0], audit), service.setOfMonth(ids[1], audit)]);
      const selected = await dataSource.getRepository(Grandma).findBy({ is_grandma_of_month: true });
      expect(selected).toHaveLength(1);
      expect([ids[0], ids[1]]).toContain(selected[0].id);
    } finally {
      await service.setOfMonth(ids[0], audit);
    }
  });

  it('rolls back a grandma-of-month change when audit fails', async () => {
    const service = app.get(GrandmasService);
    const repository = dataSource.getRepository(Grandma);
    const before = await repository.findOneByOrFail({ is_grandma_of_month: true });
    await expect(service.setOfMonth(ids[1], async () => { throw new Error('audit failed'); })).rejects.toThrow('audit failed');
    const after = await repository.findBy({ is_grandma_of_month: true });
    expect(after.map((grandma) => grandma.id)).toEqual([before.id]);
  });

  it('handles voice UUIDs and public detail without exposing private fields', async () => {
    const payload = { audio_url: 'https://example.com/audio.mp3', status: 'active', title: 'رسالة' };
    const created = await request(preparedApp.getHttpServer()).post(`/api/v1/admin/grandmas/${ids[0]}/voice-messages`).send(payload).expect(201);
    const voice = created.body as { id: string; uuid: string; public_url: string; grandma_id: string };
    expect(typeof voice.id).toBe('string');
    expect(typeof voice.grandma_id).toBe('string');
    const voiceId = Number(voice.id);
    voiceIds.push(voiceId);
    expect(voice.public_url).toBe(`https://example.com/${voice.uuid}`);
    const realPublicVoice = await request(app.getHttpServer()).get(`/api/v1/voice-messages/${voice.uuid}`).expect(200);
    expect(realPublicVoice.body).toMatchObject({ uuid: voice.uuid, public_url: `https://website.example.test/voice/${voice.uuid}` });
    expect(typeof realPublicVoice.body.grandma?.id).toBe('string');
    const realDetail = await request(app.getHttpServer()).get(`/api/v1/grandmas/${ids[0]}`).expect(200);
    expect(typeof realDetail.body.id).toBe('string');
    expect(realDetail.body.recipes.every((recipe: { id: unknown; grandma_id: unknown }) => typeof recipe.id === 'string' && typeof recipe.grandma_id === 'string')).toBe(true);
    expect(realDetail.body.voice_messages.every((item: { grandma: { id: unknown } }) => typeof item.grandma.id === 'string')).toBe(true);
    expect((realDetail.body as { voice_messages: Array<{ public_url: string }> }).voice_messages.map((item) => item.public_url)).toContain(`https://website.example.test/voice/${voice.uuid}`);
    const qr = await request(preparedApp.getHttpServer()).get(`/api/v1/admin/voice-messages/${voice.id}/qr`).expect('Content-Type', /image\/png/).expect('Content-Disposition', /attachment/).expect(200);
    const image = PNG.sync.read(qr.body as Buffer);
    expect(jsQR(new Uint8ClampedArray(image.data), image.width, image.height)?.data).toBe(voice.public_url);
    await request(preparedApp.getHttpServer()).get('/api/v1/admin/voice-messages/2147483647/qr').expect(404);
    const detail = await request(preparedApp.getHttpServer()).get(`/api/v1/grandmas/${ids[0]}`).expect(200);
    expect(detail.body).not.toHaveProperty('admin_phone');
    expect((detail.body as { voice_messages: Array<{ uuid: string }> }).voice_messages.map((item) => item.uuid)).toContain(voice.uuid);
    const publicVoice = await request(preparedApp.getHttpServer()).get(`/api/v1/voice-messages/${voice.uuid}`).expect(200);
    expect(publicVoice.body).not.toHaveProperty('id');
    await request(preparedApp.getHttpServer()).put(`/api/v1/admin/voice-messages/${voice.id}`)
      .send({ ...payload, uuid: '00000000-0000-4000-8000-000000000000' }).expect(422);
    await request(preparedApp.getHttpServer()).put(`/api/v1/admin/voice-messages/${voice.id}`)
      .send({ ...payload, grandma_id: ids[1] }).expect(422);
    await request(preparedApp.getHttpServer()).get(`/api/v1/grandmas/${ids[2]}`).expect(404);
    const updated = await request(preparedApp.getHttpServer()).put(`/api/v1/admin/voice-messages/${voice.id}`).send({ ...payload, status: 'inactive' }).expect(200);
    expect(typeof updated.body.id).toBe('string');
    expect(typeof updated.body.grandma_id).toBe('string');
    expect((updated.body as { uuid: string }).uuid).toBe(voice.uuid);
    await request(preparedApp.getHttpServer()).get(`/api/v1/voice-messages/${voice.uuid}`).expect(404);
    await request(preparedApp.getHttpServer()).get('/api/v1/voice-messages/not-a-uuid').expect(404);
  });

  it('returns grandma.id as a string on public voice-message endpoint', async () => {
    const payload = { audio_url: 'https://example.com/audio-second.mp3', status: 'active', title: 'رسالة ثانية' };
    const created = await request(preparedApp.getHttpServer()).post(`/api/v1/admin/grandmas/${ids[0]}/voice-messages`).send(payload).expect(201);
    const voice = created.body as { id: string; uuid: string };
    voiceIds.push(Number(voice.id));
    const response = await request(app.getHttpServer()).get(`/api/v1/voice-messages/${voice.uuid}`).expect(200);
    expect(typeof response.body.grandma?.id).toBe('string');
  });

  it('preserves a recipe when its audit fails during deletion', async () => {
    const service = app.get(GrandmasService);
    const recipe = await service.createRecipe(ids[0], { title: 'وصفة اختبار' }, async () => {});
    await expect(service.deleteRecipe(recipe.id, async () => { throw new Error('audit failed'); })).rejects.toThrow('audit failed');
    expect(await dataSource.getRepository(Recipe).findOneBy({ id: recipe.id })).not.toBeNull();
    let auditedId: number | undefined;
    await service.deleteRecipe(recipe.id, async (_manager, entity) => { auditedId = entity.id; });
    expect(auditedId).toBe(recipe.id);
  });

  it('validates audio content and upload size before writing to storage', async () => {
    const mp3 = Buffer.alloc(8192);
    Buffer.from('fffb9064', 'hex').copy(mp3);
    const m4a = Buffer.alloc(8192);
    Buffer.from('00000018667479704d344120000000004d34412069736f6d', 'hex').copy(m4a);
    const first = await request(preparedApp.getHttpServer()).post('/api/v1/admin/uploads/audio').attach('file', mp3, 'original.mp3').expect(201);
    expect((first.body as { url: string }).url).toMatch(/^https:\/\/example\.com\/media\/[0-9a-f-]+\.mp3$/);
    await request(preparedApp.getHttpServer()).post('/api/v1/admin/uploads/audio').attach('file', m4a, 'original.m4a').expect(201);
    expect(uploaded.map((item) => item.contentType)).toEqual(['audio/mpeg', 'audio/mp4']);
    await request(preparedApp.getHttpServer()).post('/api/v1/admin/uploads/audio').attach('file', Buffer.from('not audio'), 'fake.mp3').expect(415);
    await request(preparedApp.getHttpServer()).post('/api/v1/admin/uploads/audio').attach('file', mp3, { filename: 'mismatch.m4a', contentType: 'audio/mp4' }).expect(415);
    await request(preparedApp.getHttpServer()).post('/api/v1/admin/uploads/audio').expect(422);
    const atLimit = Buffer.alloc(20 * 1024 * 1024);
    mp3.copy(atLimit);
    await request(preparedApp.getHttpServer()).post('/api/v1/admin/uploads/audio').attach('file', atLimit, 'limit.mp3').expect(201);
    await request(preparedApp.getHttpServer()).post('/api/v1/admin/uploads/audio').attach('file', Buffer.alloc(20 * 1024 * 1024 + 1), 'large.mp3').expect(413);
    const oversized = await request(preparedApp.getHttpServer()).post('/api/v1/admin/uploads/audio').attach('file', Buffer.alloc(20 * 1024 * 1024 + 2), 'large.mp3').expect(413);
    expect(oversized.body).toMatchObject({ code: 'PAYLOAD_TOO_LARGE', message: 'حجم الملف كبير جداً' });
    expect(uploaded).toHaveLength(3);
  });

  it('exercises prepared admin grandma and recipe operations', async () => {
    const input = { name: `admin-${name}`, status: 'active', admin_phone: '123456' };
    const created = await request(preparedApp.getHttpServer()).post('/api/v1/admin/grandmas').send(input).expect(201);
    const id = (created.body as { id: string }).id;
    const idNumber = Number(id);
    ids.push(idNumber);
    expect(typeof id).toBe('string');
    expect(created.body).toMatchObject(input);
    const updated = await request(preparedApp.getHttpServer()).put(`/api/v1/admin/grandmas/${id}`).send({ ...input, status: 'unavailable' }).expect(200);
    expect(typeof updated.body.id).toBe('string');
    expect(updated.body).toMatchObject({ status: 'unavailable' });
    const recipe = await request(preparedApp.getHttpServer()).post(`/api/v1/admin/grandmas/${id}/recipes`).send({ title: 'وصفة', content: 'نص' }).expect(201);
    const recipeId = (recipe.body as { id: string }).id;
    expect(typeof recipeId).toBe('string');
    expect(typeof recipe.body.grandma_id).toBe('string');
    await request(preparedApp.getHttpServer()).put(`/api/v1/admin/recipes/${recipeId}`).send({ title: 'وصفة جديدة' }).expect(200);
    const list = await request(preparedApp.getHttpServer()).get(`/api/v1/admin/grandmas/${id}/recipes`).expect(200);
    expect((list.body as Array<{ id: string; grandma_id: string }>).every((item) => typeof item.id === 'string' && typeof item.grandma_id === 'string')).toBe(true);
    expect((list.body as Array<{ id: string }>).map((item) => item.id)).toContain(recipeId);
    await request(preparedApp.getHttpServer()).delete(`/api/v1/admin/recipes/${recipeId}`).expect(204);
    await request(preparedApp.getHttpServer()).get('/api/v1/admin/grandmas/2147483647').expect(404);
    await request(preparedApp.getHttpServer()).post('/api/v1/admin/grandmas').send({ name: 12, status: 'active' }).expect(422);
    await request(preparedApp.getHttpServer()).post('/api/v1/admin/grandmas').send({ ...input, story: 12 }).expect(422);
    await request(preparedApp.getHttpServer()).post('/api/v1/admin/grandmas').send({ ...input, admin_phone: 123456 }).expect(422);
    await request(preparedApp.getHttpServer()).post('/api/v1/admin/grandmas').send({ ...input, order_hours_from: '25:00' }).expect(422);
  });

  it('documents the prepared operations and their permission metadata', () => {
    const document = SwaggerModule.createDocument(preparedApp, new DocumentBuilder().addBearerAuth().build());
    const operations = [
      ['/api/v1/grandmas', 'get', 'listGrandmas', undefined, '200'],
      ['/api/v1/grandmas/{grandmaId}', 'get', 'getGrandma', undefined, '200'],
      ['/api/v1/voice-messages/{voiceMessageUuid}', 'get', 'getVoiceMessageByUuid', undefined, '200'],
      ['/api/v1/admin/grandmas', 'get', 'adminListGrandmas', 'grandmas.view', '200'],
      ['/api/v1/admin/grandmas', 'post', 'adminCreateGrandma', 'grandmas.create_edit', '201'],
      ['/api/v1/admin/grandmas/{grandmaId}', 'get', 'adminGetGrandma', 'grandmas.view', '200'],
      ['/api/v1/admin/grandmas/{grandmaId}', 'put', 'adminUpdateGrandma', 'grandmas.create_edit', '200'],
      ['/api/v1/admin/grandmas/{grandmaId}/grandma-of-month', 'put', 'adminSetGrandmaOfMonth', 'grandmas.set_of_month', '200'],
      ['/api/v1/admin/grandmas/{grandmaId}/recipes', 'get', 'adminListRecipes', 'grandmas.view', '200'],
      ['/api/v1/admin/grandmas/{grandmaId}/recipes', 'post', 'adminCreateRecipe', 'grandmas.create_edit', '201'],
      ['/api/v1/admin/recipes/{recipeId}', 'put', 'adminUpdateRecipe', 'grandmas.create_edit', '200'],
      ['/api/v1/admin/recipes/{recipeId}', 'delete', 'adminDeleteRecipe', 'grandmas.create_edit', '204'],
      ['/api/v1/admin/grandmas/{grandmaId}/voice-messages', 'get', 'adminListVoiceMessages', 'grandmas.view', '200'],
      ['/api/v1/admin/grandmas/{grandmaId}/voice-messages', 'post', 'adminCreateVoiceMessage', 'grandmas.create_edit', '201'],
      ['/api/v1/admin/voice-messages/{voiceMessageId}', 'put', 'adminUpdateVoiceMessage', 'grandmas.create_edit', '200'],
      ['/api/v1/admin/voice-messages/{voiceMessageId}/qr', 'get', 'adminDownloadVoiceMessageQr', 'grandmas.view', '200'],
      ['/api/v1/admin/uploads/audio', 'post', 'adminUploadGrandmaAudio', 'grandmas.create_edit', '201'],
    ] as const;

    for (const [path, method, operationId, permission, success] of operations) {
      const operation = document.paths[path]?.[method];
      expect(operation?.operationId).toBe(operationId);
      expect(operation?.['x-required-permission']).toBe(permission);
      expect(operation?.responses).toHaveProperty(success);
    }
    expect(document.components?.schemas?.PublicVoiceResponse).toMatchObject({
      required: expect.arrayContaining(['uuid', 'audio_url', 'public_url', 'grandma']),
    });
    expect(document.components?.schemas?.GrandmaResponse).toMatchObject({
      required: expect.arrayContaining(['id', 'name', 'status', 'is_grandma_of_month']),
    });
  });

});
