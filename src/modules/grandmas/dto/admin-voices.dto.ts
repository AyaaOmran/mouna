import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUrl, Max, MaxLength, Min } from 'class-validator';
import type { VoiceMessage } from '../entities/voice-message.entity.js';

export class VoiceIdParam { @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) voiceMessageId!: number; }

export class VoiceInputDto {
  @ApiProperty({ format: 'uri' }) @Transform(({ obj, key }) => (obj as Record<string, unknown>)[key]) @IsUrl({ require_tld: false, require_protocol: true }) audio_url!: string;
  @ApiProperty({ enum: ['active', 'inactive'] }) @IsIn(['active', 'inactive']) status!: VoiceMessage['status'];
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200 }) @Transform(({ obj, key }) => (obj as Record<string, unknown>)[key]) @IsOptional() @IsString() @MaxLength(200) title?: string | null;
}
