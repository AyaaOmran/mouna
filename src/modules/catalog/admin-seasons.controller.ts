import { Body, Controller, Get, Inject, Param, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiExtension, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { EntityManager } from 'typeorm';
import type { Season } from './entities/season.entity.js';
import { asCatalogId } from './product-response.mapper.js';
import { SeasonService } from './season.service.js';
import { StoreDate } from './seasons.controller.js';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import { SeasonInputDto, SeasonIdParam, SeasonAdminResponse } from './dto/admin-seasons.dto.js';

export abstract class SeasonActivityWriter {
  abstract record(manager: EntityManager, request: Request, season: Season): Promise<void>;
}

@ApiTags('Admin - Catalog')
@ApiBearerAuth()
@Controller('admin/seasons')
export class AdminSeasonsController {
  constructor(
    private readonly seasons: SeasonService,
    @Inject(SeasonActivityWriter) private readonly activity: SeasonActivityWriter,
    @Inject(StoreDate) private readonly storeDate: StoreDate,
  ) {}

  @Get()
  @RequirePermission('products.view', 'products.create_edit')
  @ApiOperation({ operationId: 'adminListSeasons' })
  @ApiExtension('x-required-permission', ['products.view', 'products.create_edit'])
  @ApiOkResponse({ type: SeasonAdminResponse, isArray: true })
  async list(): Promise<SeasonAdminResponse[]> {
    const seasons = await this.seasons.listAdmin();
    const today = this.storeDate.today();
    return seasons.map((season) => this.map(season, today));
  }

  @Post()
  @RequirePermission('products.create_edit')
  @ApiOperation({ operationId: 'adminCreateSeason' })
  @ApiExtension('x-required-permission', 'products.create_edit')
  @ApiCreatedResponse({ type: SeasonAdminResponse })
  async create(@Body() input: SeasonInputDto, @Req() request: Request): Promise<SeasonAdminResponse> {
    const season = await this.seasons.create(input, (manager, saved) => this.activity.record(manager, request, saved));
    return this.map(season);
  }

  @Put(':seasonId')
  @RequirePermission('products.create_edit')
  @ApiOperation({ operationId: 'adminUpdateSeason' })
  @ApiExtension('x-required-permission', 'products.create_edit')
  @ApiOkResponse({ type: SeasonAdminResponse })
  async update(@Param() params: SeasonIdParam, @Body() input: SeasonInputDto, @Req() request: Request): Promise<SeasonAdminResponse> {
    const season = await this.seasons.update(params.seasonId, input, (manager, saved) => this.activity.record(manager, request, saved));
    return this.map(season);
  }

  private map(season: Season, today = this.storeDate.today()): SeasonAdminResponse {
    const { id, name, start_date, end_date, created_at, updated_at } = season;
    return { id: asCatalogId(id)!, name, start_date, end_date, created_at, updated_at, status: this.seasons.status(season, today) };
  }
}
