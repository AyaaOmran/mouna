import { ConflictException, Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { DataSource, In, QueryFailedError } from 'typeorm';
import { catalogMessages } from '../../common/catalog-messages.js';
import { Review } from './entities/review.entity.js';
import { isReviewWindowOpen, OrderReviewEligibility, reviewDeadline } from './order-review-eligibility.js';

interface ReviewSubmission {
  order_item_id: number;
  rating: number;
  comment?: string;
}

@Injectable()
export class ReviewsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly eligibility: OrderReviewEligibility,
  ) {}

  async submit(customerId: number, orderId: number, submissions: ReviewSubmission[]): Promise<Review[]> {
    const itemIds = [...new Set(submissions.map(({ order_item_id }) => order_item_id))];

    try {
      return await this.dataSource.transaction(async (manager) => {
        const order = await this.eligibility.read(manager, customerId, orderId, itemIds);
        const items = new Map(order?.items.map((item) => [item.id, item]));
        if (!order || itemIds.some((id) => !items.has(id))) {
          throw new NotFoundException({ code: 'NOT_FOUND', message: catalogMessages.notFound });
        }
        if (order.status !== 'delivered') {
          throw new ConflictException({ code: 'ORDER_NOT_DELIVERED', message: 'لم يتم تسليم الطلب بعد' });
        }
        const deadline = reviewDeadline(order.firstDeliveredAt);
        if (!deadline) {
          throw new InternalServerErrorException(`Delivered order ${orderId} has no delivery history`);
        }
        const publishedAt = new Date();
        if (!isReviewWindowOpen(deadline, publishedAt)) {
          throw new ConflictException({ code: 'REVIEW_WINDOW_EXPIRED', message: 'انتهت مهلة تقييم الطلب' });
        }
        const repository = manager.getRepository(Review);
        if (itemIds.length !== submissions.length || await repository.existsBy({ order_item_id: In(itemIds) })) {
          throw duplicateReview();
        }

        const reviews = submissions.map(({ order_item_id, rating, comment }) => {
          const item = items.get(order_item_id)!;
          return repository.create({
            order_item_id,
            product_id: item.product_id,
            rating,
            comment: comment ?? null,
            published_at: publishedAt,
          });
        });
        await repository.save([...reviews].sort((a, b) => a.order_item_id - b.order_item_id));
        return reviews;
      });
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const cause = error.driverError as { code?: string; constraint?: string };
        if (cause.code === '23505' && cause.constraint === 'UQ_reviews_order_item_id') {
          throw duplicateReview();
        }
      }
      throw error;
    }
  }
}

function duplicateReview(): ConflictException {
  return new ConflictException({ code: 'REVIEW_ALREADY_EXISTS', message: 'سبق تقييم أحد عناصر الطلب' });
}
