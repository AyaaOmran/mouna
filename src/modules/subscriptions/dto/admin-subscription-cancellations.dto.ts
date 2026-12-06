import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { CANCELLATION_REQUEST_STATUSES, type CancellationRequestStatus } from '../entities/subscription-cancellation-request.entity.js';

export class RequestId {
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) requestId!: number;
}

export class SubscriptionId {
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) subscriptionId!: number;
}

export class RequestQuery {
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) @IsInt() @Min(1) page = 1;
  @ApiPropertyOptional({ default: 20 }) @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @ApiPropertyOptional({ enum: CANCELLATION_REQUEST_STATUSES }) @IsOptional() @IsIn(CANCELLATION_REQUEST_STATUSES) status?: CancellationRequestStatus;
}

export class RefundInput {
  @ApiProperty() @Transform(({ obj }) => (obj as Record<string, unknown>).amount) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(99999999.99) amount!: number;
  @ApiProperty({ maxLength: 1000 }) @Transform(({ obj }) => (obj as Record<string, unknown>).reason) @IsString() @MinLength(1) @MaxLength(1000) reason!: string;
}
