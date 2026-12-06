/** Input period fields mirror seeded wall-clock times (PostgreSQL `time`). */
export interface AvailabilityPeriodInput {
  id: number;
  name: string;
  startTime: string;
  endTime: string;
}

export interface DeliveryAvailabilityInput {
  /** Wall-clock instant; calendar "today" is derived in Asia/Damascus. */
  now: Date;
  maxLeadTimeDays: number;
  minPreparationHours: number;
  periods: readonly AvailabilityPeriodInput[];
  dateFrom?: string;
  dateTo?: string;
}

export interface DeliveryPeriodSlice {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
}

export interface DeliveryAvailabilityResult {
  min_date: string;
  earliest: {
    date: string;
    delivery_period: DeliveryPeriodSlice;
  } | null;
  dates: Array<{
    date: string;
    periods: DeliveryPeriodSlice[];
  }>;
}

export interface AvailabilityWindowQuery {
  dateFrom?: string;
  dateTo?: string;
}

export const DAMASCUS_TIME_ZONE = 'Asia/Damascus';
export const DEFAULT_WINDOW_INCLUSIVE_DAYS = 14;
export const MAX_WINDOW_INCLUSIVE_DAYS = 60;