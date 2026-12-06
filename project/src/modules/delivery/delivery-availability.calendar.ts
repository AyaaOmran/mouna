import { DAMASCUS_TIME_ZONE } from './delivery-availability.types.js';

export function parseCalendarDateParts(
  isoDate: string,
): { year: number; month: number; day: number } {
  const [year, month, day] = isoDate.split('-').map(Number);
  return { year: year!, month: month!, day: day! };
}

export function formatCalendarDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Inclusive calendar-day addition on `YYYY-MM-DD` labels (Damascus civil dates). */
export function addCalendarDays(isoDate: string, days: number): string {
  const { year, month, day } = parseCalendarDateParts(isoDate);
  const dt = new Date(Date.UTC(year, month - 1, day));
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatCalendarDate(
    dt.getUTCFullYear(),
    dt.getUTCMonth() + 1,
    dt.getUTCDate(),
  );
}

export function compareCalendarDates(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

export function maxCalendarDate(a: string, b: string): string {
  return compareCalendarDates(a, b) >= 0 ? a : b;
}

export function inclusiveCalendarDayCount(from: string, to: string): number {
  if (compareCalendarDates(to, from) < 0) {
    return 0;
  }
  let count = 0;
  let cur = from;
  while (compareCalendarDates(cur, to) <= 0) {
    count += 1;
    if (cur === to) {
      break;
    }
    cur = addCalendarDays(cur, 1);
  }
  return count;
}

export function getDamascusCalendarDate(instant: Date): string {
  return instant.toLocaleDateString('en-CA', { timeZone: DAMASCUS_TIME_ZONE });
}

function getZonedDateTimeParts(
  instant: Date,
  timeZone: string,
): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts: Record<string, string> = {};
  for (const piece of formatter.formatToParts(instant)) {
    if (piece.type !== 'literal') {
      parts[piece.type] = piece.value;
    }
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

function parseWallClockTime(wallTime: string): {
  hour: number;
  minute: number;
  second: number;
} {
  const segments = wallTime.split(':');
  return {
    hour: Number(segments[0]),
    minute: Number(segments[1] ?? 0),
    second: Number(segments[2] ?? 0),
  };
}

/** Maps a Damascus calendar date and wall time to the corresponding UTC instant. */
export function damascusWallTimeToInstant(
  calendarDate: string,
  wallTime: string,
): Date {
  const target = parseWallClockTime(wallTime);
  const { year, month, day } = parseCalendarDateParts(calendarDate);
  let instant = Date.UTC(
    year,
    month - 1,
    day,
    target.hour,
    target.minute,
    target.second,
  );
  for (let attempt = 0; attempt < 48; attempt += 1) {
    const actual = getZonedDateTimeParts(new Date(instant), DAMASCUS_TIME_ZONE);
    if (
      actual.year === year &&
      actual.month === month &&
      actual.day === day &&
      actual.hour === target.hour &&
      actual.minute === target.minute &&
      actual.second === target.second
    ) {
      return new Date(instant);
    }
    const desiredAsUtc = Date.UTC(
      year,
      month - 1,
      day,
      target.hour,
      target.minute,
      target.second,
    );
    const actualAsUtc = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute,
      actual.second,
    );
    instant += desiredAsUtc - actualAsUtc;
  }
  return new Date(instant);
}

/** OpenAPI `TimeOfDay` (`HH:mm`) from PostgreSQL `time` or similar. */
export function toTimeOfDay(wallTime: string): string {
  const { hour, minute } = parseWallClockTime(wallTime);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}