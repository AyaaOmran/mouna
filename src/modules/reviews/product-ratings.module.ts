import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Review } from './entities/review.entity.js';
import { ProductRatingsService } from './product-ratings.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Review])],
  providers: [ProductRatingsService],
  exports: [ProductRatingsService],
})
export class ProductRatingsModule {}
