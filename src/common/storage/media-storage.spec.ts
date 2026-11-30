import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfiguredMediaStorage } from './media-storage.js';

const s3 = vi.hoisted(() => ({ send: vi.fn(), configurations: [] as unknown[] }));
vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: class {
    send = s3.send;
    constructor(config: unknown) { s3.configurations.push(config); }
    destroy() {}
  },
  PutObjectCommand: class {
    constructor(readonly input: unknown) {}
  },
}));

describe('ConfiguredMediaStorage', () => {
  let directory: string;

  afterEach(async () => {
    if (directory) await rm(directory, { recursive: true, force: true });
    directory = '';
    s3.send.mockReset();
    s3.configurations.length = 0;
  });

  it('stores images under the local media root and returns a stable URL', async () => {
    directory = await mkdtemp(join(tmpdir(), 'monat-media-'));
    const settings: Record<string, string> = {
      STORAGE_PROVIDER: 'local',
      LOCAL_MEDIA_DIRECTORY: directory,
      MEDIA_DELIVERY_ORIGIN: 'http://localhost:3000/media/',
    };
    const storage = new ConfiguredMediaStorage({ get: (key: string) => settings[key] } as ConfigService);
    const bytes = Buffer.from('png bytes');
    const url = await storage.store('images/test-file.png', bytes, 'image/png');

    expect(url).toBe('http://localhost:3000/media/images/test-file.png');
    expect(await readFile(join(directory, 'images', 'test-file.png'))).toEqual(bytes);
  });

  it('rejects path traversal and mismatched content types', async () => {
    directory = await mkdtemp(join(tmpdir(), 'monat-media-'));
    const settings: Record<string, string> = {
      STORAGE_PROVIDER: 'local',
      LOCAL_MEDIA_DIRECTORY: directory,
      MEDIA_DELIVERY_ORIGIN: 'http://localhost:3000/media/',
    };
    const storage = new ConfiguredMediaStorage({ get: (key: string) => settings[key] } as ConfigService);

    await expect(storage.store('../outside.png', Buffer.from('x'), 'image/png')).rejects.toThrow('Invalid media storage key');
    await expect(storage.store('images/test.png', Buffer.from('x'), 'image/jpeg')).rejects.toThrow('does not match');
  });

  it('writes to S3 using the configured bucket and region', async () => {
    const settings: Record<string, string> = {
      STORAGE_PROVIDER: 's3',
      S3_BUCKET: 'monat-media',
      S3_REGION: 'eu-central-1',
      MEDIA_DELIVERY_ORIGIN: 'https://cdn.example.test/',
    };
    const storage = new ConfiguredMediaStorage({ get: (key: string) => settings[key] } as ConfigService);
    const bytes = Buffer.from('jpeg bytes');
    const url = await storage.store('images/test-image.jpg', bytes, 'image/jpeg');

    expect(s3.configurations).toEqual([{ region: 'eu-central-1' }]);
    expect(s3.send).toHaveBeenCalledWith(expect.objectContaining({
      input: { Bucket: 'monat-media', Key: 'images/test-image.jpg', Body: bytes, ContentType: 'image/jpeg' },
    }));
    expect(url).toBe('https://cdn.example.test/images/test-image.jpg');
  });
});
