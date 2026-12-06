import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsString, MaxLength, Min, MinLength } from 'class-validator';

export class CategoryInputDto {
  @ApiProperty({ minLength: 1, maxLength: 100 })
  @Transform(({ obj, key }) => (obj as Record<string, unknown>)[key])
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;

  @ApiProperty({ enum: ['active', 'hidden'] })
  @IsIn(['active', 'hidden'])
  status!: 'active' | 'hidden';

  @ApiProperty()
  @Transform(({ obj, key }) => (obj as Record<string, unknown>)[key])
  @IsBoolean()
  allows_shipping!: boolean;
}

export class CategoryIdParam {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  categoryId!: number;
}

export class CategoryAdminResponse {
  @ApiProperty({ type: String }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: ['active', 'hidden'] }) status!: 'active' | 'hidden';
  @ApiProperty() allows_shipping!: boolean;
  @ApiProperty({ format: 'date-time' }) created_at!: Date;
  @ApiProperty({ format: 'date-time' }) updated_at!: Date;
}
