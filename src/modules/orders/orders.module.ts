import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrderEventDetail } from './entities/order-event-detail.entity.js';
import { OrderGiftDetail } from './entities/order-gift-detail.entity.js';
import { OrderItem } from './entities/order-item.entity.js';
import { OrderShippingDetail } from './entities/order-shipping-detail.entity.js';
import { OrderStatusHistory } from './entities/order-status-history.entity.js';
import { Order } from './entities/order.entity.js';
import { IdentityModule } from '../identity/identity.module.js';
import { OrderPaymentService } from './order-payment.service.js';

@Module({
  imports: [
    IdentityModule,
    TypeOrmModule.forFeature([
      Order,
      OrderItem,
      OrderShippingDetail,
      OrderEventDetail,
      OrderGiftDetail,
      OrderStatusHistory,
    ]),
  ],
  providers: [OrderPaymentService],
  exports: [OrderPaymentService],
})
export class OrdersModule {}
