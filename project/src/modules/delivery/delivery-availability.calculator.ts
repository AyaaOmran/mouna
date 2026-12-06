import {
  addCalendarDays,
  compareCalendarDates,
  damascusWallTimeToInstant,
  getDamascusCalendarDate,
  maxCalendarDate,
  toTimeOfDay,
} from './delivery-availability.calendar.js';
import type {
  AvailabilityPeriodInput,
  DeliveryAvailabilityInput,
  DeliveryAvailabilityResult,
  DeliveryPeriodSlice,
} from './delivery-availability.types.js';
import { resolveAvailabilityWindow } from './delivery-availability.window.js';

function toPeriodSlice(period: AvailabilityPeriodInput): DeliveryPeriodSlice {
  return {
    id: String(period.id),
    name: period.name,
    start_time: toTimeOfDay(period.startTime),
    end_time: toTimeOfDay(period.endTime),
  };
}

function periodQualifies(
  listingDate: string,
  period: AvailabilityPeriodInput,
  now: Date,
  minPreparationHours: number,
): boolean {
  const periodStart = damascusWallTimeToInstant(listingDate, period.startTime);
  const preparationDeadline =
    now.getTime() + minPreparationHours * 3_600_000;
  return periodStart.getTime() >= preparationDeadline;
}

/**
 * Checks a single scheduled date and period against ADR-021 lead-time and preparation rules.
 */
export function isScheduledDeliverySlotAvailable(input: {
  now: Date;
  maxLeadTimeDays: number;
  minPreparationHours: number;
  deliveryDate: string;
  period: AvailabilityPeriodInput;
}): boolean {
  const today = getDamascusCalendarDate(input.now);
  const minDate = addCalendarDays(today, input.maxLeadTimeDays);
  if (compareCalendarDates(input.deliveryDate, minDate) < 0) {
    return false;
  }
  return periodQualifies(
    input.deliveryDate,
    input.period,
    input.now,
    input.minPreparationHours,
  );
}

/**
 * Pure delivery availability (ADR-021). No database access.
 * `maxLeadTimeDays` is supplied by the caller; product resolution stays outside.
 */
export function computeDeliveryAvailability(
  input: DeliveryAvailabilityInput,
): DeliveryAvailabilityResult {
  const today = getDamascusCalendarDate(input.now);
  const minDate = addCalendarDays(today, input.maxLeadTimeDays);
  const { rangeStart, rangeEnd } = resolveAvailabilityWindow(
    today,
    minDate,
    { dateFrom: input.dateFrom, dateTo: input.dateTo },
  );

  const listStart = maxCalendarDate(rangeStart, minDate);
  const listEnd = rangeEnd;

  if (compareCalendarDates(listEnd, listStart) < 0) {
    return {
      min_date: minDate,
      earliest: null,
      dates: [],
    };
  }

  const sortedPeriods = [...input.periods].sort((a, b) => a.id - b.id);
  const dates: DeliveryAvailabilityResult['dates'] = [];
  let earliest: DeliveryAvailabilityResult['earliest'] = null;

  let cur = listStart;
  while (compareCalendarDates(cur, listEnd) <= 0) {
    const qualifying = sortedPeriods
      .filter((period) =>
        periodQualifies(
          cur,
          period,
          input.now,
          input.minPreparationHours,
        ),
      )
      .map(toPeriodSlice);

    if (earliest === null && qualifying.length > 0) {
      earliest = {
        date: cur,
        delivery_period: qualifying[0]!,
      };
    }

    dates.push({ date: cur, periods: qualifying });
    if (cur === listEnd) {
      break;
    }
    cur = addCalendarDays(cur, 1);
  }

  return {
    min_date: minDate,
    earliest,
    dates,
  };
}