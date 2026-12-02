import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StorageModule } from '../../common/storage/storage.module.js';
import { Product } from './entities/product.entity.js';
import { ProductImage } from './entities/product-image.entity.js';
import { Box } from './entities/box.entity.js';
import { BoxItem } from './entities/box-item.entity.js';
import { ProductsService } from './products.service.js';
import { ProductRulesService } from './product-rules.service.js';
import { PublicProductsService } from './public-products.service.js';
import { PublicProductsController } from './public-products.controller.js';
import { ProductRatingsModule } from '../reviews/product-ratings.module.js';
import { ProductPopularityModule } from '../orders/product-popularity.module.js';
import { CatalogModule } from './catalog.module.js';
import { GrandmasModule } from '../grandmas/grandmas.module.js';
import { ActivityLogModule } from '../identity/activity-log.module.js';
import { ActivityLogService, adminActor } from '../identity/activity-log.service.js';
import { AdminProductsController, ProductActivityWriter } from './admin-products.controller.js';
import { AdminProductImagesUploadController } from './admin-product-images-upload.controller.js';
import { PlanBoxReferenceModule } from '../subscriptions/plan-box-reference.module.js';

@Module({
  imports: [TypeOrmModule.forFeature([Product, ProductImage, Box, BoxItem]), StorageModule, ActivityLogModule, CatalogModule, GrandmasModule, PlanBoxReferenceModule, ProductRatingsModule, ProductPopularityModule],
  controllers: [AdminProductsController, AdminProductImagesUploadController, PublicProductsController],
  providers: [ProductsService, ProductRulesService, PublicProductsService, {
    provide: ProductActivityWriter,
    inject: [ActivityLogService],
    useFactory: (activity: ActivityLogService): ProductActivityWriter => ({
      record: (manager, request, entity, action) =>
        activity.record(manager, adminActor(request).id, action, action.split('.')[0], entity.id),
    }),
  }],
  exports: [ProductsService],
})
export class ProductsModule {}
