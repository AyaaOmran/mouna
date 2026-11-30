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

@Module({
  imports: [ConfigModule, TypeOrmModule.forFeature([Category, Season])],
  controllers: [CategoriesController, SeasonsController],
  providers: [CategoryService, SeasonService, { provide: StoreDate, useClass: StoreDateService }],
  exports: [CategoryService, SeasonService],
})
export class CatalogModule {}
