import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiExtension, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsPositive, IsString, IsUrl, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import type { Request } from 'express';
import type { EntityManager } from 'typeorm';
import type { Product } from './entities/product.entity.js';
import type { ProductImage } from './entities/product-image.entity.js';
import { ProductsService, ProductReferences } from './products.service.js';

class ChannelsDto {
  @ApiProperty() @IsBoolean() regular!: boolean;
  @ApiProperty() @IsBoolean() shipping!: boolean;
  @ApiProperty() @IsBoolean() event!: boolean;
}
class BoxItemDto {
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) product_id?: number;
  @ApiPropertyOptional({ maxLength: 200 }) @IsOptional() @IsString() @MaxLength(200) item_name?: string;
  @ApiProperty({ minimum: 0, exclusiveMinimum: true }) @Type(() => Number) @IsNumber() @IsPositive() quantity!: number;
}
class BoxDto {
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) voice_message_id?: number;
  @ApiProperty({ type: [BoxItemDto] }) @ValidateNested({ each: true }) @Type(() => BoxItemDto) items!: BoxItemDto[];
}
class ProductDto {
  @ApiProperty() @Type(() => Number) @IsInt() @Min(1) grandma_id!: number;
  @ApiProperty() @Type(() => Number) @IsInt() @Min(1) category_id!: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) season_id?: number | null;
  @ApiProperty({ maxLength: 200 }) @IsString() @MinLength(1) @MaxLength(200) name!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string | null;
  @ApiProperty() @Type(() => Number) @IsNumber() @Min(0) price!: number;
  @ApiProperty({ maxLength: 50 }) @IsString() @MinLength(1) @MaxLength(50) sale_unit!: string;
  @ApiPropertyOptional({ maxLength: 500 }) @IsOptional() @IsString() @MaxLength(500) storage_method?: string | null;
  @ApiProperty({ enum: ['draft', 'active', 'hidden'] }) @IsIn(['draft', 'active', 'hidden']) status!: Product['status'];
  @ApiProperty({ enum: ['ready', 'made_to_order'] }) @IsIn(['ready', 'made_to_order']) fulfillment_type!: Product['fulfillment_type'];
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) lead_time_days?: number | null;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) stock?: number | null;
  @ApiProperty() @IsBoolean() allow_scheduling!: boolean;
  @ApiProperty({ type: ChannelsDto }) @ValidateNested() @Type(() => ChannelsDto) channels!: ChannelsDto;
  @ApiPropertyOptional({ type: BoxDto }) @IsOptional() @ValidateNested() @Type(() => BoxDto) box?: BoxDto | null;
}
class ProductQuery {
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) @IsInt() @Min(1) page = 1;
  @ApiPropertyOptional({ default: 20, maximum: 100 }) @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @ApiPropertyOptional({ maxLength: 100 }) @IsOptional() @IsString() @MaxLength(100) q?: string;
  @ApiPropertyOptional({ enum: ['draft', 'active', 'hidden'] }) @IsOptional() @IsIn(['draft', 'active', 'hidden']) status?: Product['status'];
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) grandma_id?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) category_id?: number;
  @ApiPropertyOptional({ enum: ['available', 'made_to_order', 'unavailable'] }) @IsOptional() @IsIn(['available', 'made_to_order', 'unavailable']) availability?: string;
  @ApiPropertyOptional() @Transform(({ value }) => value === 'true' ? true : value === 'false' ? false : value) @IsOptional() @IsBoolean() is_box?: boolean;
}
class IdParam { @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) productId!: number; }
class ImageIdParam extends IdParam { @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) imageId!: number; }
class ImageInputDto { @ApiProperty({ format: 'uri' }) @IsUrl({ require_protocol: true, require_tld: false }) image_url!: string; }
class ImageResponse { @ApiProperty() id!: number; @ApiProperty({ format: 'uri' }) image_url!: string; }
class GrandmaRefResponse { @ApiProperty() id!: number; @ApiProperty() name!: string; }
class CategoryResponse { @ApiProperty() id!: number; @ApiProperty() name!: string; @ApiProperty({ enum: ['active', 'hidden'] }) status!: string; @ApiProperty() allows_shipping!: boolean; }
class SeasonResponse { @ApiProperty() id!: number; @ApiProperty() name!: string; @ApiProperty({ format: 'date' }) start_date!: string; @ApiProperty({ format: 'date' }) end_date!: string; }
class BoxItemResponse { @ApiProperty() id!: number; @ApiPropertyOptional({ nullable: true }) product_id?: number | null; @ApiPropertyOptional({ nullable: true }) item_name?: string | null; @ApiProperty() quantity!: number; }
class BoxResponse { @ApiPropertyOptional({ nullable: true }) voice_message_id?: number | null; @ApiProperty({ type: [BoxItemResponse] }) items!: BoxItemResponse[]; }
class ProductResponse {
  @ApiProperty() id!: number;
  @ApiProperty({ type: GrandmaRefResponse }) grandma!: GrandmaRefResponse;
  @ApiProperty({ type: CategoryResponse }) category!: CategoryResponse;
  @ApiPropertyOptional({ type: SeasonResponse, nullable: true }) season?: SeasonResponse | null;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ nullable: true }) description?: string | null;
  @ApiProperty() price!: number;
  @ApiProperty() sale_unit!: string;
  @ApiPropertyOptional({ nullable: true }) storage_method?: string | null;
  @ApiProperty({ enum: ['draft', 'active', 'hidden'] }) status!: string;
  @ApiProperty({ enum: ['ready', 'made_to_order'] }) fulfillment_type!: string;
  @ApiPropertyOptional({ nullable: true }) lead_time_days?: number | null;
  @ApiPropertyOptional({ nullable: true }) stock?: number | null;
  @ApiProperty() allow_scheduling!: boolean;
  @ApiProperty({ type: ChannelsDto }) channels!: ChannelsDto;
  @ApiProperty({ enum: ['available', 'made_to_order', 'unavailable'] }) availability!: string;
  @ApiPropertyOptional({ nullable: true }) rating_avg?: number | null;
  @ApiProperty({ type: [ImageResponse] }) images!: ImageResponse[];
  @ApiProperty() is_box!: boolean;
  @ApiPropertyOptional({ type: BoxResponse, nullable: true }) box?: BoxResponse | null;
  @ApiPropertyOptional({ format: 'date-time' }) created_at?: Date;
  @ApiPropertyOptional({ format: 'date-time' }) updated_at?: Date;
}
class PageMetaResponse { @ApiProperty() page!: number; @ApiProperty() limit!: number; @ApiProperty() total!: number; @ApiProperty() total_pages!: number; }
class ProductPageResponse { @ApiProperty({ type: [ProductResponse] }) data!: ProductResponse[]; @ApiProperty({ type: PageMetaResponse }) meta!: PageMetaResponse; }

// TODO(dev1): replace with the shared transactional activity writer and authenticated actor [PENDING-G2]
export abstract class ProductActivityWriter {
  abstract record(manager: EntityManager, request: Request, entity: Product | ProductImage): Promise<void>;
}

// TODO(dev1): register only after the global permission guard and field permissions exist [PENDING-G1]
@ApiTags('Admin - Catalog') @ApiBearerAuth() @Controller('admin/products')
export class AdminProductsController {
  constructor(private readonly products: ProductsService, @Inject(ProductReferences) private readonly references: ProductReferences, @Inject(ProductActivityWriter) private readonly activity: ProductActivityWriter) {}

  @Get() @ApiOperation({ operationId: 'adminListProducts' }) @ApiExtension('x-required-permission', 'products.view') @ApiOkResponse({ type: ProductPageResponse })
  async list(@Query() query: ProductQuery) {
    const result = await this.products.list(query.page, query.limit, query);
    const data = await Promise.all(result.data.map((product) => this.products.view(product.id)));
    return { data, meta: result.meta };
  }

  @Get(':productId') @ApiOperation({ operationId: 'adminGetProduct' }) @ApiExtension('x-required-permission', 'products.view') @ApiOkResponse({ type: ProductResponse })
  async get(@Param() params: IdParam) { return this.products.view(params.productId); }

  @Post() @ApiOperation({ operationId: 'adminCreateProduct' }) @ApiExtension('x-required-permission', 'products.create_edit') @ApiCreatedResponse({ type: ProductResponse })
  async create(@Body() input: ProductDto, @Req() request: Request) {
    const product = await this.products.save(input, this.references, (manager, entity) => this.activity.record(manager, request, entity));
    return this.products.view(product.id);
  }

  @Put(':productId') @ApiOperation({ operationId: 'adminUpdateProduct' }) @ApiExtension('x-required-permission', 'products.create_edit') @ApiOkResponse({ type: ProductResponse })
  async update(@Param() params: IdParam, @Body() input: ProductDto, @Req() request: Request) {
    const product = await this.products.save(input, this.references, (manager, entity) => this.activity.record(manager, request, entity), params.productId);
    return this.products.view(product.id);
  }

  @Post(':productId/images') @ApiOperation({ operationId: 'adminAddProductImage' }) @ApiExtension('x-required-permission', 'products.create_edit') @ApiCreatedResponse({ type: ImageResponse })
  async addImage(@Param() params: IdParam, @Body() input: ImageInputDto, @Req() request: Request) {
    const image = await this.products.addImage(params.productId, input.image_url, (manager, entity) => this.activity.record(manager, request, entity));
    return { id: image.id, image_url: image.image_url };
  }

  @Delete(':productId/images/:imageId') @HttpCode(204) @ApiOperation({ operationId: 'adminDeleteProductImage' }) @ApiExtension('x-required-permission', 'products.create_edit') @ApiNoContentResponse()
  async deleteImage(@Param() params: ImageIdParam, @Req() request: Request): Promise<void> {
    await this.products.deleteImage(params.productId, params.imageId, (manager, entity) => this.activity.record(manager, request, entity));
  }
}
