import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsString, MaxLength, ValidateIf } from 'class-validator';

export const FULFILLMENT_STATUSES = [
  'preparing',
  'ready',
  'out_for_delivery',
  'delivered',
] as const;

export type FulfillmentStatus = (typeof FULFILLMENT_STATUSES)[number];

export class OrderStatusUpdateRequestDto {
  @ApiProperty({ enum: FULFILLMENT_STATUSES })
  @Transform(({ obj }) => (obj as Record<string, unknown>).status)
  @IsString()
  @IsIn(FULFILLMENT_STATUSES)
  status!: FulfillmentStatus;

  @ApiPropertyOptional({ maxLength: 1000 })
  @Transform(({ obj }) => (obj as Record<string, unknown>).note)
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(1000)
  note?: string;
}
