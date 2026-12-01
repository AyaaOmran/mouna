import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { CategoryService } from './category.service.js';
import { Public } from '../../common/decorators/public.decorator.js';

class CategoryResponse {
  @ApiProperty()
  id!: number;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: ['active', 'hidden'] })
  status!: 'active' | 'hidden';

  @ApiProperty({ format: 'date-time' })
  created_at!: Date;

  @ApiProperty({ format: 'date-time' })
  updated_at!: Date;
}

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
      id, name, status, created_at, updated_at,
    }));
  }
}
