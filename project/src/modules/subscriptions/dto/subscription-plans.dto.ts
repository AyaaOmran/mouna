import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, IsUrl, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import type { PlanInput } from '../subscription-plans.service.js';

export class PlanId {
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) planId!: number;
}

export class PublicPlanQuery {
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) @IsInt() @Min(1) page = 1;
  @ApiPropertyOptional({ default: 20 }) @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @ApiPropertyOptional({ enum: ['weekly', 'seasonal'] }) @IsOptional() @IsIn(['weekly', 'seasonal']) plan_type?: 'weekly' | 'seasonal';
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) grandma_id?: number;
}

export class AdminPlanQuery extends PublicPlanQuery {
  @ApiPropertyOptional({ enum: ['active', 'unavailable'] }) @IsOptional() @IsIn(['active', 'unavailable']) availability_status?: 'active' | 'unavailable';
}

export class PlanDto implements PlanInput {
  @ApiProperty() @Transform(({ obj }) => parseId((obj as Record<string, unknown>).grandma_id)) @IsInt() @Min(1) @Max(2147483647) grandma_id!: number;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @Transform(({ obj }) => parseId((obj as Record<string, unknown>).season_id)) @IsInt() @Min(1) @Max(2147483647) season_id?: number | null;
  @ApiProperty() @Transform(({ obj }) => parseId((obj as Record<string, unknown>).box_id)) @IsInt() @Min(1) @Max(2147483647) box_id!: number;
  @ApiProperty({ enum: ['weekly', 'seasonal'] }) @IsIn(['weekly', 'seasonal']) plan_type!: 'weekly' | 'seasonal';
  @ApiProperty({ maxLength: 200 }) @Transform(({ obj }) => (obj as Record<string, unknown>).name) @IsString() @MinLength(1) @MaxLength(200) name!: string;
  @ApiPropertyOptional() @ValidateIf((_object, value: unknown) => value !== undefined) @IsUrl({ require_protocol: true, require_tld: false }) image_url?: string;
  @ApiProperty() @Transform(({ obj }) => (obj as Record<string, unknown>).price) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(99999999.99) price!: number;
  @ApiProperty() @Transform(({ obj }) => (obj as Record<string, unknown>).duration_days) @IsInt() @Min(1) @Max(2147483647) duration_days!: number;
  @ApiProperty() @Transform(({ obj }) => (obj as Record<string, unknown>).deliveries_count) @IsInt() @Min(1) @Max(2147483647) deliveries_count!: number;
  @ApiProperty({ enum: ['active', 'unavailable'] }) @IsIn(['active', 'unavailable']) availability_status!: 'active' | 'unavailable';
}

function parseId(value: unknown): unknown {
  return typeof value === 'string' || typeof value === 'number' ? Number(value) : value;
}
