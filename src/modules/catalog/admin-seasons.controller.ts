import { Body, Controller, Get, Inject, Param, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiExtension, ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsDateString, IsInt, IsString, Matches, MaxLength, Min, MinLength } from 'class-validator';
import type { Request } from 'express';
import type { EntityManager } from 'typeorm';
import type { Season } from './entities/season.entity.js';
import { SeasonService } from './season.service.js';
import { StoreDate } from './seasons.controller.js';

export class SeasonInputDto {
  @ApiProperty({ minLength: 1, maxLength: 100 })
  @Transform(({ obj, key }) => (obj as Record<string, unknown>)[key])
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;

  @ApiProperty({ format: 'date' })
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  start_date!: string;

  @ApiProperty({ format: 'date' })
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  end_date!: string;
}

class SeasonIdParam {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  seasonId!: number;
}

class SeasonAdminResponse {
  @ApiProperty() id!: number;
  @ApiProperty() name!: string;
  @ApiProperty({ format: 'date' }) start_date!: string;
  @ApiProperty({ format: 'date' }) end_date!: string;
  @ApiProperty({ enum: ['upcoming', 'active', 'ended'] }) status!: string;
  @ApiProperty({ format: 'date-time' }) created_at!: Date;
  @ApiProperty({ format: 'date-time' }) updated_at!: Date;
}

// TODO(dev1): adapt the shared transactional ActivityLog writer and authenticated actor interface [PENDING-G2]
export abstract class SeasonActivityWriter {
  abstract record(manager: EntityManager, request: Request, season: Season): Promise<void>;
}

// TODO(dev1): register only after the permission guard and its OR decorator exist [PENDING-G1]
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
  @ApiOperation({ operationId: 'adminListSeasons' })
  @ApiExtension('x-required-permission', ['products.view', 'products.create_edit'])
  @ApiOkResponse({ type: SeasonAdminResponse, isArray: true })
  async list(): Promise<SeasonAdminResponse[]> {
    const seasons = await this.seasons.listAdmin();
    const today = this.storeDate.today();
    return seasons.map((season) => this.map(season, today));
  }

  @Post()
  @ApiOperation({ operationId: 'adminCreateSeason' })
  @ApiExtension('x-required-permission', 'products.create_edit')
  @ApiCreatedResponse({ type: SeasonAdminResponse })
  async create(@Body() input: SeasonInputDto, @Req() request: Request): Promise<SeasonAdminResponse> {
    const season = await this.seasons.create(input, (manager, saved) => this.activity.record(manager, request, saved));
    return this.map(season);
  }

  @Put(':seasonId')
  @ApiOperation({ operationId: 'adminUpdateSeason' })
  @ApiExtension('x-required-permission', 'products.create_edit')
  @ApiOkResponse({ type: SeasonAdminResponse })
  async update(@Param() params: SeasonIdParam, @Body() input: SeasonInputDto, @Req() request: Request): Promise<SeasonAdminResponse> {
    const season = await this.seasons.update(params.seasonId, input, (manager, saved) => this.activity.record(manager, request, saved));
    return this.map(season);
  }

  private map(season: Season, today = this.storeDate.today()): SeasonAdminResponse {
    const { id, name, start_date, end_date, created_at, updated_at } = season;
    return { id, name, start_date, end_date, created_at, updated_at, status: this.seasons.status(season, today) };
  }
}
