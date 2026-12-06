import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StoreDateService } from './store-date.service.js';

describe('StoreDateService', () => {
  afterEach(() => vi.useRealTimers());

  it('uses the approved Damascus timezone at a local date boundary', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-01T22:30:00Z'));
    const clock = new StoreDateService(new ConfigService());
    expect(clock.today()).toBe('2026-12-02');
  });

  it('uses the configured timezone when supplied', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-01T22:30:00Z'));
    const clock = new StoreDateService(new ConfigService({ STORE_TIMEZONE: 'UTC' }));
    expect(clock.today()).toBe('2026-12-01');
  });

  it('rejects an invalid timezone when initialized', () => {
    expect(() => new StoreDateService(new ConfigService({ STORE_TIMEZONE: 'invalid/timezone' }))).toThrow(RangeError);
  });
});
