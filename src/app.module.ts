import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import Joi from 'joi';
import {
  createDataSourceOptions,
  databaseJoiSchema,
} from './database/database.config.js';
import { IdentityModule } from './modules/identity/identity.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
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

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        ...createDataSourceOptions((key) => configService.get(key)),
        autoLoadEntities: true,
      }),
    }),

    IdentityModule,
  ],
})
export class AppModule {}
