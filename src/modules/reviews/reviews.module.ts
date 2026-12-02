import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { OrderReviewEligibilityService } from '../orders/order-review-eligibility.service.js';
import { OrderReviewEligibility } from './order-review-eligibility.js';
import { ReviewsController } from './reviews.controller.js';
import { ReviewsService } from './reviews.service.js';

@Module({
  imports: [OrdersModule],
  controllers: [ReviewsController],
  providers: [
    ReviewsService,
    { provide: OrderReviewEligibility, useExisting: OrderReviewEligibilityService },
  ],
})
export class ReviewsModule {}
