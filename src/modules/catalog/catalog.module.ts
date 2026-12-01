import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Category } from './entities/category.entity.js';
import { Season } from './entities/season.entity.js';
import { CategoryService } from './category.service.js';
import { SeasonService } from './season.service.js';
import { CategoriesController } from './categories.controller.js';
import { SeasonsController, StoreDate } from './seasons.controller.js';
import { StoreDateService } from './store-date.service.js';
import { ActivityLogModule } from '../identity/activity-log.module.js';
import { AdminCategoriesController, CategoryActivityWriter } from './admin-categories.controller.js';
import { AdminSeasonsController, SeasonActivityWriter } from './admin-seasons.controller.js';
import { CatalogCategoryActivityWriter, CatalogSeasonActivityWriter } from './catalog-activity-writers.js';

@Module({
  imports: [ConfigModule, ActivityLogModule, TypeOrmModule.forFeature([Category, Season])],
  controllers: [CategoriesController, SeasonsController, AdminCategoriesController, AdminSeasonsController],
  providers: [CategoryService, SeasonService, { provide: StoreDate, useClass: StoreDateService }, { provide: CategoryActivityWriter, useClass: CatalogCategoryActivityWriter }, { provide: SeasonActivityWriter, useClass: CatalogSeasonActivityWriter }],
  exports: [CategoryService, SeasonService, StoreDate],
})
export class CatalogModule {}
