import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class PublicProductsQuery {
  @Type(() => Number) @IsInt() @Min(1) page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @IsOptional() @IsIn(['regular', 'shipping', 'event']) channel?: 'regular' | 'shipping' | 'event';
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) category_id?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) grandma_id?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) season_id?: number;
  @IsOptional() @IsIn(['available', 'made_to_order', 'unavailable'])
  availability?: 'available' | 'made_to_order' | 'unavailable';
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => value === 'true' ? true : value === 'false' ? false : value)
  @IsBoolean()
  is_box?: boolean;
  @IsOptional() @IsIn(['newest', 'price_asc', 'price_desc', 'most_ordered', 'rating'])
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'most_ordered' | 'rating';
}
