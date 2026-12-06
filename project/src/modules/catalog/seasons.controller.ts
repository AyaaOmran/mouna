import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SeasonService } from './season.service.js';
import { StoreDate } from '../../common/store-date.service.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { SeasonQuery, SeasonPage } from './dto/seasons.dto.js';

export { StoreDate };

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
