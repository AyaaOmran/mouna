import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';

export class ShipmentInputDto {
  @ApiProperty({ minLength: 1, maxLength: 100 })
  @Transform(({ obj }) => (obj as Record<string, unknown>).tracking_number)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  tracking_number!: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 100 })
  @Transform(({ obj }) => (obj as Record<string, unknown>).shipping_company_name)
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(100)
  shipping_company_name?: string | null;
}
