import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StoreDateService } from '../../common/store-date.service.js';
import { StoreDate } from '../../common/store-date.service.js';
import { UserPermission } from '../identity/entities/user-permission.entity.js';
import { SystemSetting } from '../identity/entities/system-setting.entity.js';
import { Grandma } from '../grandmas/entities/grandma.entity.js';
import { Product } from '../catalog/entities/product.entity.js';
import { Order } from '../orders/entities/order.entity.js';
import { OrderItem } from '../orders/entities/order-item.entity.js';
import { OrderStatusHistory } from '../orders/entities/order-status-history.entity.js';
import { Subscription } from '../subscriptions/entities/subscription.entity.js';
import { SubscriptionDelivery } from '../subscriptions/entities/subscription-delivery.entity.js';
import { SubscriptionPlan } from '../subscriptions/entities/subscription-plan.entity.js';
import { ReportsController } from './reports.controller.js';
import { DashboardService } from './dashboard.service.js';
import { ReportsService } from './reports.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([
    Order, OrderItem, OrderStatusHistory, Subscription, SubscriptionDelivery,
    SubscriptionPlan, Product, SystemSetting, Grandma, UserPermission,
  ])],
  controllers: [ReportsController],
  providers: [
    DashboardService,
    ReportsService,
    { provide: StoreDate, useClass: StoreDateService },
  ],
})
export class ReportsModule {}
