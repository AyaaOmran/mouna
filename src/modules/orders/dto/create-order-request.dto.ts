import { IsInt, IsNumber, Min } from 'class-validator';
import { CheckoutRequestDto } from './checkout-request.dto.js';

export class CreateOrderRequestDto extends CheckoutRequestDto {
  @IsInt()
  @Min(1)
  payment_method_id!: number;

  @IsNumber()
  @Min(0)
  expected_total_amount!: number;
}