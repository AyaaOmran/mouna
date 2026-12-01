import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  computeDeliveryAvailability,
  isScheduledDeliverySlotAvailable as deliverySlotQualifies,
} from './delivery-availability.calculator.js';
import type { DeliveryAvailabilityResponse } from './delivery-availability.responses.js';
import { ProductLeadTimeResolver } from './product-lead-time.resolver.js';
import {
  AvailabilityInvalidRangeError,
  AvailabilityWindowTooLargeError,
} from './delivery-availability.window.js';
import type { DeliveryAvailabilityQueryDto } from './dto/delivery-availability-query.dto.js';
import { DeliveryPeriod } from './entities/delivery-period.entity.js';
import { DeliverySetting } from './entities/delivery-setting.entity.js';

const DELIVERY_SETTING_SINGLETON_ID = 1;

@Injectable()
export class DeliveryAvailabilityService {
  constructor(
    @InjectRepository(DeliveryPeriod)
    private readonly deliveryPeriods: Repository<DeliveryPeriod>,
    @InjectRepository(DeliverySetting)
    private readonly deliverySettings: Repository<DeliverySetting>,
    private readonly productLeadTime: ProductLeadTimeResolver,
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

    const maxLeadTimeDays = await this.productLeadTime.resolveMaxLeadTimeDays(
      query.product_ids,
    );

    try {
      return computeDeliveryAvailability({
        now: new Date(),
        maxLeadTimeDays,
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

  /**
   * Availability for a caller-supplied maximum product lead time (checkout scheduling).
   */
  async getAvailabilityForMaxLeadTime(
    maxLeadTimeDays: number,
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
        maxLeadTimeDays,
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

  /**
   * Whether the date and period satisfy ADR-021 for the given lead-time floor.
   */
  async isScheduledDeliverySlotAvailable(
    deliveryDate: string,
    deliveryPeriodId: number,
    maxLeadTimeDays: number,
    now: Date = new Date(),
  ): Promise<boolean> {
    const [setting, period] = await Promise.all([
      this.deliverySettings.findOne({ where: { id: DELIVERY_SETTING_SINGLETON_ID } }),
      this.deliveryPeriods.findOne({ where: { id: deliveryPeriodId } }),
    ]);
    if (setting === null || period === null) {
      return false;
    }
    return deliverySlotQualifies({
      now,
      maxLeadTimeDays,
      minPreparationHours: setting.minPreparationHours,
      deliveryDate,
      period: {
        id: period.id,
        name: period.name,
        startTime: period.startTime,
        endTime: period.endTime,
      },
    });
  }
}