import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiExtension,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import type { Request } from 'express';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import { adminActor } from '../identity/activity-log.service.js';
import { AdminOrdersService } from './admin-orders.service.js';
import { AdminListOrdersQuery } from './dto/admin-list-orders.query.js';
import {
  AdminOrderUpdateDto,
  assertAdminOrderUpdate,
} from './dto/admin-order-update.dto.js';
import { OrderStatusUpdateRequestDto } from './dto/order-status-update-request.dto.js';
import { RefundInputDto } from './dto/refund-input.dto.js';
import { RequiredReasonRequestDto } from './dto/required-reason-request.dto.js';
import { ShipmentInputDto } from './dto/shipment-input.dto.js';

class AdminOrderIdParam {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  orderId!: number;
}

@ApiTags('Admin - Orders')
@ApiBearerAuth()
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(private readonly adminOrders: AdminOrdersService) {}

  @Get()
  @RequirePermission('orders.view')
  @ApiOperation({
    operationId: 'adminListOrders',
    summary: 'All orders (single table, every type)',
  })
  @ApiExtension('x-required-permission', 'orders.view')
  @ApiResponse({ status: 200, description: 'Orders.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({ status: 422, description: 'Validation error.' })
  list(@Query() query: AdminListOrdersQuery) {
    return this.adminOrders.list(query);
  }

  @Get(':orderId')
  @RequirePermission('orders.view')
  @ApiOperation({
    operationId: 'adminGetOrder',
    summary: 'Order details (admin view)',
  })
  @ApiExtension('x-required-permission', 'orders.view')
  @ApiResponse({ status: 200, description: 'Order.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({ status: 404, description: 'Not found.' })
  get(@Param() params: AdminOrderIdParam) {
    return this.adminOrders.getById(params.orderId);
  }

  @Patch(':orderId')
  @RequirePermission('orders.manage_payment_shipping')
  @ApiOperation({
    operationId: 'adminUpdateOrderNote',
    summary: 'Update delivery note or mark a cash order as paid',
  })
  @ApiExtension('x-required-permission', 'orders.manage_payment_shipping')
  @ApiResponse({ status: 200, description: 'Updated.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({ status: 404, description: 'Not found.' })
  @ApiResponse({ status: 409, description: 'Conflict.' })
  @ApiResponse({ status: 422, description: 'Validation error.' })
  update(
    @Param() params: AdminOrderIdParam,
    @Body() body: AdminOrderUpdateDto,
    @Req() request: Request,
  ) {
    assertAdminOrderUpdate(body);
    return this.adminOrders.update(
      params.orderId,
      adminActor(request).id,
      body,
    );
  }

  @Post(':orderId/approve')
  @HttpCode(200)
  @RequirePermission('orders.accept_reject')
  @ApiOperation({
    operationId: 'adminApproveOrder',
    summary: 'Approve a pending order',
  })
  @ApiExtension('x-required-permission', 'orders.accept_reject')
  @ApiResponse({ status: 200, description: 'Approved.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({ status: 404, description: 'Not found.' })
  @ApiResponse({ status: 409, description: 'Invalid transition.' })
  approve(@Param() params: AdminOrderIdParam, @Req() request: Request) {
    return this.adminOrders.approve(params.orderId, adminActor(request).id);
  }

  @Post(':orderId/reject')
  @HttpCode(200)
  @RequirePermission('orders.accept_reject')
  @ApiOperation({
    operationId: 'adminRejectOrder',
    summary: 'Reject a pending order with a reason',
  })
  @ApiExtension('x-required-permission', 'orders.accept_reject')
  @ApiResponse({ status: 200, description: 'Rejected.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({ status: 404, description: 'Not found.' })
  @ApiResponse({ status: 409, description: 'Invalid transition.' })
  @ApiResponse({ status: 422, description: 'Validation error.' })
  reject(
    @Param() params: AdminOrderIdParam,
    @Body() body: RequiredReasonRequestDto,
    @Req() request: Request,
  ) {
    return this.adminOrders.reject(
      params.orderId,
      adminActor(request).id,
      body,
    );
  }

  @Post(':orderId/cancel')
  @HttpCode(200)
  @RequirePermission('orders.cancel')
  @ApiOperation({
    operationId: 'adminCancelOrder',
    summary: 'Cancel an order with a reason',
  })
  @ApiExtension('x-required-permission', 'orders.cancel')
  @ApiResponse({ status: 200, description: 'Cancelled.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({ status: 404, description: 'Not found.' })
  @ApiResponse({ status: 409, description: 'Invalid transition.' })
  @ApiResponse({ status: 422, description: 'Validation error.' })
  cancel(
    @Param() params: AdminOrderIdParam,
    @Body() body: RequiredReasonRequestDto,
    @Req() request: Request,
  ) {
    return this.adminOrders.cancel(
      params.orderId,
      adminActor(request).id,
      body,
    );
  }

  @Post(':orderId/status')
  @HttpCode(200)
  @RequirePermission('orders.update_status')
  @ApiOperation({
    operationId: 'adminUpdateOrderStatus',
    summary: 'Advance the preparation or delivery status',
  })
  @ApiExtension('x-required-permission', 'orders.update_status')
  @ApiResponse({ status: 200, description: 'Updated.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({ status: 404, description: 'Not found.' })
  @ApiResponse({ status: 409, description: 'Invalid transition.' })
  @ApiResponse({ status: 422, description: 'Validation error.' })
  updateStatus(
    @Param() params: AdminOrderIdParam,
    @Body() body: OrderStatusUpdateRequestDto,
    @Req() request: Request,
  ) {
    return this.adminOrders.updateStatus(
      params.orderId,
      adminActor(request).id,
      body,
    );
  }

  @Put(':orderId/shipment')
  @RequirePermission('orders.manage_payment_shipping')
  @ApiOperation({
    operationId: 'adminSetShipment',
    summary: 'Record shipping company and tracking number',
  })
  @ApiExtension('x-required-permission', 'orders.manage_payment_shipping')
  @ApiResponse({ status: 200, description: 'Recorded.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({ status: 404, description: 'Not found.' })
  @ApiResponse({ status: 409, description: 'Invalid transition.' })
  @ApiResponse({ status: 422, description: 'Validation error.' })
  setShipment(
    @Param() params: AdminOrderIdParam,
    @Body() body: ShipmentInputDto,
    @Req() request: Request,
  ) {
    return this.adminOrders.setShipment(
      params.orderId,
      adminActor(request).id,
      body,
    );
  }

  @Post(':orderId/refunds')
  @RequirePermission('orders.manage_payment_shipping')
  @ApiOperation({
    operationId: 'adminCreateOrderRefund',
    summary: 'Record a refund (full or partial)',
  })
  @ApiExtension('x-required-permission', 'orders.manage_payment_shipping')
  @ApiResponse({ status: 201, description: 'Recorded.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({ status: 404, description: 'Not found.' })
  @ApiResponse({ status: 409, description: 'Conflict.' })
  @ApiResponse({ status: 422, description: 'Validation error.' })
  createRefund(
    @Param() params: AdminOrderIdParam,
    @Body() body: RefundInputDto,
    @Req() request: Request,
  ) {
    return this.adminOrders.recordRefund(
      params.orderId,
      adminActor(request).id,
      body,
    );
  }
}
