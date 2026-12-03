import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import Joi from 'joi';
import { ThrottlerModule } from '@nestjs/throttler';
import { BullModule } from '@nestjs/bullmq';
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

export const environmentSchema = databaseJoiSchema
  .append({
    PORT: Joi.number().default(3000),
    CORS_ORIGIN: Joi.string().default('http://localhost:5173'),
    JWT_ACCESS_SECRET: Joi.string().min(32).required(),
    REDIS_URL: Joi.string().uri().required(),
    SMS_PROVIDER: Joi.string().valid('console', 'ultramsg', 'mock').required(),
    SMS_FALLBACK: Joi.string().valid('mock').allow('').optional(),
    OTP_DEMO_CODE: Joi.string().pattern(/^\d{6}$/).allow('').optional(),
    SMS_TIMEOUT_MS: Joi.number().integer().min(1).allow('').optional(),

    PAYMENT_PROVIDER: Joi.string().valid('unconfigured', 'mock').default('unconfigured'),
    PAYMENT_RETURN_URL: Joi.string().uri({ scheme: ['https'] }).optional(),
    MOCK_PAYMENT_SECRET: Joi.string().min(32).when('PAYMENT_PROVIDER', {
      is: 'mock',
      then: Joi.required(),
      otherwise: Joi.optional(),
    }),
    ULTRAMSG_TOKEN: Joi.string().when('SMS_PROVIDER', {
      is: 'ultramsg',
      then: Joi.required(),
    }),
    STORAGE_PROVIDER: Joi.string().valid('local', 's3').when('NODE_ENV', {
      is: 'production',
      then: Joi.required(),
      otherwise: Joi.string().default('local'),
    }),
    LOCAL_MEDIA_DIRECTORY: Joi.string().default('var/media'),
    MEDIA_DELIVERY_ORIGIN: Joi.string()
      .uri({ scheme: ['http', 'https'] })
      .default('http://localhost:3000/media/'),
    S3_BUCKET: Joi.string().optional(),
    S3_REGION: Joi.string().optional(),
  })
  .custom((environment, helpers) => {
    if (
      environment.STORAGE_PROVIDER === 's3' &&
      (!environment.S3_BUCKET || !environment.S3_REGION)
    ) {
      return helpers.error('any.invalid');
    }
    if (environment.NODE_ENV === 'production') {
      if (environment.PAYMENT_PROVIDER === 'mock') return helpers.error('any.invalid');
      if (environment.SMS_PROVIDER === 'mock') return helpers.error('any.invalid');
      if (environment.SMS_FALLBACK) return helpers.error('any.invalid');
      if (environment.OTP_DEMO_CODE) return helpers.error('any.invalid');
      const mediaUrl = new URL(environment.MEDIA_DELIVERY_ORIGIN);
      if (
        ['localhost', '127.0.0.1', '[::1]'].includes(mediaUrl.hostname) ||
        (environment.STORAGE_PROVIDER === 'local' && mediaUrl.protocol !== 'https:')
      ) {
        return helpers.error('any.invalid');
      }
    }
    return environment;
  });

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
  ],
})
export class AppModule {}
