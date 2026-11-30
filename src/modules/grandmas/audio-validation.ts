import { HttpException, HttpStatus } from '@nestjs/common';
import { fileTypeFromBuffer } from 'file-type';

export const MAX_AUDIO_BYTES = 20 * 1024 * 1024;
export type AudioContentType = 'audio/mpeg' | 'audio/mp4';

export function audioTooLarge(): HttpException {
  return new HttpException({ code: 'PAYLOAD_TOO_LARGE', message: 'حجم الملف كبير جداً' }, HttpStatus.PAYLOAD_TOO_LARGE);
}

export async function validateAudio(content: Buffer, declaredType: string): Promise<AudioContentType> {
  if (content.length > MAX_AUDIO_BYTES) throw audioTooLarge();
  let detected: Awaited<ReturnType<typeof fileTypeFromBuffer>>;
  try { detected = await fileTypeFromBuffer(content); } catch { detected = undefined; }
  const contentType = detected?.ext === 'mp3' ? 'audio/mpeg' : detected?.ext === 'm4a' ? 'audio/mp4' : undefined;
  if (!contentType || declaredType !== contentType) {
    throw new HttpException({ code: 'UNSUPPORTED_MEDIA_TYPE', message: 'نوع الملف غير مدعوم' }, HttpStatus.UNSUPPORTED_MEDIA_TYPE);
  }
  return contentType;
}
