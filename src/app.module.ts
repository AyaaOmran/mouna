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
import { StorageModule } from './common/storage/storage.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { GrandmasModule } from './modules/grandmas/grandmas.module.js';

const environmentSchema = databaseJoiSchema
  .append({
    PORT: Joi.number().default(3000),
    CORS_ORIGIN: Joi.string().default('http://localhost:5173'),
    STORAGE_PROVIDER: Joi.string().valid('local', 's3').default('local'),
    LOCAL_MEDIA_DIRECTORY: Joi.string().default('var/media'),
    MEDIA_DELIVERY_ORIGIN: Joi.string().uri({ scheme: ['http', 'https'] }).default('http://localhost:3000/media/'),
    S3_BUCKET: Joi.string().optional(),
    S3_REGION: Joi.string().optional(),
  })
  .custom((environment, helpers) => {
    if (environment.STORAGE_PROVIDER === 's3' && (!environment.S3_BUCKET || !environment.S3_REGION)) {
      return helpers.error('any.invalid');
    }
    if (environment.NODE_ENV === 'production') {
      const mediaUrl = new URL(environment.MEDIA_DELIVERY_ORIGIN);
      if (environment.STORAGE_PROVIDER !== 's3' || ['localhost', '127.0.0.1', '::1'].includes(mediaUrl.hostname)) {
        return helpers.error('any.invalid');
      }
    }
    return environment;
  });

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: environmentSchema,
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
  ],
})
export class AppModule {}
