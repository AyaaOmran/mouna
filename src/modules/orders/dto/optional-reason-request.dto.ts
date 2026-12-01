import { IsOptional, IsString, MaxLength } from 'class-validator';

export class OptionalReasonRequestDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}