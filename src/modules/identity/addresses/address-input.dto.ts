import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, IsString, Length, MaxLength, Min } from 'class-validator';

export class AddressInputDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  delivery_zone_id!: number;

  @ApiProperty({ example: 'دمشق', maxLength: 100 })
  @IsString()
  @Length(1, 100)
  city!: string;

  @ApiProperty({ example: 'شارع الحمرا', maxLength: 255 })
  @IsString()
  @Length(1, 255)
  street!: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  access_details?: string | null;

  @ApiProperty({ example: '+963900000000', minLength: 6, maxLength: 20 })
  @IsString()
  @Length(6, 20)
  phone!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  is_default?: boolean;
}
