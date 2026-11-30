import { Controller, HttpException, HttpStatus, Inject, Injectable, PayloadTooLargeException, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiCreatedResponse, ApiExtension, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import { audioTooLarge, MAX_AUDIO_BYTES, validateAudio } from './audio-validation.js';
import { GrandmaAudioStorage } from './grandma-audio-storage.js';

@Injectable()
class AudioFileInterceptor extends FileInterceptor('file', { limits: { fileSize: MAX_AUDIO_BYTES + 1 } }) {
  async intercept(context: ExecutionContext, next: CallHandler) {
    try { return await super.intercept(context, next); }
    catch (error) { if (error instanceof PayloadTooLargeException) throw audioTooLarge(); throw error; }
  }
}

class MediaUploadResponse {
  @ApiProperty({ format: 'uri' }) url!: string;
}

// TODO(dev1): register only after the permission guard is available [PENDING-G1]
// TODO(shared): connect the production and development storage adapters [PENDING-G5]
@ApiTags('Admin - Grandmas')
@ApiBearerAuth()
@Controller('admin/uploads')
export class AdminAudioController {
  constructor(@Inject(GrandmaAudioStorage) private readonly storage: GrandmaAudioStorage) {}

  @Post('audio')
  @ApiOperation({ operationId: 'adminUploadGrandmaAudio' })
  @ApiExtension('x-required-permission', 'grandmas.create_edit')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
  @ApiCreatedResponse({ type: MediaUploadResponse })
  @UseInterceptors(AudioFileInterceptor)
  async upload(@UploadedFile() file?: { buffer: Buffer; size: number; mimetype: string }): Promise<MediaUploadResponse> {
    if (!file) throw new HttpException({ code: 'VALIDATION_ERROR', message: 'الملف مطلوب' }, HttpStatus.UNPROCESSABLE_ENTITY);
    if (file.size > MAX_AUDIO_BYTES) throw audioTooLarge();
    const contentType = await validateAudio(file.buffer, file.mimetype);
    const extension = contentType === 'audio/mpeg' ? 'mp3' : 'm4a';
    const url = await this.storage.putAudio(`${randomUUID()}.${extension}`, file.buffer, contentType);
    return { url };
  }
}
