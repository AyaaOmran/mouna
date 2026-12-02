import { Transform, Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class PublicProductsQuery {
  @ApiPropertyOptional({ default: 1, minimum: 1 }) @Type(() => Number) @IsInt() @Min(1) page = 1;
  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 }) @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @ApiPropertyOptional({ enum: ['regular', 'shipping', 'event'], default: 'regular' })
  @IsOptional() @IsIn(['regular', 'shipping', 'event']) channel?: 'regular' | 'shipping' | 'event';
  @ApiPropertyOptional({ maxLength: 100 }) @IsOptional() @IsString() @MaxLength(100) q?: string;
  @ApiPropertyOptional({ minimum: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) category_id?: number;
  @ApiPropertyOptional({ minimum: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) grandma_id?: number;
  @ApiPropertyOptional({ minimum: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) season_id?: number;
  @ApiPropertyOptional({ enum: ['available', 'made_to_order', 'unavailable'] })
  @IsOptional() @IsIn(['available', 'made_to_order', 'unavailable'])
  availability?: 'available' | 'made_to_order' | 'unavailable';
  @ApiPropertyOptional() @IsOptional()
  @Transform(({ obj }: { obj: Record<string, unknown> }) => {
    const value = obj.is_box;
    return value === 'true' ? true : value === 'false' ? false : value;
  })
  @IsBoolean()
  is_box?: boolean;
  @ApiPropertyOptional({ enum: ['newest', 'price_asc', 'price_desc', 'most_ordered', 'rating'], default: 'newest' })
  @IsOptional() @IsIn(['newest', 'price_asc', 'price_desc', 'most_ordered', 'rating'])
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'most_ordered' | 'rating';
}
