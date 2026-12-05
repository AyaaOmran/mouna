import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule } from '@nestjs/throttler';
import { BullModule } from '@nestjs/bullmq';
import { ChatbotModule } from './chatbot/chatbot.module.js';
import { RedisThrottlerStorage } from './common/throttler-redis.storage.js';
import {
  createDataSourceOptions,
  databaseJoiSchema,
} from './database/database.config.js';
import { DeliveryModule } from './modules/delivery/delivery.module.js';
import { PaymentsModule } from './modules/payments/payments.module.js';
import { IdentityModule } from './modules/identity/identity.module.js';
import { StorageModule } from './common/storage/storage.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { GrandmasModule } from './modules/grandmas/grandmas.module.js';
import { ProductsModule } from './modules/catalog/products.module.js';
import { OrdersModule } from './modules/orders/orders.module.js';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { SubscriptionRemindersModule } from './modules/identity/subscription-reminders.module.js';
import { ReviewsModule } from './modules/reviews/reviews.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { environmentSchema } from './config/environment.schema.js';

export { environmentSchema } from './config/environment.schema.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath:
        process.env.NODE_ENV === 'test' ? ['.env.test', '.env'] : ['.env'],
      validationSchema: environmentSchema,
    }),

    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const url = new URL(config.getOrThrow<string>('REDIS_URL'));
        const database = url.pathname.slice(1);
        return {
          connection: {
            host: url.hostname,
            port: Number(url.port || 6379),
            ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
            ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
            ...(database ? { db: Number(database) } : {}),
            ...(url.protocol === 'rediss:' ? { tls: {} } : {}),
          },
        };
      },
    }),

    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        throttlers: [
          {
            name: 'auth',
            limit: 5,
            ttl: 10 * 60 * 1000,
            blockDuration: 10 * 60 * 1000,
          },
        ],
        storage: new RedisThrottlerStorage(configService),
        getTracker: (request: Record<string, unknown>) => {
          const body = request.body as Record<string, unknown> | undefined;
          const phone =
            typeof body?.phone === 'string' ? body.phone.trim() : '';
          if (phone) return `phone:${phone}`;
          const ip = typeof request.ip === 'string' ? request.ip : '';
          return `ip:${ip || 'unknown'}`;
        },
      }),
    }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        ...createDataSourceOptions((key) => configService.get(key)),
        // Nest registers entities via forFeature; omit filesystem globs so
        // Vitest E2E does not dynamic-import raw src/**/*.entity.ts.
        entities: [],
        autoLoadEntities: true,
      }),
    }),

    DeliveryModule,
    PaymentsModule,
    IdentityModule,
    StorageModule,
    CatalogModule,
    GrandmasModule,
    ProductsModule,
    OrdersModule,
    SubscriptionsModule,
    NotificationsModule,
    SubscriptionRemindersModule,
    ReviewsModule,
    ReportsModule,
    ChatbotModule,
  ],
})
export class AppModule {}
