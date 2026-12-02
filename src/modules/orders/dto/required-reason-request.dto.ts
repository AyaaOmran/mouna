import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class RequiredReasonRequestDto {
  @ApiProperty({ minLength: 1, maxLength: 1000 })
  @Transform(({ obj }) => (obj as Record<string, unknown>).reason)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  reason!: string;
}
