import { adminActor } from '../identity/activity-log.service.js';
import { adminFieldPermissions } from '../identity/admin-field-permission.js';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiConflictResponse, ApiCreatedResponse, ApiExtension, ApiForbiddenResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse, ApiUnprocessableEntityResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import type { EntityManager } from 'typeorm';
import type { Grandma } from './entities/grandma.entity.js';
import type { Recipe } from './entities/recipe.entity.js';
import type { VoiceMessage } from './entities/voice-message.entity.js';
import { GrandmasService } from './grandmas.service.js';
import { GrandmaAdminPageResponse, GrandmaAdminResponse, RecipeResponse } from './dto/grandmas.responses.js';
import { GrandmaInputDto, RecipeInputDto, RecipeIdParam, AdminGrandmaQuery } from './dto/admin-grandmas.dto.js';
import { GrandmaIdParam } from './dto/grandma-id.dto.js';

export abstract class GrandmaActivityWriter {
  abstract record(manager: EntityManager, request: Request, entity: Grandma | Recipe | VoiceMessage, action: string): Promise<void>;
}

@ApiTags('Admin - Grandmas')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@ApiForbiddenResponse()
@Controller('admin')
export class AdminGrandmasController {
  constructor(private readonly grandmas: GrandmasService, @Inject(GrandmaActivityWriter) private readonly activity: GrandmaActivityWriter) {}

  @Get('grandmas') @ApiOperation({ operationId: 'adminListGrandmas' }) @RequirePermission('grandmas.view') @ApiExtension('x-required-permission', 'grandmas.view') @ApiOkResponse({ type: GrandmaAdminPageResponse }) @ApiUnprocessableEntityResponse()
  async list(@Query() query: AdminGrandmaQuery) {
    const result = await this.grandmas.list(query.page, query.limit, { status: query.status, q: query.q });
    return { data: result.data.map((grandma) => this.grandmaResponse(grandma)), meta: result.meta };
  }

  @Get('grandmas/:grandmaId') @ApiOperation({ operationId: 'adminGetGrandma' }) @RequirePermission('grandmas.view') @ApiExtension('x-required-permission', 'grandmas.view') @ApiOkResponse({ type: GrandmaAdminResponse }) @ApiNotFoundResponse()
  async get(@Param() params: GrandmaIdParam) { return this.grandmaResponse(await this.grandmas.get(params.grandmaId)); }

  @Post('grandmas') @ApiOperation({ operationId: 'adminCreateGrandma' }) @RequirePermission('grandmas.create_edit') @ApiExtension('x-required-permission', 'grandmas.create_edit') @ApiCreatedResponse({ type: GrandmaAdminResponse }) @ApiUnprocessableEntityResponse()
  async create(@Body() input: GrandmaInputDto, @Req() request: Request) {
    return this.grandmaResponse(await this.grandmas.create(input, (manager, entity) => this.activity.record(manager, request, entity, 'grandma.create')));
  }

  @Put('grandmas/:grandmaId') @ApiOperation({ operationId: 'adminUpdateGrandma' }) @RequirePermission('grandmas.create_edit') @ApiExtension('x-required-permission', 'grandmas.create_edit') @ApiOkResponse({ type: GrandmaAdminResponse }) @ApiNotFoundResponse() @ApiUnprocessableEntityResponse()
  async update(@Param() params: GrandmaIdParam, @Body() input: GrandmaInputDto, @Req() request: Request) {
    return this.grandmaResponse(await this.grandmas.update(params.grandmaId, input, (manager, entity) => this.activity.record(manager, request, entity, 'grandma.update'), adminFieldPermissions(adminActor(request))));
  }

  @Put('grandmas/:grandmaId/grandma-of-month') @ApiOperation({ operationId: 'adminSetGrandmaOfMonth' }) @RequirePermission('grandmas.set_of_month') @ApiExtension('x-required-permission', 'grandmas.set_of_month') @ApiOkResponse({ type: GrandmaAdminResponse }) @ApiNotFoundResponse() @ApiConflictResponse()
  async setOfMonth(@Param() params: GrandmaIdParam, @Req() request: Request) {
    return this.grandmaResponse(await this.grandmas.setOfMonth(params.grandmaId, (manager, entity) => this.activity.record(manager, request, entity, 'grandma.set_of_month')));
  }

  @Get('grandmas/:grandmaId/recipes') @ApiOperation({ operationId: 'adminListRecipes' }) @RequirePermission('grandmas.view') @ApiExtension('x-required-permission', 'grandmas.view') @ApiOkResponse({ type: RecipeResponse, isArray: true }) @ApiNotFoundResponse()
  async recipes(@Param() params: GrandmaIdParam) { return (await this.grandmas.listRecipes(params.grandmaId)).map((recipe) => this.recipeResponse(recipe)); }

  @Post('grandmas/:grandmaId/recipes') @ApiOperation({ operationId: 'adminCreateRecipe' }) @RequirePermission('grandmas.create_edit') @ApiExtension('x-required-permission', 'grandmas.create_edit') @ApiCreatedResponse({ type: RecipeResponse }) @ApiNotFoundResponse() @ApiUnprocessableEntityResponse()
  async createRecipe(@Param() params: GrandmaIdParam, @Body() input: RecipeInputDto, @Req() request: Request) {
    return this.recipeResponse(await this.grandmas.createRecipe(params.grandmaId, input, (manager, entity) => this.activity.record(manager, request, entity, 'recipe.create')));
  }

  @Put('recipes/:recipeId') @ApiOperation({ operationId: 'adminUpdateRecipe' }) @RequirePermission('grandmas.create_edit') @ApiExtension('x-required-permission', 'grandmas.create_edit') @ApiOkResponse({ type: RecipeResponse }) @ApiNotFoundResponse() @ApiUnprocessableEntityResponse()
  async updateRecipe(@Param() params: RecipeIdParam, @Body() input: RecipeInputDto, @Req() request: Request) {
    return this.recipeResponse(await this.grandmas.updateRecipe(params.recipeId, input, (manager, entity) => this.activity.record(manager, request, entity, 'recipe.update')));
  }

  @Delete('recipes/:recipeId') @HttpCode(204) @ApiOperation({ operationId: 'adminDeleteRecipe' }) @RequirePermission('grandmas.create_edit') @ApiExtension('x-required-permission', 'grandmas.create_edit') @ApiNoContentResponse() @ApiNotFoundResponse()
  async deleteRecipe(@Param() params: RecipeIdParam, @Req() request: Request): Promise<void> {
    await this.grandmas.deleteRecipe(params.recipeId, (manager, entity) => this.activity.record(manager, request, entity, 'recipe.delete'));
  }

  private grandmaResponse(grandma: Grandma) {
    const { id, name, image_url, story, bio, admin_phone, order_hours_from, order_hours_to, status, is_grandma_of_month, created_at, updated_at } = grandma;
    return {
      id: String(id),
      name,
      image_url,
      story,
      bio,
      admin_phone,
      order_hours_from,
      order_hours_to,
      status,
      is_grandma_of_month,
      created_at,
      updated_at,
    };
  }

  private recipeResponse(recipe: Recipe) {
    const { id, grandma_id, title, content, created_at, updated_at } = recipe;
    return {
      id: String(id),
      grandma_id: String(grandma_id),
      title,
      content,
      created_at,
      updated_at,
    };
  }
}
