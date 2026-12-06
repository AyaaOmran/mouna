import { ApiPropertyOptional } from '@nestjs/swagger';
import { UnprocessableEntityException } from '@nestjs/common';
import { IsIn, IsString, MaxLength, ValidateIf } from 'class-validator';

export class AdminOrderUpdateDto {
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 500 })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(500)
  delivery_responsible_note?: string | null;

  @ApiPropertyOptional({ enum: ['paid'] })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['paid'])
  payment_status?: 'paid';
}

export function assertAdminOrderUpdate(input: AdminOrderUpdateDto): void {
  if (
    input.delivery_responsible_note === undefined &&
    input.payment_status === undefined
  ) {
    throw new UnprocessableEntityException({
      code: 'VALIDATION_ERROR',
      message: 'فشل التحقق من البيانات',
      details: [
        {
          field: 'delivery_responsible_note',
          code: 'MINPROPERTIES',
          message: 'يجب إرسال حقل واحد على الأقل',
        },
      ],
    });
  }
}
