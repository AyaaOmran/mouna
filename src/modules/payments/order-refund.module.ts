import { Module } from '@nestjs/common';
import { OrderRefundService } from './order-refund.service.js';

@Module({
  providers: [OrderRefundService],
  exports: [OrderRefundService],
})
export class OrderRefundModule {}
