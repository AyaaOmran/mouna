import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProductsModule } from '../catalog/products.module.js';
import { DeliveryModule } from '../delivery/delivery.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { PaymentMethodsModule } from '../payments/payment-methods.module.js';
import { OrderEventDetail } from './entities/order-event-detail.entity.js';
import { OrderGiftDetail } from './entities/order-gift-detail.entity.js';
import { OrderItem } from './entities/order-item.entity.js';
import { OrderShippingDetail } from './entities/order-shipping-detail.entity.js';
import { OrderStatusHistory } from './entities/order-status-history.entity.js';
import { Order } from './entities/order.entity.js';
import { OrderCheckoutService } from './order-checkout.service.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';
import { OrderPaymentService } from './order-payment.service.js';
import { OrderReviewEligibilityService } from './order-review-eligibility.service.js';
import { ProductRatingsModule } from '../reviews/product-ratings.module.js';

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
    ProductsModule,
    DeliveryModule,
    PaymentMethodsModule,
    ProductRatingsModule,
  ],
  controllers: [OrdersController],
  providers: [OrderCheckoutService, OrdersService, OrderPaymentService, OrderReviewEligibilityService],
  exports: [OrdersService, OrderPaymentService, OrderReviewEligibilityService],
})
export class OrdersModule {}
