import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsDateString, IsInt, IsString, Matches, MaxLength, Min, MinLength } from 'class-validator';

export class SeasonInputDto {
  @ApiProperty({ minLength: 1, maxLength: 100 })
  @Transform(({ obj, key }) => (obj as Record<string, unknown>)[key])
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;

  @ApiProperty({ format: 'date' })
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  start_date!: string;

  @ApiProperty({ format: 'date' })
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  end_date!: string;
}

export class SeasonIdParam {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  seasonId!: number;
}

export class SeasonAdminResponse {
  @ApiProperty({ type: String }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ format: 'date' }) start_date!: string;
  @ApiProperty({ format: 'date' }) end_date!: string;
  @ApiProperty({ enum: ['upcoming', 'active', 'ended'] }) status!: string;
  @ApiProperty({ format: 'date-time' }) created_at!: Date;
  @ApiProperty({ format: 'date-time' }) updated_at!: Date;
}
