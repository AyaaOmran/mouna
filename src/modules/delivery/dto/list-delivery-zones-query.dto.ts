import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';

export class ListDeliveryZonesQueryDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    return value;
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  city_id?: number;
}
