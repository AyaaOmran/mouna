import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { computeDeliveryAvailability } from './delivery-availability.calculator.js';
import type { DeliveryAvailabilityResponse } from './delivery-availability.responses.js';
import {
  AvailabilityInvalidRangeError,
  AvailabilityWindowTooLargeError,
} from './delivery-availability.window.js';
import type { DeliveryAvailabilityQueryDto } from './dto/delivery-availability-query.dto.js';
import { DeliveryPeriod } from './entities/delivery-period.entity.js';
import { DeliverySetting } from './entities/delivery-setting.entity.js';

const DELIVERY_SETTING_SINGLETON_ID = 1;

/**
 * Product lead time from `product_ids` is not applied yet. Query IDs are validated
 * only; `maxLeadTimeDays` stays 0 until Catalog provides `Product.lead_time_days`.
 */
@Injectable()
export class DeliveryAvailabilityService {
  constructor(
    @InjectRepository(DeliveryPeriod)
    private readonly deliveryPeriods: Repository<DeliveryPeriod>,
    @InjectRepository(DeliverySetting)
    private readonly deliverySettings: Repository<DeliverySetting>,
  ) {}

  async getAvailability(
    query: DeliveryAvailabilityQueryDto,
  ): Promise<DeliveryAvailabilityResponse> {
    const setting = await this.deliverySettings.findOne({
      where: { id: DELIVERY_SETTING_SINGLETON_ID },
    });
    if (setting === null) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'إعدادات التوصيل غير متوفرة.',
      });
    }

    const periods = await this.deliveryPeriods.find({
      order: { id: 'ASC' },
    });

    try {
      return computeDeliveryAvailability({
        now: new Date(),
        maxLeadTimeDays: 0,
        minPreparationHours: setting.minPreparationHours,
        periods: periods.map((period) => ({
          id: period.id,
          name: period.name,
          startTime: period.startTime,
          endTime: period.endTime,
        })),
        dateFrom: query.date_from,
        dateTo: query.date_to,
      });
    } catch (error) {
      if (error instanceof AvailabilityWindowTooLargeError) {
        throw new UnprocessableEntityException({
          code: 'VALIDATION_ERROR',
          message: 'فشل التحقق.',
          details: [
            {
              field: 'date_to',
              code: 'MAX_WINDOW_EXCEEDED',
              message: 'نافذة التوفر تتجاوز 60 يوماً تقويمياً.',
            },
          ],
        });
      }
      if (error instanceof AvailabilityInvalidRangeError) {
        throw new UnprocessableEntityException({
          code: 'VALIDATION_ERROR',
          message: 'فشل التحقق.',
          details: [
            {
              field: 'date_to',
              code: 'INVALID_RANGE',
              message: 'يجب أن يكون تاريخ الانتهاء في نفس يوم البداية أو بعده.',
            },
          ],
        });
      }
      throw error;
    }
  }
}