import { Body, Controller, Get, Inject, Param, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiExtension, ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsString, MaxLength, Min, MinLength } from 'class-validator';
import type { Request } from 'express';
import type { EntityManager } from 'typeorm';
import { CategoryService } from './category.service.js';
import { asCatalogId } from './product-response.mapper.js';
import type { Category } from './entities/category.entity.js';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';

export class CategoryInputDto {
  @ApiProperty({ minLength: 1, maxLength: 100 })
  @Transform(({ obj, key }) => (obj as Record<string, unknown>)[key])
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;

  @ApiProperty({ enum: ['active', 'hidden'] })
  @IsIn(['active', 'hidden'])
  status!: 'active' | 'hidden';

  @ApiProperty()
  @Transform(({ obj, key }) => (obj as Record<string, unknown>)[key])
  @IsBoolean()
  allows_shipping!: boolean;
}

class CategoryIdParam {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  categoryId!: number;
}

class CategoryAdminResponse {
  @ApiProperty({ type: String }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: ['active', 'hidden'] }) status!: 'active' | 'hidden';
  @ApiProperty() allows_shipping!: boolean;
  @ApiProperty({ format: 'date-time' }) created_at!: Date;
  @ApiProperty({ format: 'date-time' }) updated_at!: Date;
}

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
