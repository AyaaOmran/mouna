import { Body, Controller, Param, Post, Req, UnprocessableEntityException } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { adminActor } from '../identity/activity-log.service.js';
import { UserRole } from '../identity/entities/user.entity.js';
import { toReviewResponse } from './review-response.js';
import { OrderReviewsInputDto, ReviewResponseDto } from './dto/reviews.dto.js';
import { ReviewsService } from './reviews.service.js';

@ApiTags('Reviews')
@ApiBearerAuth()
@Controller('orders')
@Roles(UserRole.CUSTOMER)
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Post(':orderId/reviews')
  @ApiOperation({ operationId: 'createOrderItemReviews', summary: 'Review selected products in a delivered order' })
  @ApiParam({ name: 'orderId', type: String })
  @ApiCreatedResponse({ type: [ReviewResponseDto], description: 'Published.' })
  @ApiResponse({ status: 401, description: 'UNAUTHORIZED' })
  @ApiResponse({ status: 403, description: 'FORBIDDEN' })
  @ApiResponse({ status: 404, description: 'NOT_FOUND' })
  @ApiResponse({ status: 409, description: 'ORDER_NOT_DELIVERED, REVIEW_WINDOW_EXPIRED or REVIEW_ALREADY_EXISTS' })
  @ApiResponse({ status: 422, description: 'VALIDATION_ERROR' })
  @ApiResponse({ status: 500, description: 'INTERNAL_SERVER_ERROR' })
  async submit(
    @Req() request: Request,
    @Param('orderId') orderId: string,
    @Body() input: OrderReviewsInputDto,
  ): Promise<ReviewResponseDto[]> {
    const reviewOrderId = parseReviewId(orderId);
    const submissions = input.reviews.map(({ order_item_id, ...review }) => ({
      ...review,
      order_item_id: parseReviewId(order_item_id),
    }));
    const published = await this.reviews.submit(adminActor(request).id, reviewOrderId, submissions);
    return published.map(toReviewResponse);
  }
}

function parseReviewId(value: string): number {
  const id = Number(value);
  if (!/^\d+$/.test(value) || id < 1 || id > 2147483647) {
    throw new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'المعرّف غير صالح' });
  }
  return id;
}
