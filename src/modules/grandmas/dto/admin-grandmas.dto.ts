import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUrl, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import type { Grandma } from '../entities/grandma.entity.js';

export class GrandmaInputDto {
  @ApiProperty({ minLength: 1, maxLength: 100 })
  @Transform(({ obj, key }) => (obj as Record<string, unknown>)[key])
  @IsString() @MinLength(1) @MaxLength(100) name!: string;

  @ApiProperty({ enum: ['pending', 'active', 'unavailable'] })
  @IsIn(['pending', 'active', 'unavailable']) status!: Grandma['status'];

  @ApiPropertyOptional({ format: 'uri' }) @Transform(({ obj, key }) => (obj as Record<string, unknown>)[key]) @ValidateIf((_, value) => value !== undefined) @IsUrl({ require_tld: false, require_protocol: true }) image_url?: string;
  @ApiPropertyOptional() @Transform(({ obj, key }) => (obj as Record<string, unknown>)[key]) @ValidateIf((_, value) => value !== undefined) @IsString() story?: string;
  @ApiPropertyOptional() @Transform(({ obj, key }) => (obj as Record<string, unknown>)[key]) @ValidateIf((_, value) => value !== undefined) @IsString() bio?: string;
  @ApiPropertyOptional() @Transform(({ obj, key }) => (obj as Record<string, unknown>)[key]) @ValidateIf((_, value) => value !== undefined) @IsString() @MinLength(6) @MaxLength(20) admin_phone?: string;
  @ApiPropertyOptional() @Transform(({ obj, key }) => (obj as Record<string, unknown>)[key]) @ValidateIf((_, value) => value !== undefined) @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) order_hours_from?: string;
  @ApiPropertyOptional() @Transform(({ obj, key }) => (obj as Record<string, unknown>)[key]) @ValidateIf((_, value) => value !== undefined) @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) order_hours_to?: string;
}

export class RecipeInputDto {
  @ApiProperty({ minLength: 1, maxLength: 200 })
  @Transform(({ obj, key }) => (obj as Record<string, unknown>)[key])
  @IsString() @MinLength(1) @MaxLength(200) title!: string;
  @ApiPropertyOptional() @Transform(({ obj, key }) => (obj as Record<string, unknown>)[key]) @ValidateIf((_, value) => value !== undefined) @IsString() content?: string;
}

export class RecipeIdParam { @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) recipeId!: number; }

export class AdminGrandmaQuery {
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) @IsInt() @Min(1) page = 1;
  @ApiPropertyOptional({ default: 20, maximum: 100 }) @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) q?: string;
  @ApiPropertyOptional({ enum: ['pending', 'active', 'unavailable'] })
  @IsOptional() @IsIn(['pending', 'active', 'unavailable']) status?: Grandma['status'];
}
