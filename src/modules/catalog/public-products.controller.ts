import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiParam, ApiTags, ApiUnprocessableEntityResponse } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator.js';
import { PublicProductsQuery } from './dto/public-products-query.dto.js';
import { PublicProductsService } from './public-products.service.js';
import { PublicProductPageResponse, PublicProductResponse } from './dto/public-product.responses.js';
import { ProductIdParam } from './dto/public-product-id.dto.js';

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
