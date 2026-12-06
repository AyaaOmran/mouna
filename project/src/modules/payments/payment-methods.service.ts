import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { EntityManager } from 'typeorm';

import { PaymentMethod } from './entities/payment-method.entity.js';
import { PaymentMethodType } from './enums/payment-method-type.enum.js';
import { toPaymentMethodResponse } from './payment-method.mapper.js';
import type { PaymentMethodResponse } from './payment-method.responses.js';

@Injectable()
export class PaymentMethodsService {
  constructor(
    @InjectRepository(PaymentMethod)
    private readonly paymentMethods: Repository<PaymentMethod>,
  ) {}

  findElectronicForCheckout(manager: EntityManager, id: number): Promise<PaymentMethod | null> {
    return manager.getRepository(PaymentMethod).findOneBy({ id, isActive: true, type: PaymentMethodType.Electronic });
  }

  async listActivePaymentMethods(): Promise<PaymentMethodResponse[]> {
    const rows = await this.paymentMethods.find({
      where: { isActive: true },
      order: { id: 'ASC' },
    });
    return rows.map(toPaymentMethodResponse);
  }
  async findActiveById(id: number): Promise<PaymentMethod | null> {
    const row = await this.paymentMethods.findOne({ where: { id } });
    if (!row?.isActive) {
      return null;
    }
    return row;
  }
}
