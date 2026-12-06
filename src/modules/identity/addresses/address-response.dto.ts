import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AddressDeliveryZoneDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'دمشق' })
  name!: string;

  @ApiProperty({ example: 5000 })
  fee!: number;

  @ApiProperty({ example: true })
  is_active!: boolean;

  @ApiPropertyOptional({ example: '1' })
  city_id?: string;
}

export class AddressResponseDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: '1' })
  delivery_zone_id!: string;

  @ApiPropertyOptional({ type: AddressDeliveryZoneDto })
  delivery_zone?: AddressDeliveryZoneDto;

  @ApiProperty({ example: '1' })
  city_id!: string;

  @ApiProperty({ example: 'دمشق' })
  city!: string;

  @ApiProperty({ example: 'شارع الحمرا' })
  street!: string;

  @ApiPropertyOptional({ nullable: true, example: null })
  access_details!: string | null;

  @ApiProperty({ example: '+963900000000' })
  phone!: string;

  @ApiProperty({ example: false })
  is_default!: boolean;

  @ApiProperty({ format: 'date-time' })
  created_at!: Date;

  @ApiProperty({ format: 'date-time' })
  updated_at!: Date;
}
