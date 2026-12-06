import { Injectable, UnprocessableEntityException } from '@nestjs/common';

export interface ProductFulfillmentInput {
  fulfillment_type: 'ready' | 'made_to_order';
  lead_time_days?: number | null;
  allow_scheduling: boolean;
  stock?: number | null;
  price: number;
}

@Injectable()
export class ProductRulesService {
  validate(input: ProductFulfillmentInput): void {
    const cents = input.price * 100;
    if (!Number.isFinite(input.price) || input.price < 0 || input.price > 99999999.99 || Math.abs(cents - Math.round(cents)) > Number.EPSILON * Math.max(1, Math.abs(cents))) {
      throw this.invalid();
    }
    if (input.fulfillment_type === 'ready') {
      if (input.stock == null || !Number.isFinite(input.stock) || input.stock < 0) throw this.invalid();
    } else if (!Number.isInteger(input.lead_time_days) || (input.lead_time_days ?? 0) <= 0 || !input.allow_scheduling || input.stock != null) {
      throw this.invalid();
    }
  }

  private invalid(): UnprocessableEntityException {
    return new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'بيانات المنتج غير صالحة' });
  }
}
