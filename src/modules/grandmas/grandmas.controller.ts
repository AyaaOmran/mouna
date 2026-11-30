import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags, ApiUnprocessableEntityResponse } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { GrandmasService } from './grandmas.service.js';
import { GrandmaResponse, PageMetaResponse } from './grandmas.responses.js';

class GrandmaListQuery {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ type: Boolean })
  @Transform(({ obj, key }) => {
    const value: unknown = (obj as Record<string, unknown>)[key];
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  })
  @IsOptional()
  @IsBoolean()
  is_grandma_of_month?: boolean;
}

class GrandmaPage {
  @ApiProperty({ type: [GrandmaResponse] }) data!: GrandmaResponse[];
  @ApiProperty({ type: PageMetaResponse }) meta!: PageMetaResponse;
}

@ApiTags('Catalog')
// TODO(dev1): apply the global authentication guard's public-route decorator [PENDING-G1]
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
    // TODO(dev3): compute ratings from delivered orders using the agreed read interface [PENDING-G8]
    return {
      data: result.data.map(({ id, name, image_url, story, bio, status, is_grandma_of_month: flag }) => ({
        id, name, image_url, story, bio, status, is_grandma_of_month: flag,
      })),
      meta: result.meta,
    };
  }
}
