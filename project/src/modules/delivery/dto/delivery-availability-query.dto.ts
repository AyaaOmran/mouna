import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsDateString,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';

export class DeliveryAvailabilityQueryDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    if (Array.isArray(value)) {
      return value;
    }
    return [value];
  })
  @IsString({ each: true })
  @Matches(/^[1-9]\d*$/, { each: true })
  @ArrayMaxSize(50)
  product_ids?: string[];

  @IsOptional()
  @IsDateString({ strict: true })
  date_from?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  date_to?: string;
}