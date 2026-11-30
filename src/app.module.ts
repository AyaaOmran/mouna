import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import Joi from 'joi';
import {
  createDataSourceOptions,
  databaseJoiSchema,
} from './database/database.config.js';
import { DeliveryModule } from './modules/delivery/delivery.module.js';
import { PaymentsModule } from './modules/payments/payments.module.js';
import { IdentityModule } from './modules/identity/identity.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: databaseJoiSchema.append({
        PORT: Joi.number().default(3000),
        CORS_ORIGIN: Joi.string().default('http://localhost:5173'),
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
  ],
})
export class AppModule {}
