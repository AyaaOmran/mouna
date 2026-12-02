import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrderItem } from './entities/order-item.entity.js';
import { ProductPopularityService } from './product-popularity.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([OrderItem])],
  providers: [ProductPopularityService],
  exports: [ProductPopularityService],
})
export class ProductPopularityModule {}
