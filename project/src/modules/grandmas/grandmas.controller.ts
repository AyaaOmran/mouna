import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags, ApiUnprocessableEntityResponse } from '@nestjs/swagger';
import { GrandmasService } from './grandmas.service.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { GrandmaListQuery, GrandmaPage } from './dto/grandma-list.dto.js';

@ApiTags('Catalog')
@Public()
@Controller('grandmas')
export class GrandmasController {
  constructor(private readonly grandmas: GrandmasService) {}

  @Get()
  @ApiOperation({ operationId: 'listGrandmas', summary: 'List grandmas' })
  @ApiOkResponse({ type: GrandmaPage })
  @ApiUnprocessableEntityResponse()
  async list(@Query() query: GrandmaListQuery): Promise<GrandmaPage> {
    const { page, limit, q, is_grandma_of_month } = query;
    const result = await this.grandmas.list(page, limit, { publicOnly: true, q, is_grandma_of_month });
    return {
      data: result.data.map(({ id, name, image_url, story, bio, status, is_grandma_of_month: flag }) => ({
        id: String(id), name, image_url, story, bio, status, is_grandma_of_month: flag,
      })),
      meta: result.meta,
    };
  }
}
