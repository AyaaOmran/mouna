import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, Matches, Max, Min } from 'class-validator';
import { SUBSCRIPTION_DELIVERY_STATUSES, type SubscriptionDeliveryStatus } from '../entities/subscription-delivery.entity.js';

export class DeliveryId {
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) deliveryId!: number;
}

export class DeliveryQuery {
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) @IsInt() @Min(1) page = 1;
  @ApiPropertyOptional({ default: 20 }) @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @ApiPropertyOptional({ enum: SUBSCRIPTION_DELIVERY_STATUSES }) @IsOptional() @IsIn(SUBSCRIPTION_DELIVERY_STATUSES) status?: SubscriptionDeliveryStatus;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) subscription_id?: number;
  @ApiPropertyOptional({ format: 'date' }) @IsOptional() @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/) date_from?: string;
  @ApiPropertyOptional({ format: 'date' }) @IsOptional() @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/) date_to?: string;
}

export class DeliveryUpdate {
  @ApiProperty({ enum: ['preparing', 'delivered', 'cancelled'] })
  @IsIn(['preparing', 'delivered', 'cancelled'])
  status!: 'preparing' | 'delivered' | 'cancelled';
}
