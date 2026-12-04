import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { adminActor } from '../identity/activity-log.service.js';
import { CheckoutRequestDto } from './dto/checkout-request.dto.js';
import { CreateOrderRequestDto } from './dto/create-order-request.dto.js';
import { ListMyOrdersQuery } from './dto/list-my-orders.query.js';
import { OptionalReasonRequestDto } from './dto/optional-reason-request.dto.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UserRole } from '../identity/entities/user.entity.js';
import { OrdersService } from './orders.service.js';

@ApiTags('Orders')
@Roles(UserRole.CUSTOMER)
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post('preview')
  @HttpCode(200)
  @ApiOperation({ operationId: 'previewOrder', summary: 'Re-validate the cart and price it (no order is created)' })
  @ApiResponse({ status: 200, description: 'Preview.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 422, description: 'Order validation failed.' })
  preview(@Req() req: Request, @Body() body: CheckoutRequestDto) {
    return this.orders.preview(adminActor(req).id, body);
  }

  @Get()
  @ApiOperation({ operationId: 'listMyOrders', summary: 'My orders' })
  @ApiResponse({ status: 200, description: 'Orders (newest first).' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 422, description: 'Validation error.' })
  listMyOrders(@Req() req: Request, @Query() query: ListMyOrdersQuery) {
    return this.orders.listMyOrders(adminActor(req).id, query);
  }

  @Post(':orderId/cancel')
  @HttpCode(200)
  @ApiOperation({ operationId: 'cancelMyOrder', summary: 'Cancel my order' })
  @ApiResponse({ status: 200, description: 'Cancelled.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 404, description: 'Not found.' })
  @ApiResponse({ status: 409, description: 'Invalid transition.' })
  @ApiResponse({ status: 422, description: 'Validation error.' })
  cancelMyOrder(
    @Req() req: Request,
    @Param('orderId', ParseIntPipe) orderId: number,
    @Body() body: OptionalReasonRequestDto,
  ) {
    return this.orders.cancelMyOrder(adminActor(req).id, orderId, body);
  }

  @Get(':orderId')
  @ApiOperation({ operationId: 'getMyOrder', summary: 'My order details and timeline' })
  @ApiResponse({ status: 200, description: 'Order.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 404, description: 'Not found.' })
  getMyOrder(
    @Req() req: Request,
    @Param('orderId', ParseIntPipe) orderId: number,
  ) {
    return this.orders.getMyOrder(adminActor(req).id, orderId);
  }

  @Post()
  @ApiOperation({ operationId: 'createOrder', summary: 'Create an order (unified checkout)' })
  @ApiResponse({ status: 201, description: 'Order created.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 409, description: 'Price changed or stock conflict.' })
  @ApiResponse({ status: 422, description: 'Order validation failed.' })
  async create(
    @Req() req: Request,
    @Body() body: CreateOrderRequestDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.orders.create(adminActor(req).id, body);
    res.status(201);
    res.setHeader('Location', result.location);
    return result.body;
  }
}