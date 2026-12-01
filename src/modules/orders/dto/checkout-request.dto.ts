import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ORDER_TYPES, type OrderType } from '../entities/order-enums.js';
import {
  EventDetailInputDto,
  GiftDetailInputDto,
  OrderItemInputDto,
  ShippingDetailInputDto,
} from './checkout-nested.dto.js';

export class CheckoutRequestDto {
  @IsEnum(ORDER_TYPES)
  order_type!: OrderType;

  @ValidateNested({ each: true })
  @Type(() => OrderItemInputDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  items!: OrderItemInputDto[];

  @IsOptional()
  @IsInt()
  @Min(1)
  address_id?: number;

  @IsOptional()
  @IsString()
  delivery_date?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  delivery_period_id?: number;

  @IsOptional()
  @IsBoolean()
  is_gift?: boolean;

  @IsOptional()
  @ValidateNested()
  @Type(() => GiftDetailInputDto)
  gift?: GiftDetailInputDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => ShippingDetailInputDto)
  shipping?: ShippingDetailInputDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => EventDetailInputDto)
  event?: EventDetailInputDto;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  customer_notes?: string;
}