import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve } from 'node:path';

export type MediaContentType = 'image/jpeg' | 'image/png' | 'image/webp' | 'audio/mpeg' | 'audio/mp4';

export abstract class MediaStorage {
  abstract store(key: string, content: Buffer, type: MediaContentType): Promise<string>;
}

@Injectable()
export class ConfiguredMediaStorage implements MediaStorage, OnModuleDestroy {
  private readonly provider: 'local' | 's3';
  private readonly bucket?: string;
  private readonly directory: string;
  private readonly deliveryOrigin: URL;
  private readonly s3?: S3Client;

  constructor(config: ConfigService) {
    const provider = config.get<string>('STORAGE_PROVIDER') ?? 'local';
    if (provider !== 'local' && provider !== 's3') throw new Error('STORAGE_PROVIDER must be local or s3');
    this.provider = provider;
    this.directory = resolve(config.get<string>('LOCAL_MEDIA_DIRECTORY') ?? 'var/media');

    const originText = config.get<string>('MEDIA_DELIVERY_ORIGIN');
    if (!originText) throw new Error('MEDIA_DELIVERY_ORIGIN is required');
    this.deliveryOrigin = new URL(originText);
    if (!['http:', 'https:'].includes(this.deliveryOrigin.protocol) || this.deliveryOrigin.username || this.deliveryOrigin.password || this.deliveryOrigin.search || this.deliveryOrigin.hash) {
      throw new Error('MEDIA_DELIVERY_ORIGIN must be an HTTP(S) URL without credentials, query, or fragment');
    }
    if (!this.deliveryOrigin.pathname.endsWith('/')) this.deliveryOrigin.pathname += '/';

    if (this.provider === 's3') {
      this.bucket = config.get<string>('S3_BUCKET');
      const region = config.get<string>('S3_REGION');
      if (!this.bucket || !region) throw new Error('S3_BUCKET and S3_REGION are required for S3 storage');
      this.s3 = new S3Client({ region });
    }
  }

  async store(key: string, content: Buffer, type: MediaContentType): Promise<string> {
    if (!/^[a-z0-9][a-z0-9/_-]*\.(jpg|jpeg|png|webp|mp3|m4a)$/i.test(key) || key.split('/').some((part) => !part || part === '.' || part === '..')) {
      throw new Error('Invalid media storage key');
    }
    const extension = key.slice(key.lastIndexOf('.') + 1).toLowerCase();
    const expectedTypes: Record<string, MediaContentType> = {
      jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
      mp3: 'audio/mpeg', m4a: 'audio/mp4',
    };
    const expectedType = expectedTypes[extension];
    if (type !== expectedType) throw new Error('Media content type does not match its extension');

    if (this.provider === 's3') {
      await this.s3!.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: content, ContentType: type }));
    } else {
      const target = resolve(this.directory, key);
      const relativeTarget = relative(this.directory, target);
      if (!relativeTarget || isAbsolute(relativeTarget) || relativeTarget === '..' || relativeTarget.startsWith(`..\\`) || relativeTarget.startsWith('../')) {
        throw new Error('Invalid media storage path');
      }
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, content, { flag: 'wx' });
    }
    return new URL(key.split('/').map(encodeURIComponent).join('/'), this.deliveryOrigin).toString();
  }

  onModuleDestroy(): void {
    this.s3?.destroy();
  }
}
