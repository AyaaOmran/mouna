import type { Review } from './entities/review.entity.js';

export function toReviewResponse(review: Review) {
  return {
    id: String(review.id),
    order_item_id: String(review.order_item_id),
    product_id: String(review.product_id),
    rating: review.rating,
    comment: review.comment,
    published_at: review.published_at.toISOString(),
    created_at: review.created_at.toISOString(),
    updated_at: review.updated_at.toISOString(),
  };
}
