import { Body, Controller, Get, Inject, Param, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiExtension, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { EntityManager } from 'typeorm';
import type { Category } from './entities/category.entity.js';
import { CategoryService } from './category.service.js';
import { asCatalogId } from './product-response.mapper.js';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import { CategoryInputDto, CategoryIdParam, CategoryAdminResponse } from './dto/admin-categories.dto.js';

export abstract class CategoryActivityWriter {
  abstract record(manager: EntityManager, request: Request, category: Category): Promise<void>;
}

@ApiTags('Admin - Catalog')
@ApiBearerAuth()
@Controller('admin/categories')
export class AdminCategoriesController {
  constructor(
    private readonly categories: CategoryService,
    @Inject(CategoryActivityWriter) private readonly activity: CategoryActivityWriter,
  ) {}

  @Get()
  @RequirePermission('products.view', 'products.create_edit')
  @ApiOperation({ operationId: 'adminListCategories' })
  @ApiExtension('x-required-permission', ['products.view', 'products.create_edit'])
  @ApiOkResponse({ type: CategoryAdminResponse, isArray: true })
  async list(): Promise<CategoryAdminResponse[]> {
    return (await this.categories.listAdmin()).map((category) => this.map(category));
  }

  @Post()
  @RequirePermission('products.create_edit')
  @ApiOperation({ operationId: 'adminCreateCategory' })
  @ApiExtension('x-required-permission', 'products.create_edit')
  @ApiCreatedResponse({ type: CategoryAdminResponse })
  async create(@Body() input: CategoryInputDto, @Req() request: Request): Promise<CategoryAdminResponse> {
    const category = await this.categories.create(input, (manager, saved) => this.activity.record(manager, request, saved));
    return this.map(category);
  }

  @Put(':categoryId')
  @RequirePermission('products.create_edit')
  @ApiOperation({ operationId: 'adminUpdateCategory' })
  @ApiExtension('x-required-permission', 'products.create_edit')
  @ApiOkResponse({ type: CategoryAdminResponse })
  async update(@Param() params: CategoryIdParam, @Body() input: CategoryInputDto, @Req() request: Request): Promise<CategoryAdminResponse> {
    const category = await this.categories.update(params.categoryId, input, (manager, saved) => this.activity.record(manager, request, saved));
    return this.map(category);
  }

  private map(category: Category): CategoryAdminResponse {
    const { id, name, status, allows_shipping, created_at, updated_at } = category;
    return { id: asCatalogId(id)!, name, status, allows_shipping, created_at, updated_at };
  }
}
