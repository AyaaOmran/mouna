import { Controller, Get, Param, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiExtension, ApiOperation, ApiPropertyOptional, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import type { Request } from 'express';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator.js';
import { adminActor } from '../activity-log.service.js';
import { CustomersService } from './customers.service.js';

class CustomerListQuery {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 20, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

class CustomerIdParam {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  customerId!: number;
}

@ApiTags('Admin - Customers')
@ApiBearerAuth()
@Controller('admin/customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @RequirePermission('customers.view')
  @ApiOperation({ operationId: 'adminListCustomers', summary: 'List customer accounts' })
  @ApiExtension('x-required-permission', 'customers.view')
  @ApiResponse({ status: 200, description: 'Customers.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({ status: 422, description: 'Validation error.' })
  list(@Query() query: CustomerListQuery) {
    return this.customers.list(query);
  }

  @Get(':customerId')
  @RequirePermission('customers.view')
  @ApiOperation({ operationId: 'adminGetCustomer', summary: 'Customer account with active addresses' })
  @ApiExtension('x-required-permission', 'customers.view')
  @ApiResponse({ status: 200, description: 'Customer.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({ status: 404, description: 'Not found.' })
  detail(@Param() params: CustomerIdParam, @Req() request: Request) {
    return this.customers.detail(params.customerId, adminActor(request));
  }
}
