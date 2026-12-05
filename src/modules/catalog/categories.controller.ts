import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CategoryService } from './category.service.js';
import { asCatalogId } from './product-response.mapper.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { CategoryResponse } from './dto/categories.response.js';

@ApiTags('Catalog')
@Public()
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoryService) {}

  @Get()
  @ApiOperation({ operationId: 'listCategories', summary: 'List active categories' })
  @ApiOkResponse({ type: CategoryResponse, isArray: true })
  async list(): Promise<CategoryResponse[]> {
    const categories = await this.categories.listPublic();
    return categories.map(({ id, name, status, created_at, updated_at }) => ({
      id: asCatalogId(id)!, name, status, created_at, updated_at,
    }));
  }
}
