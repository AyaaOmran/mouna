import { describe, expect, it } from 'vitest';

import {
  computeDeliveryAvailability,
  isScheduledDeliverySlotAvailable,
} from './delivery-availability.calculator.js';
import {
  addCalendarDays,
  getDamascusCalendarDate,
} from './delivery-availability.calendar.js';
import type { AvailabilityPeriodInput } from './delivery-availability.types.js';
import {
  AvailabilityInvalidRangeError,
  AvailabilityWindowTooLargeError,
  resolveAvailabilityWindow,
} from './delivery-availability.window.js';

const samplePeriods: AvailabilityPeriodInput[] = [
  {
    id: 1,
    name: 'الفترة الصباحية',
    startTime: '10:00:00',
    endTime: '13:00:00',
  },
  {
    id: 2,
    name: 'فترة الظهيرة',
    startTime: '13:00:00',
    endTime: '16:00:00',
  },
  {
    id: 3,
    name: 'الفترة المسائية',
    startTime: '16:00:00',
    endTime: '19:00:00',
  },
  {
    id: 4,
    name: 'الفترة الليلية',
    startTime: '19:00:00',
    endTime: '21:30:00',
  },
];

describe('computeDeliveryAvailability', () => {
  it('uses zero lead time so min_date equals Damascus today', () => {
    const now = new Date('2026-06-15T08:00:00.000Z');
    const result = computeDeliveryAvailability({
      now,
      maxLeadTimeDays: 0,
      minPreparationHours: 4,
      periods: samplePeriods,
    });

    expect(result.min_date).toBe(getDamascusCalendarDate(now));
  });

  it('shifts min_date forward when lead time is positive', () => {
    const now = new Date('2026-06-15T08:00:00.000Z');
    const today = getDamascusCalendarDate(now);
    const result = computeDeliveryAvailability({
      now,
      maxLeadTimeDays: 3,
      minPreparationHours: 4,
      periods: samplePeriods,
    });

    expect(result.min_date).toBe(addCalendarDays(today, 3));
  });

  it('filters periods that start before now plus preparation hours', () => {
    const now = new Date('2026-06-15T08:00:00.000Z');
    const today = getDamascusCalendarDate(now);
    const result = computeDeliveryAvailability({
      now,
      maxLeadTimeDays: 0,
      minPreparationHours: 4,
      periods: samplePeriods,
      dateFrom: today,
      dateTo: today,
    });

    const todayEntry = result.dates.find((d) => d.date === today);
    expect(todayEntry).toBeDefined();
    expect(todayEntry!.periods.map((p) => p.id)).toEqual(['3', '4']);
  });

  it('includes all qualifying periods on a future date', () => {
    const now = new Date('2026-06-15T08:00:00.000Z');
    const tomorrow = addCalendarDays(getDamascusCalendarDate(now), 1);
    const result = computeDeliveryAvailability({
      now,
      maxLeadTimeDays: 0,
      minPreparationHours: 4,
      periods: samplePeriods,
      dateFrom: tomorrow,
      dateTo: tomorrow,
    });

    expect(result.dates).toHaveLength(1);
    expect(result.dates[0]!.periods).toHaveLength(4);
  });

  it('includes dates with an empty periods array when none qualify', () => {
    const now = new Date('2026-06-15T17:30:00.000Z');
    const today = getDamascusCalendarDate(now);
    const result = computeDeliveryAvailability({
      now,
      maxLeadTimeDays: 0,
      minPreparationHours: 4,
      periods: samplePeriods,
      dateFrom: today,
      dateTo: today,
    });

    expect(result.dates).toEqual([{ date: today, periods: [] }]);
  });

  it('sets earliest to the first qualifying date and lowest period id', () => {
    const now = new Date('2026-06-15T02:00:00.000Z');
    const today = getDamascusCalendarDate(now);
    const reversed: AvailabilityPeriodInput[] = [
      { id: 3, name: 'مساء', startTime: '16:00:00', endTime: '19:00:00' },
      { id: 1, name: 'صباح', startTime: '10:00:00', endTime: '13:00:00' },
    ];
    const result = computeDeliveryAvailability({
      now,
      maxLeadTimeDays: 0,
      minPreparationHours: 0,
      periods: reversed,
      dateFrom: today,
      dateTo: today,
    });

    expect(result.earliest).toEqual({
      date: today,
      delivery_period: {
        id: '1',
        name: 'صباح',
        start_time: '10:00',
        end_time: '13:00',
      },
    });
  });

  it('returns earliest null when no period qualifies in the window', () => {
    const now = new Date('2026-06-15T18:00:00.000Z');
    const today = getDamascusCalendarDate(now);
    const result = computeDeliveryAvailability({
      now,
      maxLeadTimeDays: 0,
      minPreparationHours: 4,
      periods: samplePeriods,
      dateFrom: today,
      dateTo: today,
    });

    expect(result.earliest).toBeNull();
  });

  it('returns fourteen inclusive days by default from max(today, min_date)', () => {
    const now = new Date('2026-06-15T08:00:00.000Z');
    const result = computeDeliveryAvailability({
      now,
      maxLeadTimeDays: 0,
      minPreparationHours: 4,
      periods: samplePeriods,
    });

    expect(result.dates).toHaveLength(14);
    const first = result.dates[0]!.date;
    const last = result.dates[13]!.date;
    expect(last).toBe(addCalendarDays(first, 13));
  });

  it('clamps listing when date_from is earlier than min_date without expanding the window', () => {
    const now = new Date('2026-06-15T08:00:00.000Z');
    const today = getDamascusCalendarDate(now);
    const result = computeDeliveryAvailability({
      now,
      maxLeadTimeDays: 3,
      minPreparationHours: 4,
      periods: samplePeriods,
      dateFrom: today,
    });

    const minDate = addCalendarDays(today, 3);
    expect(result.min_date).toBe(minDate);
    expect(result.dates[0]!.date).toBe(minDate);
    expect(result.dates).toHaveLength(11);
    expect(result.dates.every((d) => d.date >= minDate)).toBe(true);
  });

  it('uses Damascus calendar date for today at a zone boundary', () => {
    const now = new Date('2026-11-29T22:00:00.000Z');
    const damascusToday = getDamascusCalendarDate(now);
    expect(damascusToday).toBe('2026-11-30');

    const result = computeDeliveryAvailability({
      now,
      maxLeadTimeDays: 0,
      minPreparationHours: 4,
      periods: samplePeriods,
      dateFrom: damascusToday,
      dateTo: damascusToday,
    });

    expect(result.min_date).toBe('2026-11-30');
  });

  it('orders qualifying periods by id ascending in each date entry', () => {
    const now = new Date('2026-06-16T08:00:00.000Z');
    const tomorrow = addCalendarDays(getDamascusCalendarDate(now), 1);
    const scrambled: AvailabilityPeriodInput[] = [
      { id: 5, name: 'خامس', startTime: '20:00:00', endTime: '21:00:00' },
      { id: 2, name: 'ثاني', startTime: '12:00:00', endTime: '13:00:00' },
      { id: 4, name: 'رابع', startTime: '18:00:00', endTime: '19:00:00' },
    ];
    const result = computeDeliveryAvailability({
      now,
      maxLeadTimeDays: 0,
      minPreparationHours: 0,
      periods: scrambled,
      dateFrom: tomorrow,
      dateTo: tomorrow,
    });

    expect(result.dates[0]!.periods.map((p) => p.id)).toEqual(['2', '4', '5']);
  });
});

describe('resolveAvailabilityWindow', () => {
  const today = '2026-06-15';
  const minDate = '2026-06-15';

  it('rejects ranges wider than sixty inclusive days', () => {
    expect(() =>
      resolveAvailabilityWindow(today, minDate, {
        dateFrom: '2026-01-01',
        dateTo: '2026-03-02',
      }),
    ).toThrow(AvailabilityWindowTooLargeError);
  });

  it('accepts exactly sixty inclusive days', () => {
    const window = resolveAvailabilityWindow(today, minDate, {
      dateFrom: '2026-01-01',
      dateTo: '2026-03-01',
    });
    expect(window).toEqual({
      rangeStart: '2026-01-01',
      rangeEnd: '2026-03-01',
    });
  });

  it('throws when date_to is before date_from', () => {
    expect(() =>
      resolveAvailabilityWindow(today, minDate, {
        dateFrom: '2026-06-20',
        dateTo: '2026-06-10',
      }),
    ).toThrow(AvailabilityInvalidRangeError);
  });

  it('builds a fourteen-day window from date_from only', () => {
    const window = resolveAvailabilityWindow(today, minDate, {
      dateFrom: '2026-06-01',
    });
    expect(window).toEqual({
      rangeStart: '2026-06-01',
      rangeEnd: '2026-06-14',
    });
  });

  it('builds a fourteen-day window ending at date_to only', () => {
    const window = resolveAvailabilityWindow(today, minDate, {
      dateTo: '2026-06-30',
    });
    expect(window).toEqual({
      rangeStart: '2026-06-17',
      rangeEnd: '2026-06-30',
    });
  });
});

describe('isScheduledDeliverySlotAvailable', () => {
  const morning = samplePeriods[0]!;

  it('rejects a delivery date before the lead-time floor', () => {
    const now = new Date('2026-06-15T08:00:00.000Z');
    expect(
      isScheduledDeliverySlotAvailable({
        now,
        maxLeadTimeDays: 3,
        minPreparationHours: 0,
        deliveryDate: '2026-06-17',
        period: morning,
      }),
    ).toBe(false);
  });

  it('respects min_preparation_hours against period start in Damascus local time', () => {
    const now = new Date('2026-06-15T08:00:00.000Z');
    const tomorrow = addCalendarDays(getDamascusCalendarDate(now), 1);
    expect(
      isScheduledDeliverySlotAvailable({
        now,
        maxLeadTimeDays: 0,
        minPreparationHours: 4,
        deliveryDate: tomorrow,
        period: morning,
      }),
    ).toBe(true);
    expect(
      isScheduledDeliverySlotAvailable({
        now,
        maxLeadTimeDays: 0,
        minPreparationHours: 4,
        deliveryDate: getDamascusCalendarDate(now),
        period: morning,
      }),
    ).toBe(false);
  });
});