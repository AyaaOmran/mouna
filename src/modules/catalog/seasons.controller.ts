import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { SeasonService } from './season.service.js';
import { StoreDate } from '../../common/store-date.service.js';

export { StoreDate };
import { Public } from '../../common/decorators/public.decorator.js';

class SeasonQuery {
  @ApiPropertyOptional({ enum: ['upcoming', 'active', 'ended'] })
  @IsOptional()
  @IsIn(['upcoming', 'active', 'ended'])
  status?: 'upcoming' | 'active' | 'ended';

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
}

class SeasonResponse {
  @ApiProperty({ type: String }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ format: 'date' }) start_date!: string;
  @ApiProperty({ format: 'date' }) end_date!: string;
  @ApiProperty({ enum: ['upcoming', 'active', 'ended'] }) status!: string;
  @ApiProperty({ format: 'date-time' }) created_at!: Date;
  @ApiProperty({ format: 'date-time' }) updated_at!: Date;
}

class PageMeta {
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() total!: number;
  @ApiProperty() total_pages!: number;
}

class SeasonPage {
  @ApiProperty({ type: [SeasonResponse] }) data!: SeasonResponse[];
  @ApiProperty({ type: PageMeta }) meta!: PageMeta;
}

@ApiTags('Catalog')
@Public()
@Controller('seasons')
export class SeasonsController {
  constructor(
    private readonly seasons: SeasonService,
    @Inject(StoreDate) private readonly storeDate: StoreDate,
  ) {}

  @Get()
  @ApiOperation({ operationId: 'listSeasons' })
  @ApiOkResponse({ type: SeasonPage })
  list(@Query() query: SeasonQuery) {
    return this.seasons.list(query.page, query.limit, this.storeDate.today(), query.status);
  }
}
