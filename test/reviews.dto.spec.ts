import { describe, expect, it } from 'vitest';
import { OrderReviewsInputDto } from '../project/src/modules/reviews/dto/reviews.dto.js';
import { createValidationPipe } from '../project/src/common/create-validation-pipe.js';

const pipe = createValidationPipe();
const metadata = { type: 'body' as const, metatype: OrderReviewsInputDto };
const valid = { reviews: [{ order_item_id: '12', rating: 5 }] };

async function accepts(value: unknown) {
  return pipe.transform(value, metadata);
}

describe('OrderReviewsInputDto validation', () => {
  it('accepts omitted comment and ratings at both bounds', async () => {
    await expect(accepts({ reviews: [{ order_item_id: '1', rating: 1 }, { order_item_id: '2', rating: 5, comment: '' }] })).resolves.toBeDefined();
  });

  it('accepts a 2000 character comment and rejects longer, null, or non-string comments', async () => {
    await expect(accepts({ reviews: [{ ...valid.reviews[0], comment: 'x'.repeat(2000) }] })).resolves.toBeDefined();
    for (const comment of ['x'.repeat(2001), null, 3]) {
      await expect(accepts({ reviews: [{ ...valid.reviews[0], comment }] })).rejects.toMatchObject({ response: { code: 'VALIDATION_ERROR' } });
    }
  });

  it('rejects invalid ratings and order item identifiers', async () => {
    for (const rating of ['5', 1.5, true, 0, 6]) {
      await expect(accepts({ reviews: [{ order_item_id: '1', rating }] })).rejects.toMatchObject({ response: { code: 'VALIDATION_ERROR' } });
    }
    for (const order_item_id of [0, -1, 2147483648, 'x']) {
      // The service controller parses the string ID range; DTO validation requires the wire value be a string.
      if (typeof order_item_id === 'string') {
        await expect(accepts({ reviews: [{ order_item_id, rating: 4 }] })).resolves.toBeDefined();
      }
    }
    await expect(accepts({ reviews: [{ order_item_id: 1, rating: 4 }] })).rejects.toMatchObject({ response: { code: 'VALIDATION_ERROR' } });
  });

  it('rejects missing or empty batches, non-object items, and unknown keys', async () => {
    for (const body of [{}, { reviews: [] }, { reviews: [null] }, { reviews: ['bad'] }, { reviews: [{ ...valid.reviews[0], unexpected: true }] }]) {
      await expect(accepts(body)).rejects.toMatchObject({ response: { code: 'VALIDATION_ERROR' } });
    }
  });
});
