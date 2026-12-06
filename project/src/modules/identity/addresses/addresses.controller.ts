import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { Request } from 'express';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { adminActor } from '../activity-log.service.js';
import { AddressInputDto } from './address-input.dto.js';
import { AddressResponseDto } from './address-response.dto.js';
import { UserRole } from '../entities/user.entity.js';
import { AddressesService } from './addresses.service.js';

@Roles(UserRole.CUSTOMER)
@Controller('me/addresses')
export class AddressesController {
  constructor(private readonly addresses: AddressesService) {}

  @Get()
  @ApiOperation({ operationId: 'listMyAddresses' })
  @ApiOkResponse({ type: AddressResponseDto, isArray: true })
  list(@Req() request: Request) {
    return this.addresses.list(adminActor(request).id);
  }

  @Post()
  @ApiOperation({ operationId: 'createMyAddress' })
  @ApiCreatedResponse({ type: AddressResponseDto })
  create(@Req() request: Request, @Body() input: AddressInputDto) {
    return this.addresses.create(adminActor(request).id, input);
  }

  @Get(':addressId')
  @ApiOperation({ operationId: 'getMyAddress' })
  @ApiOkResponse({ type: AddressResponseDto })
  get(@Req() request: Request, @Param('addressId', ParseIntPipe) addressId: number) {
    return this.addresses.get(adminActor(request).id, addressId);
  }

  @Put(':addressId')
  @ApiOperation({ operationId: 'updateMyAddress' })
  @ApiOkResponse({ type: AddressResponseDto })
  update(
    @Req() request: Request,
    @Param('addressId', ParseIntPipe) addressId: number,
    @Body() input: AddressInputDto,
  ) {
    return this.addresses.update(adminActor(request).id, addressId, input);
  }

  @Delete(':addressId')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteMyAddress' })
  @ApiNoContentResponse()
  async delete(@Req() request: Request, @Param('addressId', ParseIntPipe) addressId: number): Promise<void> {
    await this.addresses.delete(adminActor(request).id, addressId);
  }
}
