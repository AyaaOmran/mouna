import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { EVENT_TYPES, type EventType } from '../entities/order-enums.js';

export class OrderItemInputDto {
  @IsInt()
  @Min(1)
  product_id!: number;

  @IsNumber()
  @Min(0.01)
  quantity!: number;
}

export class GiftDetailInputDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  recipient_name?: string;

  @IsOptional()
  @IsString()
  @Length(6, 20)
  recipient_phone?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  recipient_delivery_zone_id?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  recipient_address?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  wrapping_type!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  card_message?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  sender_name?: string;

  @IsBoolean()
  hide_sender!: boolean;
}

export class ShippingDetailInputDto {
  @IsInt()
  @Min(1)
  shipping_country_id!: number;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  recipient_city!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  recipient_name!: string;

  @IsString()
  @Length(6, 20)
  recipient_phone!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(500)
  recipient_address!: string;

  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  preferred_send_date!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  shipping_notes?: string;
}

export class EventDetailInputDto {
  @IsEnum(EVENT_TYPES)
  event_type!: EventType;

  @IsString()
  event_date!: string;

  @IsString()
  @Length(5, 5)
  event_time!: string;

  @IsInt()
  @Min(1)
  guests_count!: number;

  @IsInt()
  @Min(1)
  delivery_zone_id!: number;

  @IsString()
  @MinLength(1)
  @MaxLength(500)
  event_address!: string;

  @IsString()
  @Length(6, 20)
  contact_phone!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  special_notes?: string;
}