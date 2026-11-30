import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import Joi from 'joi';
import { ThrottlerModule } from '@nestjs/throttler';
import { RedisThrottlerStorage } from './common/throttler-redis.storage.js';
import {
  createDataSourceOptions,
  databaseJoiSchema,
} from './database/database.config.js';
import { IdentityModule } from './modules/identity/identity.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath:
        process.env.NODE_ENV === 'test' ? ['.env.test', '.env'] : ['.env'],

      validationSchema: databaseJoiSchema.append({
        PORT: Joi.number().default(3000),
        CORS_ORIGIN: Joi.string().default('http://localhost:5173'),
        JWT_ACCESS_SECRET: Joi.string().min(32).required(),
        REDIS_URL: Joi.string().uri().required(),
        SMS_PROVIDER: Joi.string().valid('console', 'ultramsg').required(),
        ULTRAMSG_TOKEN: Joi.string().when('SMS_PROVIDER', {
          is: 'ultramsg',
          then: Joi.required(),
        }),
      }),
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
        entities: [],
        autoLoadEntities: true,
      }),
    }),

    IdentityModule,
  ],
})
export class AppModule {}
