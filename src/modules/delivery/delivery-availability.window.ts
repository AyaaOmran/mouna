import {
  addCalendarDays,
  compareCalendarDates,
  inclusiveCalendarDayCount,
  maxCalendarDate,
} from './delivery-availability.calendar.js';
import {
  type AvailabilityWindowQuery,
  DEFAULT_WINDOW_INCLUSIVE_DAYS,
  MAX_WINDOW_INCLUSIVE_DAYS,
} from './delivery-availability.types.js';

export class AvailabilityWindowTooLargeError extends Error {
  readonly inclusiveDays: number;

  constructor(inclusiveDays: number) {
    super(
      `Availability window spans ${inclusiveDays} inclusive days; maximum is ${MAX_WINDOW_INCLUSIVE_DAYS}.`,
    );
    this.name = 'AvailabilityWindowTooLargeError';
    this.inclusiveDays = inclusiveDays;
  }
}

export class AvailabilityInvalidRangeError extends Error {
  constructor() {
    super('`date_to` must not be earlier than `date_from`.');
    this.name = 'AvailabilityInvalidRangeError';
  }
}

/**
 * Resolves the requested listing window before lead-time clamping.
 *
 * Approved rules:
 * - Neither bound: 14 inclusive days starting at `max(today, minDate)`.
 * - `date_from` only: 14 inclusive days starting at `date_from`.
 * - `date_to` only: 14 inclusive days ending at `date_to`.
 * - Both bounds: exact inclusive range (max 60 days).
 *
 * Listing omitting dates before `min_date` is applied later in the calculator.
 */
export function resolveAvailabilityWindow(
  today: string,
  minDate: string,
  query: AvailabilityWindowQuery,
): { rangeStart: string; rangeEnd: string } {
  const hasFrom = query.dateFrom !== undefined;
  const hasTo = query.dateTo !== undefined;

  if (hasFrom && hasTo) {
    const { dateFrom, dateTo } = query;
    if (compareCalendarDates(dateTo!, dateFrom!) < 0) {
      throw new AvailabilityInvalidRangeError();
    }
    const inclusiveDays = inclusiveCalendarDayCount(dateFrom!, dateTo!);
    if (inclusiveDays > MAX_WINDOW_INCLUSIVE_DAYS) {
      throw new AvailabilityWindowTooLargeError(inclusiveDays);
    }
    return { rangeStart: dateFrom!, rangeEnd: dateTo! };
  }

  if (hasFrom) {
    const dateFrom = query.dateFrom!;
    return {
      rangeStart: dateFrom,
      rangeEnd: addCalendarDays(dateFrom, DEFAULT_WINDOW_INCLUSIVE_DAYS - 1),
    };
  }

  if (hasTo) {
    const dateTo = query.dateTo!;
    return {
      rangeStart: addCalendarDays(dateTo, -(DEFAULT_WINDOW_INCLUSIVE_DAYS - 1)),
      rangeEnd: dateTo,
    };
  }

  const effectiveStart = maxCalendarDate(today, minDate);
  return {
    rangeStart: effectiveStart,
    rangeEnd: addCalendarDays(
      effectiveStart,
      DEFAULT_WINDOW_INCLUSIVE_DAYS - 1,
    ),
  };
}