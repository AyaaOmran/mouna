import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiParam, ApiTags, ApiUnprocessableEntityResponse } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { Public } from '../../common/decorators/public.decorator.js';
import { PublicProductsQuery } from './public-products-query.dto.js';
import { PublicProductsService } from './public-products.service.js';
import { PublicProductPageResponse, PublicProductResponse } from './public-product.responses.js';

class ProductIdParam {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  productId!: number;
}

@ApiTags('Catalog')
@Public()
@Controller('products')
export class PublicProductsController {
  constructor(private readonly products: PublicProductsService) {}

  @Get()
  @ApiOperation({ operationId: 'listProducts' })
  @ApiOkResponse({ type: PublicProductPageResponse })
  @ApiUnprocessableEntityResponse({ description: 'Invalid catalog filters or pagination.' })
  list(@Query() query: PublicProductsQuery) {
    return this.products.list(query);
  }

  @Get(':productId')
  @ApiOperation({ operationId: 'getProduct' })
  @ApiOkResponse({ type: PublicProductResponse })
  @ApiParam({ name: 'productId', type: Number })
  @ApiNotFoundResponse({ description: 'Product not found.' })
  detail(@Param() params: ProductIdParam) {
    return this.products.detail(params.productId);
  }
}
