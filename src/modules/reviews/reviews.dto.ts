import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsInt, IsObject, IsString, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';

export class OrderItemReviewInputDto {
  @ApiProperty({ type: String })
  @Type(() => Object)
  @IsString()
  order_item_id!: string;

  @ApiProperty({ type: 'integer', minimum: 1, maximum: 5 })
  @Type(() => Object)
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @ApiPropertyOptional({ type: String, maxLength: 2000 })
  @Type(() => Object)
  @ValidateIf((_input: OrderItemReviewInputDto, comment: unknown) => comment !== undefined)
  @IsString()
  @MaxLength(2000)
  comment?: string;
}

export class OrderReviewsInputDto {
  @ApiProperty({ type: () => [OrderItemReviewInputDto], minItems: 1 })
  @IsArray()
  @ArrayMinSize(1)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => OrderItemReviewInputDto)
  reviews!: OrderItemReviewInputDto[];
}

export class ReviewResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() order_item_id!: string;
  @ApiProperty() product_id!: string;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 5 }) rating!: number;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 2000 }) comment?: string | null;
  @ApiProperty({ format: 'date-time' }) published_at!: string;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
  @ApiPropertyOptional({ format: 'date-time' }) updated_at?: string;
}
