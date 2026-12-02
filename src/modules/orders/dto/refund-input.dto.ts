import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNumber,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class RefundInputDto {
  @ApiProperty({
    type: Number,
    minimum: 0,
    exclusiveMinimum: true,
    multipleOf: 0.01,
  })
  @Transform(({ obj }) => (obj as Record<string, unknown>).amount)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(99999999.99)
  amount!: number;

  @ApiProperty({ minLength: 1, maxLength: 1000 })
  @Transform(({ obj }) => (obj as Record<string, unknown>).reason)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  reason!: string;
}
