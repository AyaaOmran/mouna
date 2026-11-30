import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StorageModule } from '../../common/storage/storage.module.js';
import { Product } from './entities/product.entity.js';
import { ProductImage } from './entities/product-image.entity.js';
import { Box } from './entities/box.entity.js';
import { BoxItem } from './entities/box-item.entity.js';
import { ProductsService } from './products.service.js';
import { ProductRulesService } from './product-rules.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Product, ProductImage, Box, BoxItem]), StorageModule],
  // TODO(dev1): register AdminProductsController after guard and activity writer integration [PENDING-G1]
  providers: [ProductsService, ProductRulesService],
  exports: [ProductsService],
})
export class ProductsModule {}
