import { ApiProperty } from '@nestjs/swagger';

export class MediaUploadResponse {
  @ApiProperty({ format: 'uri' }) url!: string;
}
