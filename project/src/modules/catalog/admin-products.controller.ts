import { adminActor } from '../identity/activity-log.service.js';
import { adminFieldPermissions } from '../identity/admin-field-permission.js';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiExtension, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { EntityManager } from 'typeorm';
import type { Product } from './entities/product.entity.js';
import type { ProductImage } from './entities/product-image.entity.js';
import { ProductsService } from './products.service.js';
import { ProductDto, ProductQuery, IdParam, ImageIdParam, ImageInputDto, ImageResponse, ProductResponse, ProductPageResponse } from './dto/admin-products.dto.js';

export abstract class ProductActivityWriter {
  abstract record(manager: EntityManager, request: Request, entity: Product | ProductImage, action: string): Promise<void>;
}

@ApiTags('Admin - Catalog') @ApiBearerAuth() @Controller('admin/products')
export class AdminProductsController {
  constructor(private readonly products: ProductsService, @Inject(ProductActivityWriter) private readonly activity: ProductActivityWriter) {}

  @Get() @ApiOperation({ operationId: 'adminListProducts' }) @RequirePermission('products.view') @ApiExtension('x-required-permission', 'products.view') @ApiOkResponse({ type: ProductPageResponse })
  async list(@Query() query: ProductQuery) {
    const result = await this.products.list(query.page, query.limit, query);
    const data = await Promise.all(result.data.map((product) => this.products.view(product.id)));
    return { data, meta: result.meta };
  }

  @Get(':productId') @ApiOperation({ operationId: 'adminGetProduct' }) @RequirePermission('products.view') @ApiExtension('x-required-permission', 'products.view') @ApiOkResponse({ type: ProductResponse })
  async get(@Param() params: IdParam) { return this.products.view(params.productId); }

  @Post() @ApiOperation({ operationId: 'adminCreateProduct' }) @RequirePermission('products.create_edit') @ApiExtension('x-required-permission', 'products.create_edit') @ApiCreatedResponse({ type: ProductResponse })
  async create(@Body() input: ProductDto, @Req() request: Request) {
    const product = await this.products.save(input, (manager, entity) => this.activity.record(manager, request, entity, 'product.create'), undefined, adminFieldPermissions(adminActor(request)));
    return this.products.view(product.id);
  }

  @Put(':productId') @ApiOperation({ operationId: 'adminUpdateProduct' }) @RequirePermission('products.create_edit') @ApiExtension('x-required-permission', 'products.create_edit') @ApiOkResponse({ type: ProductResponse })
  async update(@Param() params: IdParam, @Body() input: ProductDto, @Req() request: Request) {
    const product = await this.products.save(input, (manager, entity) => this.activity.record(manager, request, entity, 'product.update'), params.productId, adminFieldPermissions(adminActor(request)));
    return this.products.view(product.id);
  }

  @Post(':productId/images') @ApiOperation({ operationId: 'adminAddProductImage' }) @RequirePermission('products.create_edit') @ApiExtension('x-required-permission', 'products.create_edit') @ApiCreatedResponse({ type: ImageResponse })
  async addImage(@Param() params: IdParam, @Body() input: ImageInputDto, @Req() request: Request) {
    const image = await this.products.addImage(params.productId, input.image_url, (manager, entity) => this.activity.record(manager, request, entity, 'product_image.create'));
    return { id: String(image.id), image_url: image.image_url };
  }

  @Delete(':productId/images/:imageId') @HttpCode(204) @ApiOperation({ operationId: 'adminDeleteProductImage' }) @RequirePermission('products.create_edit') @ApiExtension('x-required-permission', 'products.create_edit') @ApiNoContentResponse()
  async deleteImage(@Param() params: ImageIdParam, @Req() request: Request): Promise<void> {
    await this.products.deleteImage(params.productId, params.imageId, (manager, entity) => this.activity.record(manager, request, entity, 'product_image.delete'));
  }
}
