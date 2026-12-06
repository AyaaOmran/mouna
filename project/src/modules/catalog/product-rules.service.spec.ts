import { describe, expect, it } from 'vitest';
import { ProductRulesService } from './product-rules.service.js';

describe('ProductRulesService', () => {
  const rules = new ProductRulesService();
  it('requires ready stock and valid monetary precision', () => {
    expect(() => rules.validate({ fulfillment_type: 'ready', allow_scheduling: false, stock: 0, price: 12.5 })).not.toThrow();
    expect(() => rules.validate({ fulfillment_type: 'ready', allow_scheduling: false, price: 12 })).toThrow();
    expect(() => rules.validate({ fulfillment_type: 'ready', allow_scheduling: false, stock: 1, price: 12.345 })).toThrow();
  });
  it('requires scheduling and lead time for made-to-order products and forbids stock', () => {
    const input = { fulfillment_type: 'made_to_order' as const, allow_scheduling: true, lead_time_days: 2, stock: null, price: 10 };
    expect(() => rules.validate(input)).not.toThrow();
    for (const change of [{ lead_time_days: null }, { lead_time_days: 0 }, { allow_scheduling: false }, { stock: 1 }]) {
      expect(() => rules.validate({ ...input, ...change })).toThrow();
    }
  });
});
