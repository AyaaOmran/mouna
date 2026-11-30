import { Controller, HttpException, HttpStatus, Inject, PayloadTooLargeException, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiCreatedResponse, ApiExtension, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { fileTypeFromBuffer } from 'file-type';
import { randomUUID } from 'node:crypto';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
type ImageType = 'image/jpeg' | 'image/png' | 'image/webp';

function tooLarge(): HttpException { return new HttpException({ code: 'PAYLOAD_TOO_LARGE', message: 'حجم الملف كبير جداً' }, HttpStatus.PAYLOAD_TOO_LARGE); }

class ImageFileInterceptor extends FileInterceptor('file', { limits: { fileSize: MAX_IMAGE_BYTES + 1 } }) {
  async intercept(context: ExecutionContext, next: CallHandler) {
    try { return await super.intercept(context, next); }
    catch (error) { if (error instanceof PayloadTooLargeException) throw tooLarge(); throw error; }
  }
}

// TODO(shared): replace with the approved StorageModule image port [PENDING-G5]
export abstract class ProductImageStorage {
  abstract putImage(name: string, content: Buffer, type: ImageType): Promise<string>;
}

class MediaUploadResponse { @ApiProperty({ format: 'uri' }) url!: string; }

// TODO(dev1): register only after the permission guard is available [PENDING-G1]
@ApiTags('Admin - Catalog') @ApiBearerAuth() @Controller('admin/uploads')
export class AdminProductImagesUploadController {
  constructor(@Inject(ProductImageStorage) private readonly storage: ProductImageStorage) {}

  @Post('images') @ApiOperation({ operationId: 'adminUploadProductImage' }) @ApiExtension('x-required-permission', 'products.create_edit')
  @ApiConsumes('multipart/form-data') @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
  @ApiCreatedResponse({ type: MediaUploadResponse }) @UseInterceptors(ImageFileInterceptor)
  async upload(@UploadedFile() file?: { buffer: Buffer; size: number; mimetype: string }): Promise<MediaUploadResponse> {
    if (!file) throw new HttpException({ code: 'VALIDATION_ERROR', message: 'الملف مطلوب' }, HttpStatus.UNPROCESSABLE_ENTITY);
    if (file.size > MAX_IMAGE_BYTES) throw tooLarge();
    const detected = await fileTypeFromBuffer(file.buffer).catch(() => undefined);
    const type = detected?.mime;
    if ((type !== 'image/jpeg' && type !== 'image/png' && type !== 'image/webp') || type !== file.mimetype) {
      throw new HttpException({ code: 'UNSUPPORTED_MEDIA_TYPE', message: 'نوع الملف غير مدعوم' }, HttpStatus.UNSUPPORTED_MEDIA_TYPE);
    }
    const extension = type === 'image/jpeg' ? 'jpg' : type === 'image/png' ? 'png' : 'webp';
    return { url: await this.storage.putImage(`${randomUUID()}.${extension}`, file.buffer, type) };
  }
}
